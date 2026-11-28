/**
 * Automated Tests for PrePilot 2.0 Backend (Node.js/Express)
 */
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { tmpdir } from "node:os";

const testDataDir = mkdtempSync(path.join(tmpdir(), "prepilot-backend-test-"));
process.env.PREPILOT_DB_FILE = path.join(testDataDir, "preppilot_db.json");
process.env.JWT_SECRET = randomBytes(48).toString("base64url");

const { store } = await import("../src/db/store.js");
const { generateToken } = await import("../src/middleware/auth.js");
const { uploadResume, updateClaim } = await import("../src/controllers/resumeController.js");
const { setTargetRole, getTargetRole } = await import("../src/controllers/roleController.js");
const { getCandidateData, saveCandidateProfile, predictCandidateReadiness, clearCandidateData } = await import("../src/controllers/candidateController.js");
const { getPlan, togglePlanStatus } = await import("../src/controllers/planController.js");

function captureResponse() {
  let statusCode = 200;
  let body = null;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(value) {
      body = value;
      return this;
    }
  };
  return {
    response,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    }
  };
}

async function runBackendTests() {
  console.log("[1] Testing User Password Hashing & Store...");
  const testEmail = "test_candidate_" + Date.now() + "@preppilot.org";
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash("Password123!", salt);

  const testUser = {
    user_id: "usr_test_" + Date.now(),
    name: "Demo Test Candidate",
    email: testEmail,
    password_hash: passwordHash,
    created_at: new Date().toISOString()
  };

  store.createUser(testUser);
  const fetched = store.findUserByEmail(testEmail);
  console.assert(fetched !== null, "User should be found in store");
  console.assert(fetched.name === "Demo Test Candidate", "User name should match");

  const validPass = await bcrypt.compare("Password123!", fetched.password_hash);
  const wrongPass = await bcrypt.compare("WrongPass", fetched.password_hash);
  console.assert(validPass === true, "Password123! should verify with bcrypt");
  console.assert(wrongPass === false, "WrongPass should be rejected by bcrypt");
  console.log("    Password hashing and bcrypt verification passed.");

  console.log("[2] Testing JWT Token Generation...");
  const token = generateToken({
    user_id: testUser.user_id,
    email: testUser.email,
    name: testUser.name
  });
  console.assert(token.length > 20, "JWT token should be non-empty");
  console.log("    JWT token issued successfully.");

  console.log("[3] Testing Relational Store Claims Isolation...");
  const mockClaims = [
    {
      claim_id: "CLM-TEST-01",
      source_text: "Built Random Forest model with Scikit-Learn",
      claim_type: "Project",
      related_skill: "Machine Learning",
      assessment_status: "Not Assessed"
    }
  ];
  store.saveClaims(mockClaims, testUser.user_id, "res_test_01");
  const userClaims = store.getClaimsByUserId(testUser.user_id);
  console.assert(userClaims.length === 1, "Should retrieve exactly 1 claim for user");
  console.assert(userClaims[0].claim_id === "CLM-TEST-01", "Claim ID should match");
  console.log("    User-isolated claim storage verified.");

  console.log("[4] Testing Claim Status Update...");
  store.updateClaim(testUser.user_id, "CLM-TEST-01", { assessment_status: "Supported" });
  const updated = store.getClaimsByUserId(testUser.user_id);
  console.assert(updated[0].assessment_status === "Supported", "Claim should be updated to Supported");
  console.log("    Claim status update verified.");

  console.log("[5] Testing Resume Upload and Claim Review Reliability...");
  const ownerId = "usr_resume_owner";
  const originalFetch = globalThis.fetch;
  const versionsBefore = store.db.resume_versions.length;
  try {
    globalThis.fetch = async (url) => ({
      ok: true,
      status: 200,
      json: async () => url.endsWith("/api/parse-resume")
        ? {
            success: true,
            format: "pdf",
            total_pages: 1,
            raw_text: "Actual resume project text",
            sections: { projects: "Actual project details" }
          }
        : {
            success: true,
            claims: [{
              claim_id: "CLM-RESUME-01",
              source_text: "Actual project details",
              claim_type: "Project",
              related_skill: "Software Engineering",
              source_reference: "Projects > Actual project",
              candidate_confirmed: true
            }]
          }
    });

    const validUpload = captureResponse();
    await uploadResume({
      user: { user_id: ownerId },
      file: {
        originalname: "resume.pdf",
        mimetype: "application/pdf",
        buffer: Buffer.from("resume bytes")
      }
    }, validUpload.response);
    assert.equal(validUpload.statusCode, 200);
    assert.equal(validUpload.body.resume.extracted_text, "Actual resume project text");
    const ownerClaim = store.getClaimsByUserId(ownerId)[0];
    assert.equal(ownerClaim.candidate_confirmed, false, "New claims must require student confirmation");
    assert.equal(ownerClaim.source_reference, "Projects > Actual project");

    const beforeUnavailable = store.db.resume_versions.length;
    globalThis.fetch = async () => {
      throw new Error("AI service offline");
    };
    const unavailableUpload = captureResponse();
    await uploadResume({
      user: { user_id: ownerId },
      file: {
        originalname: "resume.pdf",
        mimetype: "application/pdf",
        buffer: Buffer.from("resume bytes")
      }
    }, unavailableUpload.response);
    assert.equal(unavailableUpload.statusCode, 503);
    assert.match(unavailableUpload.body.error, /unavailable/i);
    assert.equal(store.db.resume_versions.length, beforeUnavailable);

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: false,
        error: "Scanned PDF detected without an embedded text layer."
      })
    });
    const parsingFailure = captureResponse();
    await uploadResume({
      user: { user_id: ownerId },
      file: {
        originalname: "scanned.pdf",
        mimetype: "application/pdf",
        buffer: Buffer.from("scanned bytes")
      }
    }, parsingFailure.response);
    assert.equal(parsingFailure.statusCode, 400);
    assert.match(parsingFailure.body.error, /Scanned PDF/);
    assert.equal(store.db.resume_versions.length, beforeUnavailable);

    let extractionCalls = 0;
    globalThis.fetch = async () => {
      extractionCalls += 1;
      if (extractionCalls === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            raw_text: "Actual resume text",
            sections: {}
          })
        };
      }
      throw new Error("Claim extraction service offline");
    };
    const extractionFailure = captureResponse();
    await uploadResume({
      user: { user_id: ownerId },
      file: {
        originalname: "resume.pdf",
        mimetype: "application/pdf",
        buffer: Buffer.from("resume bytes")
      }
    }, extractionFailure.response);
    assert.equal(extractionFailure.statusCode, 503);
    assert.match(extractionFailure.body.error, /claim extraction service/i);
    assert.equal(store.db.resume_versions.length, beforeUnavailable);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(store.db.resume_versions.length, versionsBefore + 1);
  const uploadedClaim = store.getClaimsByUserId(ownerId)[0];

  console.log("[6] Testing Claim Update Validation and Ownership...");
  store.saveClaims([{
    claim_id: "CLM-OTHER-01",
    source_text: "Another user's project",
    claim_type: "Project",
    related_skill: "Software Engineering",
    source_reference: "Projects > Other",
    candidate_confirmed: false
  }], "usr_other_owner", "res_other");

  const confirmClaim = captureResponse();
  updateClaim({
    user: { user_id: ownerId },
    params: { id: uploadedClaim.claim_id, resumeId: uploadedClaim.resume_id },
    body: { candidate_confirmed: true }
  }, confirmClaim.response);
  assert.equal(confirmClaim.statusCode, 200);
  assert.equal(confirmClaim.body.claim.candidate_confirmed, true);

  const invalidId = captureResponse();
  updateClaim({
    user: { user_id: ownerId },
    params: { id: "invalid claim id" },
    body: { candidate_confirmed: true }
  }, invalidId.response);
  assert.equal(invalidId.statusCode, 400);

  const restrictedUpdate = captureResponse();
  updateClaim({
    user: { user_id: ownerId },
    params: { id: uploadedClaim.claim_id, resumeId: uploadedClaim.resume_id },
    body: {
      candidate_confirmed: false,
      user_id: "usr_other_owner",
      source_reference: "Forged source"
    }
  }, restrictedUpdate.response);
  assert.equal(restrictedUpdate.statusCode, 400);
  const unchangedClaim = store.getClaimsByUserId(ownerId)[0];
  assert.equal(unchangedClaim.user_id, ownerId);
  assert.equal(unchangedClaim.source_reference, "Projects > Actual project");
  assert.equal(unchangedClaim.candidate_confirmed, true);

  const anotherUsersClaim = captureResponse();
  updateClaim({
    user: { user_id: ownerId },
    params: { id: "CLM-OTHER-01" },
    body: { candidate_confirmed: true }
  }, anotherUsersClaim.response);
  assert.equal(anotherUsersClaim.statusCode, 404);
  assert.equal(
    store.getClaimsByUserId("usr_other_owner")[0].candidate_confirmed,
    false
  );

  const invalidValue = captureResponse();
  updateClaim({
    user: { user_id: ownerId },
    params: { id: uploadedClaim.claim_id, resumeId: uploadedClaim.resume_id },
    body: { candidate_confirmed: "true" }
  }, invalidValue.response);
  assert.equal(invalidValue.statusCode, 400);

  console.log("[7] Testing target role evidence and persistence...");
  const activeResume = store.getResumeByUserId(ownerId);
  const confirmedClaim = store.getClaimsByUserId(ownerId).find(
    (claim) => claim.resume_id === activeResume.resume_id
  );
  confirmedClaim.candidate_confirmed = true;
  const unconfirmedClaimId = "CLM-UNCONFIRMED";
  store.db.resume_claims.push({
    claim_id: unconfirmedClaimId,
    resume_id: activeResume.resume_id,
    user_id: ownerId,
    source_text: "Unconfirmed claim must not be sent to matching.",
    claim_type: "Project",
    related_skill: "Software Engineering",
    candidate_confirmed: false
  });
  const originalRoleFetch = globalThis.fetch;
  let receivedRolePayload;
  try {
    globalThis.fetch = async (_url, options) => {
      receivedRolePayload = JSON.parse(options.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          mapping: {
            role_info: { title: "Python Developer", level: "Entry / Graduate" },
            mapped_requirements: [{
              requirement_id: "REQ-PY-01",
              text: "Python programming",
              skill_tag: "Python",
              importance: "Must",
              status: "Matched",
              supporting_claims: [confirmedClaim.claim_id],
              reason: "Related wording found in confirmed evidence.",
              next_step: "Prepare a detailed example."
            }],
            summary: { total_requirements: 1, matched: 1, partially_evidenced: 0, not_yet_evidenced: 0 }
          }
        })
      };
    };

    const savedRole = captureResponse();
    await setTargetRole({
      user: { user_id: ownerId },
      body: {
        role_key: "python_dev",
        custom_jd: "Build Python APIs and write automated integration tests."
      }
    }, savedRole.response);
    assert.equal(savedRole.statusCode, 200);
    assert.equal(receivedRolePayload.role_key, "python_dev");
    assert.equal(receivedRolePayload.custom_jd, "Build Python APIs and write automated integration tests.");
    assert.deepEqual(
      receivedRolePayload.claims.map((claim) => claim.claim_id),
      [confirmedClaim.claim_id]
    );
    assert.ok(receivedRolePayload.claims.every((claim) => claim.candidate_confirmed === true));

    const restoredRole = captureResponse();
    getTargetRole({ user: { user_id: ownerId } }, restoredRole.response);
    assert.equal(restoredRole.body.role.role_key, "python_dev");
    assert.equal(restoredRole.body.role.custom_jd, receivedRolePayload.custom_jd);
    assert.equal(restoredRole.body.mapping.mapped_requirements[0].supporting_claims[0], confirmedClaim.claim_id);

    const otherUserRole = captureResponse();
    getTargetRole({ user: { user_id: "usr_other_owner" } }, otherUserRole.response);
    assert.equal(otherUserRole.body.role, null);

    const invalidJd = captureResponse();
    await setTargetRole({
      user: { user_id: ownerId },
      body: { role_key: "python_dev", custom_jd: "too short" }
    }, invalidJd.response);
    assert.equal(invalidJd.statusCode, 400);

    const noResume = captureResponse();
    await setTargetRole({
      user: { user_id: "usr_without_resume" },
      body: { role_key: "python_dev", custom_jd: "" }
    }, noResume.response);
    assert.equal(noResume.statusCode, 409);

    globalThis.fetch = async () => {
      throw new Error("AI role matching offline");
    };
    const unavailable = captureResponse();
    await setTargetRole({
      user: { user_id: ownerId },
      body: { role_key: "python_dev", custom_jd: "" }
    }, unavailable.response);
    assert.equal(unavailable.statusCode, 503);
    assert.match(unavailable.body.error, /not saved/i);
    const roleAfterFailure = captureResponse();
    getTargetRole({ user: { user_id: ownerId } }, roleAfterFailure.response);
    assert.equal(roleAfterFailure.body.role.role_id, savedRole.body.role.role_id);
  } finally {
    globalThis.fetch = originalRoleFetch;
  }
  console.log("    Confirmed-claim filtering, validation, ownership, failure handling and role persistence verified.");

  console.log("[8] Testing candidate profile isolation and unavailable predictions...");
  const candidateA = "usr_candidate_a";
  const candidateB = "usr_candidate_b";
  const validProfile = {
    name: "Candidate A",
    degree: "B.Tech",
    university_year: "Fourth Year",
    specialization: "CSE",
    target_role_match: "Software Development Engineer (SDE)",
    age: 21,
    cgpa: 8.2,
    attendance_percentage: 90,
    study_hours_per_week: 25,
    dsa_score: 82,
    java_score: 80,
    python_score: 78,
    oops_score: 80,
    dbms_score: 84,
    operating_systems_score: 75,
    computer_networks_score: 75,
    aptitude_score: 75,
    logical_reasoning_score: 75,
    mathematics_score: 75,
    statistics_score: 75,
    machine_learning_score: 75,
    deep_learning_score: 75,
    web_development_score: 75,
    sql_score: 75,
    computer_vision_score: 75,
    programming_experience_months: 24,
    coding_questions_attempted: 400,
    coding_questions_solved: 320,
    easy_questions_solved: 120,
    medium_questions_solved: 150,
    hard_questions_solved: 50,
    communication_score: 77,
    mock_interview_score: 80,
    resume_score: 70,
    projects_count: 3,
    certifications_count: 2,
    prepilot_tests_taken: 0,
    prepilot_usage_hours: 0
  };
  const saveA = captureResponse();
  saveCandidateProfile({ user: { user_id: candidateA }, body: { profile: validProfile } }, saveA.response);
  assert.equal(saveA.statusCode, 200);

  const readA = captureResponse();
  getCandidateData({ user: { user_id: candidateA } }, readA.response);
  assert.equal(readA.body.profile.name, "Candidate A");
  const readB = captureResponse();
  getCandidateData({ user: { user_id: candidateB } }, readB.response);
  assert.equal(readB.body.profile, null);
  assert.equal(readB.body.readiness, null);

  const candidateOriginalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new Error("ML offline"); };
    const unavailable = captureResponse();
    await predictCandidateReadiness({
      user: { user_id: candidateA },
      body: { profile: validProfile }
    }, unavailable.response);
    assert.equal(unavailable.statusCode, 503);
    assert.equal(unavailable.body.status, "prediction_unavailable");
    assert.match(unavailable.body.error, /unavailable/i);
    const afterUnavailable = captureResponse();
    getCandidateData({ user: { user_id: candidateA } }, afterUnavailable.response);
    assert.equal(afterUnavailable.body.profile.name, "Candidate A");
    assert.equal(afterUnavailable.body.readiness, null);

    globalThis.fetch = async () => ({
      ok: false,
      status: 422,
      json: async () => ({
        status: "error",
        error_code: "invalid_input",
        error_message: "Missing required numeric feature 'age'."
      })
    });
    const invalidModelInput = captureResponse();
    await predictCandidateReadiness({
      user: { user_id: candidateA },
      body: { profile: validProfile }
    }, invalidModelInput.response);
    assert.equal(invalidModelInput.statusCode, 422);
    assert.equal(invalidModelInput.body.status, "invalid_input");
    assert.match(invalidModelInput.body.error, /Missing required numeric feature/);
    const afterInvalidInput = captureResponse();
    getCandidateData({ user: { user_id: candidateA } }, afterInvalidInput.response);
    assert.equal(afterInvalidInput.body.profile.name, "Candidate A");
    assert.equal(afterInvalidInput.body.readiness, null);

    let predictionCalls = 0;
    globalThis.fetch = async () => {
      predictionCalls += 1;
      return { ok: true, json: async () => ({}) };
    };
    const missingAgeProfile = { ...validProfile };
    delete missingAgeProfile.age;
    const missingAge = captureResponse();
    await predictCandidateReadiness({
      user: { user_id: candidateA },
      body: { profile: missingAgeProfile }
    }, missingAge.response);
    assert.equal(missingAge.statusCode, 400);
    assert.match(missingAge.body.error, /age/);
    const invalidRange = captureResponse();
    await predictCandidateReadiness({
      user: { user_id: candidateA },
      body: { profile: { ...validProfile, attendance_percentage: 101 } }
    }, invalidRange.response);
    assert.equal(invalidRange.statusCode, 400);
    assert.match(invalidRange.body.error, /attendance_percentage/);
    const invalidInteger = captureResponse();
    await predictCandidateReadiness({
      user: { user_id: candidateA },
      body: { profile: { ...validProfile, projects_count: 2.5 } }
    }, invalidInteger.response);
    assert.equal(invalidInteger.statusCode, 400);
    assert.equal(predictionCalls, 0, "Invalid profile input must not reach the ML service.");
    const unsupportedCategory = captureResponse();
    await predictCandidateReadiness({
      user: { user_id: candidateA },
      body: { profile: { ...validProfile, specialization: "IT" } }
    }, unsupportedCategory.response);
    assert.equal(unsupportedCategory.statusCode, 400);
    assert.match(unsupportedCategory.body.error, /specialization/);
    assert.equal(predictionCalls, 0, "Unsupported categories must not reach the ML service.");

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: "success",
        mode: "live_ml",
        predicted_class: "Good",
        confidence: 0.7,
        probabilities: { Poor: 0.1, Average: 0.1, Good: 0.7, Excellent: 0.1 },
        target_role: validProfile.target_role_match,
        inference_time_ms: 12.5,
        model_info: { algorithm: "Random Forest", accuracy: "92.89%", records_evaluated: 60000 },
        warnings: []
      })
    });
    const validPrediction = captureResponse();
    await predictCandidateReadiness({
      user: { user_id: candidateA },
      body: { profile: validProfile }
    }, validPrediction.response);
    assert.equal(validPrediction.statusCode, 200);
    assert.equal(validPrediction.body.readiness.mode, "live_ml");
    assert.equal(validPrediction.body.readiness.predicted_class, "Good");

    const invalidModelResponse = captureResponse();
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: "success",
        predicted_class: "Good",
        confidence: 0.7,
        probabilities: { Poor: 0.1, Average: 0.1, Good: 0.7, Excellent: 0.1 },
        target_role: validProfile.target_role_match,
        inference_time_ms: 12.5,
        model_info: { algorithm: "Random Forest" },
        warnings: []
      })
    });
    await predictCandidateReadiness({
      user: { user_id: candidateB },
      body: { profile: validProfile }
    }, invalidModelResponse.response);
    assert.equal(invalidModelResponse.statusCode, 502);
    assert.equal(invalidModelResponse.body.status, "prediction_unavailable");
    const afterInvalidModelResponse = captureResponse();
    getCandidateData({ user: { user_id: candidateB } }, afterInvalidModelResponse.response);
    assert.equal(afterInvalidModelResponse.body.profile, null);
    assert.equal(afterInvalidModelResponse.body.readiness, null);
  } finally {
    globalThis.fetch = candidateOriginalFetch;
  }

  const planResponse = captureResponse();
  await getPlan({ user: { user_id: candidateB } }, planResponse.response);
  assert.equal(planResponse.statusCode, 503);
  assert.equal(planResponse.body.status, "recommendations_unavailable");
  assert.equal(planResponse.body.practical_result, null);

  const planOwner = "usr_plan_owner";
  const confirmedClaimId = "claim_plan_confirmed";
  store.saveClaims([{
    claim_id: confirmedClaimId,
    source_text: "Built and tested Python APIs.",
    related_skill: "Python API development",
    assessment_status: "Not Assessed"
  }], planOwner, "resume_plan_owner");
  store.updateClaim(planOwner, confirmedClaimId, { candidate_confirmed: true });
  store.saveTargetRole({
    role_id: "role_plan_owner",
    user_id: planOwner,
    role_title: "Python Developer"
  }, [{
    requirement_id: "REQ-PLAN-01",
    role_id: "role_plan_owner",
    text: "Build production Python APIs.",
    skill_tag: "Python APIs",
    status: "Needs Clarification",
    reason: "The candidate's confirmed claim needs clearer contribution details.",
    supporting_claims: [confirmedClaimId]
  }]);

  const originalPlanFetch = globalThis.fetch;
  let planServiceCalls = 0;
  try {
    globalThis.fetch = async (_url, options) => {
      planServiceCalls += 1;
      const payload = JSON.parse(options.body);
      assert.deepEqual(payload.claims.map((claim) => claim.claim_id), [confirmedClaimId]);
      assert.equal(payload.role_mapping.role_info.title, "Python Developer");
      return {
        ok: true,
        json: async () => ({
          plan: [{
            recommendation_id: "REC-PLAN-01",
            skill_tag: "Python APIs",
            reason: "The candidate's confirmed claim needs clearer contribution details.",
            practice_task: "Document the candidate's contribution to the Python API.",
            evidence: {
              source: "target_role_mapping",
              requirement_id: "REQ-PLAN-01",
              requirement_status: "Needs Clarification",
              supporting_claims: [confirmedClaimId]
            }
          }]
        })
      };
    };

    const groundedPlan = captureResponse();
    await getPlan({ user: { user_id: planOwner } }, groundedPlan.response);
    assert.equal(groundedPlan.statusCode, 200);
    assert.equal(groundedPlan.body.plan[0].evidence.requirement_id, "REQ-PLAN-01");
    assert.ok(groundedPlan.body.plan[0].created_at);

    const cachedPlan = captureResponse();
    await getPlan({ user: { user_id: planOwner } }, cachedPlan.response);
    assert.equal(cachedPlan.statusCode, 200);
    assert.equal(planServiceCalls, 1);

    const isolatedToggle = captureResponse();
    togglePlanStatus({
      user: { user_id: "usr_other_plan_owner" },
      params: { id: "REC-PLAN-01" }
    }, isolatedToggle.response);
    assert.equal(isolatedToggle.statusCode, 404);

    store.saveRecommendations([], planOwner, "sess_default");
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        plan: [{
          recommendation_id: "REC-UNSUPPORTED",
          skill_tag: "Generic skill",
          reason: "Practice this skill.",
          practice_task: "Complete a generic tutorial.",
          evidence: {
            source: "target_role_mapping",
            requirement_id: "REQ-DOES-NOT-EXIST",
            supporting_claims: []
          }
        }]
      })
    });
    const unsupportedPlan = captureResponse();
    await getPlan({ user: { user_id: planOwner } }, unsupportedPlan.response);
    assert.equal(unsupportedPlan.statusCode, 503);
    assert.equal(store.getRecommendationsByUserId(planOwner).length, 0);

    globalThis.fetch = async () => {
      throw new Error("AI service offline");
    };
    const offlinePlan = captureResponse();
    await getPlan({ user: { user_id: planOwner } }, offlinePlan.response);
    assert.equal(offlinePlan.statusCode, 503);
    assert.equal(offlinePlan.body.status, "recommendations_unavailable");
    assert.equal(store.getRecommendationsByUserId(planOwner).length, 0);
  } finally {
    globalThis.fetch = originalPlanFetch;
  }

  clearCandidateData({ user: { user_id: candidateA } }, captureResponse().response);
  const cleared = captureResponse();
  getCandidateData({ user: { user_id: candidateA } }, cleared.response);
  assert.equal(cleared.body.profile, null);
  assert.equal(cleared.body.readiness, null);
  console.log("    Candidate isolation, logout-safe clearing, unavailable prediction and insufficient-evidence plan verified.");

  console.log("\nALL BACKEND TESTS PASSED SUCCESSFULLY!");
}

runBackendTests().catch((err) => {
  console.error("Backend test failed:", err);
  process.exitCode = 1;
}).finally(() => {
  rmSync(testDataDir, { recursive: true, force: true });
});
