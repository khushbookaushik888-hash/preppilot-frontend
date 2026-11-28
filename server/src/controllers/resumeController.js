/**
 * PrePilot 2.0 Resume & Claim Controller
 */
import { randomUUID } from "node:crypto";
import { store } from "../db/store.js";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const CLAIM_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const CLAIM_TYPES = new Set(["Skill", "Project", "Responsibility", "Decision", "Metric", "Outcome"]);
const ALLOWED_CLAIM_FIELDS = new Set([
  "source_text",
  "claim_type",
  "related_skill",
  "ownership_type",
  "personal_contribution",
  "technologies_used",
  "candidate_confirmed"
]);

function isValidClaimUpdate(updates) {
  if (!updates || typeof updates !== "object" || Array.isArray(updates)) return false;
  const fields = Object.keys(updates);
  if (fields.length === 0 || fields.some((field) => !ALLOWED_CLAIM_FIELDS.has(field))) return false;

  return fields.every((field) => {
    const value = updates[field];
    switch (field) {
      case "source_text":
        return typeof value === "string" && value.trim().length > 0 && value.length <= 2000;
      case "claim_type":
        return CLAIM_TYPES.has(value);
      case "related_skill":
        return typeof value === "string" && value.trim().length > 0 && value.length <= 128;
      case "ownership_type":
        return value === "individual" || value === "team";
      case "personal_contribution":
        return typeof value === "string" && value.length <= 2000;
      case "technologies_used":
        return Array.isArray(value) &&
          value.length <= 30 &&
          value.every((technology) =>
            typeof technology === "string" &&
            technology.trim().length > 0 &&
            technology.length <= 80
          );
      case "candidate_confirmed":
        return typeof value === "boolean";
      default:
        return false;
    }
  });
}

export async function uploadResume(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: "No resume file uploaded." });
    }

    const userId = req.user.user_id;
    const filename = req.file.originalname;
    const buffer = req.file.buffer;

    // Check file format
    const ext = filename.split(".").pop().toLowerCase();
    if (!["pdf", "docx"].includes(ext)) {
      return res.status(400).json({
        success: false,
        error: `Unsupported file format '.${ext}'. Please upload a PDF or DOCX file.`
      });
    }

    // Call Python FastAPI parser
    let parseResponse;
    try {
      const formData = new FormData();
      const blob = new Blob([buffer], { type: req.file.mimetype });
      formData.append("file", blob, filename);

      parseResponse = await fetch(`${AI_SERVICE_URL}/api/parse-resume`, {
        method: "POST",
        body: formData,
        signal: AbortSignal.timeout(15000)
      });
    } catch (aiErr) {
      console.warn("AI service unavailable during resume parse:", aiErr.message);
      return res.status(503).json({
        success: false,
        error: "Resume parsing service is unavailable. Please try again later."
      });
    }

    let parseResult;
    try {
      parseResult = await parseResponse.json();
    } catch (parseErr) {
      console.error("Invalid response from resume parsing service:", parseErr);
      return res.status(502).json({
        success: false,
        error: "Resume parsing service returned an invalid response."
      });
    }

    if (!parseResult || typeof parseResult !== "object" || Array.isArray(parseResult)) {
      return res.status(502).json({
        success: false,
        error: "Resume parsing service returned an invalid response."
      });
    }

    if (!parseResponse.ok) {
      return res.status(parseResponse.status >= 500 ? 502 : 400).json({
        success: false,
        error: parseResult.detail || parseResult.error || "Failed to parse resume document."
      });
    }

    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        error: parseResult.error || "Unable to extract text from document.",
        error_type: parseResult.error_type
      });
    }

    if (
      typeof parseResult.raw_text !== "string" ||
      !parseResult.sections ||
      typeof parseResult.sections !== "object" ||
      Array.isArray(parseResult.sections)
    ) {
      return res.status(502).json({
        success: false,
        error: "Resume parsing service returned incomplete resume data."
      });
    }

    // Extract claims via AI service
    let claimsResponse;
    try {
      claimsResponse = await fetch(`${AI_SERVICE_URL}/api/extract-claims`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parsed_resume: parseResult }),
        signal: AbortSignal.timeout(10000)
      });
    } catch (claimsErr) {
      console.warn("AI service unavailable during claim extraction:", claimsErr.message);
      return res.status(503).json({
        success: false,
        error: "Resume claim extraction service is unavailable. Please try again later."
      });
    }

    let claimsData;
    try {
      claimsData = await claimsResponse.json();
    } catch (claimsErr) {
      console.error("Invalid response from claim extraction service:", claimsErr);
      return res.status(502).json({
        success: false,
        error: "Resume claim extraction service returned an invalid response."
      });
    }

    if (!claimsData || typeof claimsData !== "object" || Array.isArray(claimsData)) {
      return res.status(502).json({
        success: false,
        error: "Resume claim extraction service returned an invalid response."
      });
    }

    if (!claimsResponse.ok || claimsData.success !== true || !Array.isArray(claimsData.claims)) {
      return res.status(502).json({
        success: false,
        error: claimsData.error || "Unable to extract claims from this resume."
      });
    }

    if (!claimsData.claims.every((claim) =>
      claim &&
      typeof claim === "object" &&
      typeof claim.claim_id === "string" &&
      CLAIM_ID_PATTERN.test(claim.claim_id) &&
      typeof claim.source_text === "string" &&
      claim.source_text.trim().length > 0 &&
      CLAIM_TYPES.has(claim.claim_type)
    )) {
      return res.status(502).json({
        success: false,
        error: "Resume claim extraction service returned invalid claim data."
      });
    }

    const claims = claimsData.claims.map((claim) => ({
      ...claim,
      claim_id: `clm_${randomUUID()}`,
      candidate_confirmed: false
    }));

    const resume_id = `res_${randomUUID()}`;
    const resumeRecord = {
      resume_id,
      user_id: userId,
      filename,
      extracted_text: parseResult.raw_text,
      sections_json: parseResult.sections,
      version_no: 1,
      created_at: new Date().toISOString()
    };

    store.createResumeVersion(resumeRecord);
    const savedClaims = store.saveClaims(claims, userId, resume_id);

    return res.json({
      success: true,
      message: "Resume parsed and structured claims extracted successfully.",
      resume: resumeRecord,
      claims: savedClaims
    });
  } catch (err) {
    console.error("Resume upload error:", err);
    return res.status(500).json({ success: false, error: "Internal error processing resume upload." });
  }
}

export function getClaims(req, res) {
  const userId = req.user.user_id;
  const claims = store.getClaimsByUserId(userId);
  return res.json({ success: true, claims });
}

export function updateClaim(req, res) {
  const userId = req.user.user_id;
  const { id, resumeId } = req.params;
  const updates = req.body;

  if (typeof id !== "string" || !CLAIM_ID_PATTERN.test(id)) {
    return res.status(400).json({ success: false, error: "Invalid claim ID." });
  }

  if (resumeId !== undefined && !CLAIM_ID_PATTERN.test(resumeId)) {
    return res.status(400).json({ success: false, error: "Invalid resume ID." });
  }

  if (!isValidClaimUpdate(updates)) {
    return res.status(400).json({
      success: false,
      error: "Claim updates contain unsupported fields or invalid values."
    });
  }

  const allowedUpdates = Object.fromEntries(
    Object.entries(updates).filter(([field]) => ALLOWED_CLAIM_FIELDS.has(field))
  );
  if (resumeId === undefined) {
    const matchingClaims = store.getClaimsByUserId(userId)
      .filter((claim) => claim.claim_id === id);
    if (matchingClaims.length > 1) {
      return res.status(409).json({
        success: false,
        error: "Claim ID is ambiguous. Use the resume-specific claim update route."
      });
    }
  }

  const updated = store.updateClaim(userId, id, allowedUpdates, resumeId);
  if (!updated) {
    return res.status(404).json({ success: false, error: "Claim not found." });
  }

  return res.json({ success: true, claim: updated });
}

export function getActiveResume(req, res) {
  const userId = req.user.user_id;
  const resume = store.getResumeByUserId(userId);
  const claims = store.getClaimsByUserId(userId);

  return res.json({
    success: true,
    resume: resume || null,
    claims: claims || []
  });
}

export function deleteResume(req, res) {
  const userId = req.user.user_id;
  const { id } = req.params;

  store.deleteResume(userId, id);
  return res.json({ success: true, message: "Resume and associated claims deleted per data retention policy." });
}
