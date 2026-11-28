/**
 * PrePilot 2.0 Target Role Controller
 */
import { randomUUID } from "node:crypto";
import { store } from "../db/store.js";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const MAX_JOB_DESCRIPTION_LENGTH = 10000;

function isValidTargetRoleRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  if (Object.keys(body).some((field) => !["role_key", "custom_jd"].includes(field))) return false;
  const { role_key: roleKey, custom_jd: customJd = "" } = body;
  if (typeof roleKey !== "string" || !/^[a-z_]{2,64}$/.test(roleKey)) return false;
  if (typeof customJd !== "string" || customJd.length > MAX_JOB_DESCRIPTION_LENGTH) return false;
  return customJd.trim().length === 0 || customJd.trim().length >= 30;
}

function createMapping(role, requirements) {
  const counts = {
    matched: requirements.filter((item) => item.status === "Matched").length,
    partially_evidenced: requirements.filter((item) => item.status === "Partially Evidenced").length,
    needs_clarification: requirements.filter((item) => item.status === "Needs Clarification").length,
    not_yet_evidenced: requirements.filter((item) => item.status === "Not Yet Evidenced").length
  };
  return {
    role_info: { title: role.role_title, level: role.level },
    mapped_requirements: requirements,
    summary: {
      total_requirements: requirements.length,
      ...counts,
      target_role: role.role_title,
      level: role.level
    }
  };
}

function hasValidMapping(mapping, confirmedClaimIds) {
  const statuses = new Set([
    "Matched",
    "Partially Evidenced",
    "Needs Clarification",
    "Not Yet Evidenced"
  ]);
  return Boolean(
    mapping &&
    mapping.role_info &&
    typeof mapping.role_info.title === "string" &&
    typeof mapping.role_info.level === "string" &&
    Array.isArray(mapping.mapped_requirements) &&
    mapping.mapped_requirements.length > 0 &&
    mapping.mapped_requirements.every((requirement) =>
      requirement &&
      typeof requirement.requirement_id === "string" &&
      typeof requirement.text === "string" &&
      typeof requirement.skill_tag === "string" &&
      statuses.has(requirement.status) &&
      Array.isArray(requirement.supporting_claims) &&
      requirement.supporting_claims.every((claimId) =>
        typeof claimId === "string" && confirmedClaimIds.has(claimId)
      ) &&
      typeof requirement.reason === "string" &&
      typeof requirement.next_step === "string" &&
      (requirement.status !== "Matched" || requirement.supporting_claims.length > 0)
    )
  );
}

export async function setTargetRole(req, res) {
  if (!isValidTargetRoleRequest(req.body)) {
    return res.status(400).json({
      success: false,
      error: "Choose a supported role and enter a job description between 30 and 10,000 characters, or leave it blank."
    });
  }

  const userId = req.user.user_id;
  const resume = store.getResumeByUserId(userId);
  if (!resume) {
    return res.status(409).json({
      success: false,
      error: "Upload a resume before setting up a target role."
    });
  }

  const { role_key: roleKey, custom_jd: customJd = "" } = req.body;
  const confirmedClaims = store.getClaimsByUserId(userId).filter(
    (claim) =>
      claim.resume_id === resume.resume_id &&
      claim.candidate_confirmed === true
  );

  let matchResponse;
  try {
    matchResponse = await fetch(`${AI_SERVICE_URL}/api/match-role`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        claims: confirmedClaims,
        role_key: roleKey,
        custom_jd: customJd.trim()
      }),
      signal: AbortSignal.timeout(10000)
    });
  } catch (error) {
    console.warn("AI service unavailable for role matching:", error.message);
    return res.status(503).json({
      success: false,
      error: "Role matching service is unavailable. Your target role was not saved; please try again later."
    });
  }

  let matchData;
  try {
    matchData = await matchResponse.json();
  } catch (error) {
    console.error("Invalid response from role matching service:", error);
    return res.status(502).json({
      success: false,
      error: "Role matching service returned an invalid response."
    });
  }

  if (!matchResponse.ok) {
    return res.status(matchResponse.status >= 500 ? 502 : 400).json({
      success: false,
      error: matchData.detail || matchData.error || "Unable to match this target role."
    });
  }

  const mapping = matchData?.mapping;
  const confirmedClaimIds = new Set(confirmedClaims.map((claim) => claim.claim_id));
  if (!hasValidMapping(mapping, confirmedClaimIds)) {
    return res.status(502).json({
      success: false,
      error: "Role matching service returned incomplete requirement data."
    });
  }

  const roleRecord = {
    role_id: `role_${randomUUID()}`,
    user_id: userId,
    role_key: roleKey,
    role_title: mapping.role_info.title,
    level: mapping.role_info.level,
    custom_jd: customJd.trim(),
    created_at: new Date().toISOString()
  };
  const requirements = mapping.mapped_requirements.map((requirement) => ({
    ...requirement,
    role_id: roleRecord.role_id
  }));

  store.saveTargetRole(roleRecord, requirements);

  return res.json({
    success: true,
    role: roleRecord,
    mapping
  });
}

export function getTargetRole(req, res) {
  const userId = req.user.user_id;
  const roleData = store.getTargetRoleByUserId(userId);
  const role = roleData?.role || null;
  const requirements = roleData?.requirements || [];
  return res.json({
    success: true,
    role,
    requirements,
    mapping: role ? createMapping(role, requirements) : null
  });
}
