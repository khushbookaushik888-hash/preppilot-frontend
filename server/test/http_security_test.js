import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testDataDir = mkdtempSync(path.join(tmpdir(), "prepilot-http-security-"));
let appProcess;
let aiServer;
let appPort;
let aiPort;
let claimExtractionCount = 0;
let lastRoleMatchPayload = null;
let interviewMode = "normal";
let lastInterviewQuestionPayload = null;
let interviewQuestionGenerationCount = 0;
let interviewEvaluationCount = 0;
const jwtSecret = randomBytes(48).toString("base64url");
const api = () => `http://127.0.0.1:${appPort}/api`;

async function getAvailablePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer(processHandle, url) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (processHandle.exitCode !== null) {
      throw new Error(`Backend exited before becoming ready (code ${processHandle.exitCode}).`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await delay(100);
  }
  throw new Error("Backend did not become ready in time.");
}

async function postJson(url, body, token) {
  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
}

async function register(name, email) {
  const response = await postJson(`${api()}/auth/register`, {
    name,
    email,
    password: "A-secure-test-password-2026"
  });
  assert.equal(response.status, 201);
  return response.json();
}

async function uploadResume(token) {
  const form = new FormData();
  form.append(
    "file",
    new Blob(["Isolated test resume contents"], { type: "application/pdf" }),
    "resume.pdf"
  );
  const response = await fetch(`${api()}/resumes/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form
  });
  assert.equal(response.status, 200);
  return response.json();
}

async function stopChild(processHandle) {
  if (!processHandle || processHandle.exitCode !== null) return;
  processHandle.kill();
  await Promise.race([
    new Promise((resolve) => processHandle.once("exit", resolve)),
    delay(5000)
  ]);
}

async function run() {
  const baseEnv = { ...process.env };
  delete baseEnv.JWT_SECRET;
  const missingSecret = spawnSync(process.execPath, ["src/index.js"], {
    cwd: serverDir,
    env: { ...baseEnv, JWT_SECRET: "", PORT: "0" },
    encoding: "utf8",
    timeout: 10000
  });
  assert.notEqual(missingSecret.status, 0, "Backend must fail to start without JWT_SECRET.");
  assert.match(missingSecret.stderr, /JWT_SECRET must be configured/i);

  const weakSecret = "short-test-secret";
  const unsafeSecret = spawnSync(process.execPath, ["src/index.js"], {
    cwd: serverDir,
    env: { ...baseEnv, JWT_SECRET: weakSecret, PORT: "0" },
    encoding: "utf8",
    timeout: 10000
  });
  assert.notEqual(unsafeSecret.status, 0, "Backend must fail to start with a weak JWT_SECRET.");
  assert.match(unsafeSecret.stderr, /JWT_SECRET must be configured/i);
  assert.equal(unsafeSecret.stderr.includes(weakSecret), false, "JWT secret must not appear in startup errors.");

  const productionEnv = {
    ...baseEnv,
    JWT_SECRET: randomBytes(48).toString("base64url"),
    NODE_ENV: "production",
    PORT: "0"
  };
  delete productionEnv.AI_SERVICE_URL;
  delete productionEnv.FRONTEND_ORIGINS;
  const missingProductionAiUrl = spawnSync(process.execPath, ["src/index.js"], {
    cwd: serverDir,
    env: productionEnv,
    encoding: "utf8",
    timeout: 10000
  });
  assert.notEqual(missingProductionAiUrl.status, 0);
  assert.match(missingProductionAiUrl.stderr, /AI_SERVICE_URL must be configured/i);

  const missingProductionOrigins = spawnSync(process.execPath, ["src/index.js"], {
    cwd: serverDir,
    env: { ...productionEnv, AI_SERVICE_URL: "http://ai-service:8000" },
    encoding: "utf8",
    timeout: 10000
  });
  assert.notEqual(missingProductionOrigins.status, 0);
  assert.match(missingProductionOrigins.stderr, /FRONTEND_ORIGINS must be configured/i);

  const insecureProductionOrigins = spawnSync(process.execPath, ["src/index.js"], {
    cwd: serverDir,
    env: {
      ...productionEnv,
      AI_SERVICE_URL: "http://ai-service:8000",
      FRONTEND_ORIGINS: "http://prepilot.example"
    },
    encoding: "utf8",
    timeout: 10000
  });
  assert.notEqual(insecureProductionOrigins.status, 0);
  assert.match(insecureProductionOrigins.stderr, /FRONTEND_ORIGINS must contain only HTTPS/i);

  aiServer = http.createServer((request, response) => {
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/api/parse-resume") {
      response.end(JSON.stringify({
        success: true,
        format: "pdf",
        total_pages: 1,
        raw_text: "Actual content from an isolated test upload.",
        sections: { projects: "Built an isolated test project." }
      }));
      return;
    }
    if (request.url === "/api/extract-claims") {
      request.resume();
      claimExtractionCount += 1;
      response.end(JSON.stringify({
        success: true,
        claims: [{
          claim_id: "CLM-001",
          source_text: "Built an isolated test project.",
          claim_type: "Project",
          related_skill: "Software Engineering",
          source_reference: "Projects > Test project",
          candidate_confirmed: true
        }]
      }));
      return;
    }
    if (request.url === "/api/match-role") {
      let requestBody = "";
      request.on("data", (chunk) => { requestBody += chunk.toString(); });
      request.on("end", () => {
        lastRoleMatchPayload = JSON.parse(requestBody);
        const supported = lastRoleMatchPayload.claims.length > 0;
        response.end(JSON.stringify({
          success: true,
          mapping: {
            role_info: { title: "Software Development Engineer", level: "Entry / Graduate" },
            mapped_requirements: [{
              requirement_id: "REQ-SDE-01",
              text: "Data structures and algorithms",
              skill_tag: "Data Structures & Algorithms",
              importance: "Must",
              status: supported ? "Matched" : "Not Yet Evidenced",
              supporting_claims: supported
                ? [lastRoleMatchPayload.claims[0].claim_id]
                : [],
              reason: supported
                ? "Supported by confirmed test claim."
                : "No confirmed resume claims were provided.",
              next_step: "Prepare a truthful example."
            }],
            summary: {
              total_requirements: 1,
              matched: supported ? 1 : 0,
              partially_evidenced: 0,
              needs_clarification: 0,
              not_yet_evidenced: supported ? 0 : 1
            }
          }
        }));
      });
      return;
    }
    if (request.url === "/api/generate-interview-question") {
      let requestBody = "";
      request.on("data", (chunk) => { requestBody += chunk.toString(); });
      request.on("end", () => {
        if (interviewMode === "generation-unavailable") {
          response.statusCode = 503;
          response.end(JSON.stringify({ detail: "Question generation service unavailable." }));
          return;
        }
        lastInterviewQuestionPayload = JSON.parse(requestBody);
        interviewQuestionGenerationCount += 1;
        const requirement = lastInterviewQuestionPayload.requirements[0];
        const claim = lastInterviewQuestionPayload.claims[0];
        response.end(JSON.stringify({
          success: true,
          question: {
            question_id: `AI-Q-${lastInterviewQuestionPayload.sequence_no}`,
            sequence_no: lastInterviewQuestionPayload.sequence_no,
            claim_id: claim?.claim_id || null,
            requirement_id: requirement?.requirement_id || null,
            requirement_text: requirement?.text || null,
            question_type: "Role-specific",
            question_text: `Question ${lastInterviewQuestionPayload.sequence_no}: explain ${requirement?.text || lastInterviewQuestionPayload.role_title} and your approach.`,
            assessment_purpose: "Check understanding and reasoning.",
            claim_context: claim?.source_text || null,
            is_follow_up: false
          }
        }));
      });
      return;
    }
    if (request.url === "/api/evaluate-answer") {
      let requestBody = "";
      request.on("data", (chunk) => { requestBody += chunk.toString(); });
      request.on("end", () => {
        if (interviewMode === "evaluation-unavailable") {
          response.statusCode = 503;
          response.end(JSON.stringify({ detail: "Answer evaluation service unavailable." }));
          return;
        }
        const input = JSON.parse(requestBody);
        interviewEvaluationCount += 1;
        const followUp = input.question.is_follow_up
          ? null
          : {
              question_id: "AI-FOLLOW-UP",
              sequence_no: input.next_sequence_no,
              claim_id: input.claim?.claim_id || input.question.claim_id || null,
              requirement_id: input.question.requirement_id || null,
              requirement_text: input.question.requirement_text || null,
              question_type: "Specificity follow-up",
              question_text: `Follow-up: give a concrete example for ${input.claim?.related_skill || "this requirement"}.`,
              assessment_purpose: "Clarify implementation evidence.",
              claim_context: input.claim?.source_text || null,
              is_follow_up: true
            };
        const dimension = {
          status: "Partially Demonstrated",
          evidence: input.candidate_answer.slice(0, 100),
          reason: "A test response signal was detected."
        };
        response.end(JSON.stringify({
          success: true,
          evaluation: {
            status: "Partially Demonstrated",
            rubric_breakdown: {
              relevance: { ...dimension },
              conceptual_correctness: { ...dimension },
              reasoning: { ...dimension },
              specificity: { ...dimension },
              application: { ...dimension }
            },
            evidence_excerpt: input.candidate_answer.slice(0, 300),
            what_demonstrated: ["Relevance"],
            what_incomplete: ["Reasoning"],
            what_was_correct: [],
            accuracy_note: "Factual correctness is not independently verified.",
            concepts_to_revisit: ["Backend Engineering"],
            improvement_suggestion: "Explain one implementation detail.",
            example_structure: ["Context", "Approach", "Verification"],
            rationale: "Test evaluator signals.",
            mode: "transparent_rule_based_rubric_v1",
            evaluation_notice: "Rule-based test feedback."
          },
          follow_up_question: followUp
        }));
      });
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "Not found" }));
  });
  aiServer.listen(0, "127.0.0.1");
  await new Promise((resolve) => aiServer.once("listening", resolve));
  aiPort = aiServer.address().port;

  appPort = await getAvailablePort();
  appProcess = spawn(process.execPath, ["src/index.js"], {
    cwd: serverDir,
    env: {
      ...process.env,
      JWT_SECRET: jwtSecret,
      PREPILOT_DB_FILE: path.join(testDataDir, "test-db.json"),
      AI_SERVICE_URL: `http://127.0.0.1:${aiPort}`,
      GOOGLE_CLIENT_ID: "isolated-google-client.apps.googleusercontent.com",
      FRONTEND_ORIGINS: "http://127.0.0.1:5173,http://localhost:5173",
      PORT: String(appPort),
      HOST: "127.0.0.1"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let startupOutput = "";
  appProcess.stdout.on("data", (chunk) => { startupOutput += chunk.toString(); });
  appProcess.stderr.on("data", (chunk) => { startupOutput += chunk.toString(); });
  await waitForServer(appProcess, `${api()}/health`);

  const alice = await register("Alice Test", "alice@example.test");
  const bob = await register("Bob Test", "bob@example.test");
  assert.ok(alice.token);
  assert.ok(bob.token);

  const loginResponse = await postJson(`${api()}/auth/login`, {
    email: "alice@example.test",
    password: "A-secure-test-password-2026"
  });
  assert.equal(loginResponse.status, 200);
  const login = await loginResponse.json();
  assert.ok(login.token);
  assert.equal(JSON.stringify(login).includes(jwtSecret), false);

  const googleConfigResponse = await fetch(`${api()}/auth/google/config`);
  assert.equal(googleConfigResponse.status, 200);
  assert.deepEqual(await googleConfigResponse.json(), {
    success: true,
    enabled: true,
    client_id: "isolated-google-client.apps.googleusercontent.com"
  });
  const disallowedGoogleState = await fetch(`${api()}/auth/google/state`, {
    method: "POST",
    headers: { Origin: "https://attacker.example", "Content-Type": "application/json" },
    body: "{}"
  });
  assert.equal(disallowedGoogleState.status, 403);
  const googleStateResponse = await fetch(`${api()}/auth/google/state`, {
    method: "POST",
    headers: { Origin: "http://127.0.0.1:5173", "Content-Type": "application/json" },
    body: "{}"
  });
  assert.equal(googleStateResponse.status, 200);
  const googleStateData = await googleStateResponse.json();
  const googleStateCookie = googleStateResponse.headers.get("set-cookie");
  assert.match(googleStateCookie, /HttpOnly/i);
  assert.match(googleStateCookie, /SameSite=Lax/i);
  const googleCookie = googleStateCookie.match(/prepilot_google_state=([^;]+)/)[1];
  const forgedGoogleRole = await postJson(`${api()}/auth/google`, {
    credential: "invalid.token.value",
    state: googleStateData.state,
    role: "hr"
  });
  assert.equal(forgedGoogleRole.status, 400);
  const invalidGoogleToken = await fetch(`${api()}/auth/google`, {
    method: "POST",
    headers: {
      Origin: "http://127.0.0.1:5173",
      Cookie: `prepilot_google_state=${googleCookie}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ credential: "invalid.token.value", state: googleStateData.state })
  });
  assert.equal(invalidGoogleToken.status, 401);
  assert.match((await invalidGoogleToken.json()).error, /verify|sign-in/i);

  const missingToken = await fetch(`${api()}/auth/me`);
  assert.equal(missingToken.status, 401);
  const invalidToken = await fetch(`${api()}/auth/me`, {
    headers: { Authorization: "Bearer not-a-valid-token" }
  });
  assert.equal(invalidToken.status, 401);
  const validToken = await fetch(`${api()}/auth/me`, {
    headers: { Authorization: `Bearer ${login.token}` }
  });
  assert.equal(validToken.status, 200);
  assert.equal((await validToken.json()).user.email, "alice@example.test");

  const aliceResume1 = await uploadResume(alice.token);
  const aliceResume2 = await uploadResume(alice.token);
  const bobResume = await uploadResume(bob.token);
  const claims = [
    aliceResume1.claims[0],
    aliceResume2.claims[0],
    bobResume.claims[0]
  ];
  assert.equal(claimExtractionCount, 3);
  assert.equal(new Set(claims.map((claim) => claim.claim_id)).size, 3);
  assert.ok(claims.every((claim) => claim.candidate_confirmed === false));

  const ownerUpdate = await fetch(
    `${api()}/resumes/${aliceResume1.resume.resume_id}/claims/${claims[0].claim_id}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${alice.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ candidate_confirmed: true })
    }
  );
  assert.equal(ownerUpdate.status, 200);
  assert.equal((await ownerUpdate.json()).claim.candidate_confirmed, true);

  const anotherOwnerUpdate = await fetch(
    `${api()}/resumes/${aliceResume1.resume.resume_id}/claims/${claims[0].claim_id}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${bob.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ candidate_confirmed: true })
    }
  );
  assert.equal(anotherOwnerUpdate.status, 404);

  const invalidClaimId = await fetch(
    `${api()}/resumes/${aliceResume1.resume.resume_id}/claims/${encodeURIComponent("bad id")}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${alice.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ candidate_confirmed: true })
    }
  );
  assert.equal(invalidClaimId.status, 400);

  const restrictedUpdate = await fetch(
    `${api()}/resumes/${aliceResume1.resume.resume_id}/claims/${claims[0].claim_id}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${alice.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        candidate_confirmed: false,
        resume_id: aliceResume2.resume.resume_id,
        user_id: bob.user.user_id,
        source_reference: "Forged source"
      })
    }
  );
  assert.equal(restrictedUpdate.status, 400);

  const aliceClaims = await fetch(`${api()}/claims`, {
    headers: { Authorization: `Bearer ${alice.token}` }
  });
  const aliceClaimData = await aliceClaims.json();
  assert.equal(aliceClaims.status, 200);
  assert.equal(aliceClaimData.claims.find((claim) =>
    claim.resume_id === aliceResume1.resume.resume_id
  ).candidate_confirmed, true);
  assert.equal(aliceClaimData.claims.find((claim) =>
    claim.resume_id === aliceResume2.resume.resume_id
  ).candidate_confirmed, false);

  const bobClaims = await fetch(`${api()}/claims`, {
    headers: { Authorization: `Bearer ${bob.token}` }
  });
  const bobClaimData = await bobClaims.json();
  assert.equal(bobClaims.status, 200);
  assert.equal(bobClaimData.claims[0].candidate_confirmed, false);

  const unauthenticatedRole = await fetch(`${api()}/roles/target`);
  assert.equal(unauthenticatedRole.status, 401);

  const aliceActiveClaim = aliceResume2.claims[0];
  const confirmActiveClaim = await fetch(
    `${api()}/resumes/${aliceResume2.resume.resume_id}/claims/${aliceActiveClaim.claim_id}`,
    {
      method: "PUT",
      headers: {
        Authorization: "Bearer " + alice.token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ candidate_confirmed: true })
    }
  );
  assert.equal(confirmActiveClaim.status, 200);

  const invalidJobDescription = await postJson(
    `${api()}/roles/target`,
    { role_key: "sde", custom_jd: "Too short." },
    alice.token
  );
  assert.equal(invalidJobDescription.status, 400);

  const savedRoleResponse = await postJson(
    `${api()}/roles/target`,
    {
      role_key: "sde",
      custom_jd: "Develop software, write unit tests, and collaborate with product teams."
    },
    alice.token
  );
  assert.equal(savedRoleResponse.status, 200);
  const savedRoleData = await savedRoleResponse.json();
  assert.equal(savedRoleData.role.role_key, "sde");
  assert.equal(savedRoleData.mapping.mapped_requirements[0].status, "Matched");
  assert.equal(lastRoleMatchPayload.claims.length, 1);
  assert.equal(lastRoleMatchPayload.claims[0].claim_id, aliceActiveClaim.claim_id);
  assert.equal(lastRoleMatchPayload.claims[0].candidate_confirmed, true);

  const restoredRoleResponse = await fetch(`${api()}/roles/target`, {
    headers: { Authorization: "Bearer " + alice.token }
  });
  assert.equal(restoredRoleResponse.status, 200);
  const restoredRoleData = await restoredRoleResponse.json();
  assert.equal(restoredRoleData.role.role_id, savedRoleData.role.role_id);
  assert.equal(restoredRoleData.role.custom_jd, savedRoleData.role.custom_jd);
  assert.equal(restoredRoleData.mapping.mapped_requirements[0].supporting_claims[0], aliceActiveClaim.claim_id);

  const bobRoleResponse = await fetch(`${api()}/roles/target`, {
    headers: { Authorization: "Bearer " + bob.token }
  });
  assert.equal(bobRoleResponse.status, 200);
  assert.equal((await bobRoleResponse.json()).role, null);
  const userWithoutResumeCannotSetRole = await postJson(
    `${api()}/roles/target`,
    { role_key: "sde", custom_jd: "" },
    (await register("Charlie Test", "charlie@example.test")).token
  );
  assert.equal(userWithoutResumeCannotSetRole.status, 409);

  const unauthenticatedInterviewStart = await postJson(
    `${api()}/interview/start`,
    { interview_type: "role_specific", question_count: 5 }
  );
  assert.equal(unauthenticatedInterviewStart.status, 401);

  const userWithoutRole = await postJson(
    `${api()}/interview/start`,
    { interview_type: "role_specific", question_count: 5 },
    bob.token
  );
  assert.equal(userWithoutRole.status, 409);
  const invalidInterviewLength = await postJson(
    `${api()}/interview/start`,
    { interview_type: "role_specific", question_count: 4 },
    alice.token
  );
  assert.equal(invalidInterviewLength.status, 400);

  const sessionsBeforeUnavailable = await fetch(`${api()}/interview/sessions`, {
    headers: { Authorization: `Bearer ${alice.token}` }
  });
  const sessionCountBeforeUnavailable = (await sessionsBeforeUnavailable.json()).sessions.length;
  interviewMode = "generation-unavailable";
  const unavailableStart = await postJson(
    `${api()}/interview/start`,
    { interview_type: "role_specific", question_count: 5 },
    alice.token
  );
  assert.equal(unavailableStart.status, 502);
  const sessionsAfterUnavailable = await fetch(`${api()}/interview/sessions`, {
    headers: { Authorization: `Bearer ${alice.token}` }
  });
  assert.equal(
    (await sessionsAfterUnavailable.json()).sessions.length,
    sessionCountBeforeUnavailable,
    "A failed first question must not leave a partial session."
  );
  interviewMode = "normal";

  const invalidInterviewType = await postJson(
    `${api()}/interview/start`,
    { interview_type: "fake_interview", question_count: 5 },
    alice.token
  );
  assert.equal(invalidInterviewType.status, 400);
  const startedInterviewResponse = await postJson(
    `${api()}/interview/start`,
    { interview_type: "role_specific", question_count: 5 },
    alice.token
  );
  assert.equal(startedInterviewResponse.status, 201);
  const startedInterview = await startedInterviewResponse.json();
  const interviewSessionId = startedInterview.session.session_id;
  const firstQuestion = startedInterview.current_question;
  assert.match(interviewSessionId, /^[0-9a-f-]{36}$/i);
  assert.match(firstQuestion.question_id, /^[0-9a-f-]{36}$/i);
  assert.equal(lastInterviewQuestionPayload.role_title, "Software Development Engineer");
  assert.equal(lastInterviewQuestionPayload.custom_jd, savedRoleData.role.custom_jd);
  assert.equal(lastInterviewQuestionPayload.claims.length, 1);
  assert.equal(lastInterviewQuestionPayload.claims[0].candidate_confirmed, true);

  const sessionRead = await fetch(
    `${api()}/interview/sessions/${interviewSessionId}`,
    { headers: { Authorization: `Bearer ${alice.token}` } }
  );
  assert.equal(sessionRead.status, 200);
  assert.equal((await sessionRead.json()).current_question.question_id, firstQuestion.question_id);
  const invalidSessionRead = await fetch(
    `${api()}/interview/sessions/not-a-session`,
    { headers: { Authorization: `Bearer ${alice.token}` } }
  );
  assert.equal(invalidSessionRead.status, 400);
  const otherUserSessionRead = await fetch(
    `${api()}/interview/sessions/${interviewSessionId}`,
    { headers: { Authorization: `Bearer ${bob.token}` } }
  );
  assert.equal(otherUserSessionRead.status, 404);

  const invalidInterviewAnswer = await postJson(
    `${api()}/interview/answer`,
    {
      session_id: interviewSessionId,
      question_id: firstQuestion.question_id,
      answer_text: ""
    },
    alice.token
  );
  assert.equal(invalidInterviewAnswer.status, 400);
  const clientSuppliedClaim = await postJson(
    `${api()}/interview/answer`,
    {
      session_id: interviewSessionId,
      question_id: firstQuestion.question_id,
      answer_text: "A meaningful answer that should not accept client supplied claims.",
      skipped: false,
      claim: { claim_id: "forged-claim", source_text: "Not real evidence" }
    },
    alice.token
  );
  assert.equal(clientSuppliedClaim.status, 400);
  const invalidInterviewQuestion = await postJson(
    `${api()}/interview/answer`,
    {
      session_id: interviewSessionId,
      question_id: "bad question id",
      answer_text: "A meaningful answer for the actual saved question.",
      skipped: false
    },
    alice.token
  );
  assert.equal(invalidInterviewQuestion.status, 400);

  interviewMode = "evaluation-unavailable";
  const failedEvaluation = await postJson(
    `${api()}/interview/answer`,
    {
      session_id: interviewSessionId,
      question_id: firstQuestion.question_id,
      answer_text: "I implemented the API and tested request validation.",
      skipped: false
    },
    alice.token
  );
  assert.equal(failedEvaluation.status, 502);
  const unchangedAfterEvaluationFailure = await fetch(
    `${api()}/interview/sessions/${interviewSessionId}`,
    { headers: { Authorization: `Bearer ${alice.token}` } }
  );
  assert.equal((await unchangedAfterEvaluationFailure.json()).transcript.length, 1);
  interviewMode = "normal";

  const firstAnswerResponse = await postJson(
    `${api()}/interview/answer`,
    {
      session_id: interviewSessionId,
      question_id: firstQuestion.question_id,
      answer_text: "I implemented the API and tested request validation because invalid input could reach the service.",
      skipped: false
    },
    alice.token
  );
  assert.equal(firstAnswerResponse.status, 200);
  const firstAnswer = await firstAnswerResponse.json();
  assert.equal(firstAnswer.evaluation.status, "Partially Demonstrated");
  assert.equal("composite_score" in firstAnswer.evaluation, false);
  assert.equal("evaluator_confidence" in firstAnswer.evaluation, false);
  assert.equal(interviewEvaluationCount, 1);

  const duplicateAnswer = await postJson(
    `${api()}/interview/answer`,
    {
      session_id: interviewSessionId,
      question_id: firstQuestion.question_id,
      answer_text: "A second answer must not replace the first saved answer.",
      skipped: false
    },
    alice.token
  );
  assert.equal(duplicateAnswer.status, 409);

  const followUpResponse = await fetch(`${api()}/interview/next`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${alice.token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ session_id: interviewSessionId })
  });
  assert.equal(followUpResponse.status, 200);
  const followUpQuestion = (await followUpResponse.json()).current_question;
  assert.equal(followUpQuestion.is_follow_up, true);
  assert.notEqual(followUpQuestion.question_id, firstQuestion.question_id);

  const followUpAnswerResponse = await postJson(
    `${api()}/interview/answer`,
    {
      session_id: interviewSessionId,
      question_id: followUpQuestion.question_id,
      answer_text: "I used automated tests to validate the API response and error cases.",
      skipped: false
    },
    alice.token
  );
  assert.equal(followUpAnswerResponse.status, 200);
  const nextAfterFollowUp = await postJson(
    `${api()}/interview/next`,
    { session_id: interviewSessionId },
    alice.token
  );
  assert.equal(nextAfterFollowUp.status, 200);
  const thirdQuestion = (await nextAfterFollowUp.json()).current_question;
  assert.equal(thirdQuestion.is_follow_up, false);
  assert.equal(lastInterviewQuestionPayload.previous_questions.length, 2);

  const skipResponse = await postJson(
    `${api()}/interview/answer`,
    {
      session_id: interviewSessionId,
      question_id: thirdQuestion.question_id,
      answer_text: "",
      skipped: true
    },
    alice.token
  );
  assert.equal(skipResponse.status, 200);
  const skipEvaluation = (await skipResponse.json()).evaluation;
  assert.equal(skipEvaluation.status, "Not Assessed");
  assert.ok(Object.values(skipEvaluation.rubric_breakdown).every(
    (dimension) => dimension.status === "Not Assessed"
  ));
  const evaluationCountAfterSkip = interviewEvaluationCount;

  let nextQuestionResult = await postJson(
    `${api()}/interview/next`,
    { session_id: interviewSessionId },
    alice.token
  );
  let interviewQuestion = (await nextQuestionResult.json()).current_question;
  assert.equal(interviewEvaluationCount, evaluationCountAfterSkip);
  for (const answerNumber of [4, 5]) {
    const answerResponse = await postJson(
      `${api()}/interview/answer`,
      {
        session_id: interviewSessionId,
        question_id: interviewQuestion.question_id,
        answer_text: `I built and tested the role-specific API step ${answerNumber}, because the validation prevents invalid requests.`,
        skipped: false
      },
      alice.token
    );
    assert.equal(answerResponse.status, 200);
    nextQuestionResult = await postJson(
      `${api()}/interview/next`,
      { session_id: interviewSessionId },
      alice.token
    );
    assert.equal(nextQuestionResult.status, 200);
    const nextResult = await nextQuestionResult.json();
    if (answerNumber === 5) {
      assert.equal(nextResult.status, "completed");
      assert.equal(nextResult.report.questions_answered.length, 4);
      assert.equal(nextResult.report.questions_skipped.length, 1);
      assert.equal(nextResult.report.questions_skipped[0].evidence.status, "Not Assessed");
      assert.equal(nextResult.report.target_role, "Software Development Engineer");
    } else {
      interviewQuestion = nextResult.current_question;
    }
  }

  const persistedReport = await fetch(
    `${api()}/interview/report?session_id=${encodeURIComponent(interviewSessionId)}`,
    { headers: { Authorization: `Bearer ${alice.token}` } }
  );
  assert.equal(persistedReport.status, 200);
  const reportData = await persistedReport.json();
  assert.equal(reportData.report.status, "completed");
  assert.equal(reportData.report.questions_answered.length, 4);
  assert.ok(reportData.report.started_at);
  const skippedTopic = reportData.report.questions_skipped[0].question.requirement_text ||
    reportData.report.questions_skipped[0].question.question_type;
  assert.ok(reportData.report.concepts_not_assessed.includes(skippedTopic));
  const invalidReportId = await fetch(
    `${api()}/interview/report?session_id=not-a-session`,
    { headers: { Authorization: "Bearer " + alice.token } }
  );
  assert.equal(invalidReportId.status, 400);
  const extraReportQuery = await fetch(
    `${api()}/interview/report?session_id=${encodeURIComponent(interviewSessionId)}&extra=1`,
    { headers: { Authorization: "Bearer " + alice.token } }
  );
  assert.equal(extraReportQuery.status, 400);
  const duplicateReportQuery = await fetch(
    `${api()}/interview/report?session_id=${encodeURIComponent(interviewSessionId)}&session_id=${encodeURIComponent(interviewSessionId)}`,
    { headers: { Authorization: "Bearer " + alice.token } }
  );
  assert.equal(duplicateReportQuery.status, 400);
  const otherUserReport = await fetch(
    `${api()}/interview/report?session_id=${encodeURIComponent(interviewSessionId)}`,
    { headers: { Authorization: `Bearer ${bob.token}` } }
  );
  assert.equal(otherUserReport.status, 404);
  const completedSessions = await fetch(`${api()}/interview/sessions`, {
    headers: { Authorization: `Bearer ${alice.token}` }
  });
  assert.equal(
    (await completedSessions.json()).sessions.find(
      (item) => item.session_id === interviewSessionId
    ).status,
    "completed"
  );

  const secondInterviewResponse = await postJson(
    `${api()}/interview/start`,
    { interview_type: "role_specific", question_count: 5 },
    alice.token
  );
  assert.equal(secondInterviewResponse.status, 201);
  const secondInterview = await secondInterviewResponse.json();
  let secondQuestion = secondInterview.current_question;
  for (let questionNumber = 1; questionNumber <= 5; questionNumber += 1) {
    const skippedAnswer = await postJson(
      `${api()}/interview/answer`,
      {
        session_id: secondInterview.session.session_id,
        question_id: secondQuestion.question_id,
        answer_text: "",
        skipped: true
      },
      alice.token
    );
    assert.equal(skippedAnswer.status, 200);
    const next = await postJson(
      `${api()}/interview/next`,
      { session_id: secondInterview.session.session_id },
      alice.token
    );
    assert.equal(next.status, 200);
    const nextResult = await next.json();
    if (questionNumber === 5) {
      assert.equal(nextResult.status, "completed");
      assert.equal(nextResult.report.questions_skipped.length, 5);
    } else {
      secondQuestion = nextResult.current_question;
    }
  }

  const incompleteInterviewResponse = await postJson(
    `${api()}/interview/start`,
    { interview_type: "role_specific", question_count: 5 },
    alice.token
  );
  assert.equal(incompleteInterviewResponse.status, 201);
  const incompleteInterview = await incompleteInterviewResponse.json();
  const incompleteReport = await fetch(
    `${api()}/interview/report?session_id=${encodeURIComponent(incompleteInterview.session.session_id)}`,
    { headers: { Authorization: "Bearer " + alice.token } }
  );
  assert.equal(incompleteReport.status, 409);

  const updatedSessionsResponse = await fetch(`${api()}/interview/sessions`, {
    headers: { Authorization: "Bearer " + alice.token }
  });
  const aliceSessions = (await updatedSessionsResponse.json()).sessions;
  assert.equal(aliceSessions.length, 3);
  const firstSummary = aliceSessions.find((item) => item.session_id === interviewSessionId);
  assert.equal(firstSummary.status, "completed");
  assert.equal(firstSummary.answered_count, 4);
  assert.equal(firstSummary.skipped_count, 1);
  assert.equal(firstSummary.report_available, true);
  assert.equal(
    aliceSessions.find((item) => item.session_id === incompleteInterview.session.session_id)
      .report_available,
    false
  );

  const unauthenticatedProgress = await fetch(`${api()}/interview/progress`);
  assert.equal(unauthenticatedProgress.status, 401);
  const aliceProgressResponse = await fetch(`${api()}/interview/progress`, {
    headers: { Authorization: "Bearer " + alice.token }
  });
  assert.equal(aliceProgressResponse.status, 200);
  const aliceProgress = await aliceProgressResponse.json();
  assert.deepEqual(aliceProgress.totals, {
    interviews: 3,
    completed: 2,
    incomplete: 1,
    questions_answered: 4,
    questions_skipped: 6
  });
  assert.equal(aliceProgress.by_role[0].count, 3);
  assert.equal(aliceProgress.by_type.find((item) => item.interview_type === "role_specific").count, 3);
  assert.equal(aliceProgress.sessions.length, 3);
  assert.ok(aliceProgress.concepts.not_assessed.includes(skippedTopic));
  assert.ok(aliceProgress.recurring_weak_topics.length > 0);
  assert.ok(aliceProgress.concepts_to_revisit.some((item) => item.concept === "Backend Engineering"));

  const bobProgressResponse = await fetch(`${api()}/interview/progress`, {
    headers: { Authorization: "Bearer " + bob.token }
  });
  assert.equal(bobProgressResponse.status, 200);
  const bobProgress = await bobProgressResponse.json();
  assert.equal(bobProgress.totals.interviews, 0);
  assert.deepEqual(bobProgress.sessions, []);

  assert.equal(startupOutput.includes(jwtSecret), false, "JWT secret must not appear in backend output.");
  console.log("HTTP security tests passed: auth, ownership, claims, target roles, adaptive interview persistence, report history, progress aggregation, malformed query validation, and user isolation.");
}

run().catch((error) => {
  console.error("HTTP security test failed:", error);
  process.exitCode = 1;
}).finally(async () => {
  await stopChild(appProcess);
  if (aiServer?.listening) {
    await new Promise((resolve, reject) => aiServer.close((error) => error ? reject(error) : resolve()));
  }
  rmSync(testDataDir, { recursive: true, force: true });
});
