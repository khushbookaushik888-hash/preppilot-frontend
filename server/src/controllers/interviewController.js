/**
 * Authenticated interview sessions, answer evaluation, and evidence reports.
 */
import { randomUUID } from "node:crypto";
import { store } from "../db/store.js";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const INTERVIEW_TYPES = new Set([
  "technical_fundamentals",
  "resume_project",
  "role_specific",
  "scenario_problem_solving"
]);
const EVALUATION_STATUSES = new Set([
  "Demonstrated",
  "Partially Demonstrated",
  "Not Yet Demonstrated",
  "Not Assessed"
]);
const RUBRIC_DIMENSIONS = [
  "relevance",
  "conceptual_correctness",
  "reasoning",
  "specificity",
  "application"
];
const SESSION_ID_PATTERN = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|sess_[a-zA-Z0-9_-]{1,60})$/i;
const QUESTION_ID_PATTERN = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|Q-[0-9]{2,3})$/i;

class InterviewServiceError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyFields(value, allowedFields) {
  return isObject(value) && Object.keys(value).every((key) => allowedFields.has(key));
}

function isValidSessionId(value) {
  return typeof value === "string" && SESSION_ID_PATTERN.test(value);
}

function isValidQuestionId(value) {
  return typeof value === "string" && QUESTION_ID_PATTERN.test(value);
}

async function callAiService(endpoint, body) {
  let response;
  try {
    response = await fetch(`${AI_SERVICE_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000)
    });
  } catch (error) {
    console.warn(`Interview AI service unavailable for ${endpoint}:`, error.message);
    throw new InterviewServiceError(
      "The interview service is unavailable. Your saved answers have not been changed; please retry.",
      503
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new InterviewServiceError("The interview service returned an unreadable response.", 502);
  }
  if (!response.ok || data?.success === false) {
    const status = response.status >= 500 ? 502 : 400;
    throw new InterviewServiceError(
      data?.detail || data?.error || "The interview service could not complete this request.",
      status
    );
  }
  return data;
}

function getConfirmedClaims(userId, resumeId) {
  return store.getClaimsByUserId(userId).filter(
    (claim) =>
      claim.resume_id === resumeId &&
      claim.candidate_confirmed === true &&
      typeof claim.source_text === "string"
  );
}

function isValidGeneratedQuestion(question, requirements, claims) {
  const requirementIds = new Set(requirements.map((requirement) => requirement.requirement_id));
  const claimIds = new Set(claims.map((claim) => claim.claim_id));
  return Boolean(
    isObject(question) &&
    typeof question.question_text === "string" &&
    question.question_text.trim().length >= 20 &&
    question.question_text.length <= 2000 &&
    typeof question.question_type === "string" &&
    question.question_type.length > 0 &&
    (question.claim_id == null || claimIds.has(question.claim_id)) &&
    (question.requirement_id == null || requirementIds.has(question.requirement_id)) &&
    typeof question.is_follow_up === "boolean"
  );
}

function persistableQuestion(question, sessionId, sequenceNo) {
  return {
    question_id: randomUUID(),
    session_id: sessionId,
    sequence_no: sequenceNo,
    claim_id: question.claim_id || null,
    requirement_id: question.requirement_id || null,
    requirement_text: question.requirement_text || null,
    question_type: question.question_type,
    question_text: question.question_text.trim(),
    assessment_purpose: typeof question.assessment_purpose === "string"
      ? question.assessment_purpose.slice(0, 1000)
      : "",
    claim_context: typeof question.claim_context === "string"
      ? question.claim_context.slice(0, 4000)
      : null,
    is_follow_up: question.is_follow_up,
    created_at: new Date().toISOString()
  };
}

function isValidEvaluation(evaluation) {
  return Boolean(
    isObject(evaluation) &&
    EVALUATION_STATUSES.has(evaluation.status) &&
    isObject(evaluation.rubric_breakdown) &&
    RUBRIC_DIMENSIONS.every((key) =>
      isObject(evaluation.rubric_breakdown[key]) &&
      EVALUATION_STATUSES.has(evaluation.rubric_breakdown[key].status) &&
      typeof evaluation.rubric_breakdown[key].evidence === "string" &&
      typeof evaluation.rubric_breakdown[key].reason === "string"
    ) &&
    typeof evaluation.evidence_excerpt === "string" &&
    Array.isArray(evaluation.what_demonstrated) &&
    Array.isArray(evaluation.what_incomplete) &&
    Array.isArray(evaluation.what_was_correct) &&
    typeof evaluation.accuracy_note === "string" &&
    Array.isArray(evaluation.concepts_to_revisit) &&
    typeof evaluation.improvement_suggestion === "string" &&
    Array.isArray(evaluation.example_structure) &&
    typeof evaluation.rationale === "string" &&
    typeof evaluation.evaluation_notice === "string"
  );
}

function isValidFollowUp(question, requirements, claims) {
  return question == null || (
    isValidGeneratedQuestion(question, requirements, claims) &&
    question.is_follow_up === true
  );
}

function getSessionDetails(userId, sessionId) {
  if (!isValidSessionId(sessionId)) return { error: "invalid" };
  const session = store.getInterviewSession(userId, sessionId);
  if (!session) return { error: "missing" };
  return {
    session,
    transcript: store.getSessionTranscript(sessionId)
  };
}

function createReport(session, transcript) {
  const allAnswered = transcript.filter((entry) => entry.answer);
  const questionsSkipped = allAnswered.filter((entry) => entry.answer.skipped === true);
  const questionsAnswered = allAnswered.filter((entry) => entry.answer.skipped !== true);
  const concepts = (status) => {
    const values = [];
    for (const entry of questionsAnswered) {
      if (entry.evidence?.status !== status) continue;
      const label = entry.question.requirement_text ||
        entry.question.question_type ||
        "Interview topic";
      if (!values.includes(label)) values.push(label);
    }
    return values;
  };

  const strongAreas = new Set();
  const areasToImprove = new Set();
  const recommendedNextSteps = [];
  const conceptsNotAssessed = new Set();
  for (const entry of questionsAnswered) {
    if (entry.evidence?.status === "Not Assessed") {
      conceptsNotAssessed.add(
        entry.question.requirement_text ||
        entry.question.question_type ||
        "Interview topic"
      );
    }
    const rubric = isObject(entry.evidence?.rubric_json)
      ? entry.evidence.rubric_json
      : {};
    const topic = entry.question.requirement_text ||
      entry.question.question_type ||
      "Interview topic";
    let hasAreaToImprove = false;
    for (const [dimension, result] of Object.entries(rubric)) {
      const label = dimension.replaceAll("_", " ");
      if (result?.status === "Demonstrated") strongAreas.add(`${topic}: ${label}`);
      if (result?.status === "Partially Demonstrated" || result?.status === "Not Yet Demonstrated") {
        hasAreaToImprove = true;
        areasToImprove.add(`${topic}: ${label}`);
      }
    }
    if (hasAreaToImprove && isObject(entry.evidence?.evaluation_json)) {
      const evaluation = entry.evidence.evaluation_json;
      if (
        typeof evaluation.rationale === "string" &&
        evaluation.rationale.trim() &&
        typeof evaluation.improvement_suggestion === "string" &&
        evaluation.improvement_suggestion.trim()
      ) {
        recommendedNextSteps.push({
          topic,
          why: evaluation.rationale,
          practice_activity: evaluation.improvement_suggestion
        });
      }
    }
  }

  for (const entry of questionsSkipped) {
    conceptsNotAssessed.add(
      entry.question.requirement_text ||
      entry.question.question_type ||
      "Interview topic"
    );
  }

  return {
    session_id: session.session_id,
    target_role: session.role_snapshot?.role_title || "Saved target role",
    interview_type: session.interview_type,
    status: session.status,
    started_at: session.started_at || null,
    question_count: session.question_count,
    answered_count: questionsAnswered.length,
    skipped_count: questionsSkipped.length,
    questions_answered: questionsAnswered,
    questions_skipped: questionsSkipped,
    demonstrated_concepts: concepts("Demonstrated"),
    partially_demonstrated_concepts: concepts("Partially Demonstrated"),
    topics_not_yet_demonstrated: concepts("Not Yet Demonstrated"),
    concepts_not_assessed: [...conceptsNotAssessed],
    strong_areas: [...strongAreas],
    areas_to_improve: [...areasToImprove],
    recommended_next_steps: recommendedNextSteps,
    evaluation_notice: (
      "Feedback uses transparent rule-based text signals. It is formative and does not verify " +
      "technical correctness or predict hiring or employment outcomes."
    )
  };
}

function getCurrentQuestion(transcript) {
  return transcript.find((entry) => !entry.answer)?.question || null;
}

function latestEvaluation(transcript) {
  const latest = [...transcript].reverse().find((entry) => entry.answer);
  return latest?.evidence?.evaluation_json || null;
}

function getClaimForQuestion(userId, session, question) {
  if (!question.claim_id) return {};
  const claim = store.getClaimsByUserId(userId).find(
    (item) =>
      item.claim_id === question.claim_id &&
      item.resume_id === session.resume_id &&
      item.candidate_confirmed === true
  );
  return claim || null;
}

function skippedEvaluation() {
  const dimension = {
    status: "Not Assessed",
    evidence: "",
    reason: "This question was skipped and was not evaluated."
  };
  return {
    status: "Not Assessed",
    rubric_breakdown: Object.fromEntries(
      RUBRIC_DIMENSIONS.map((key) => [key, { ...dimension }])
    ),
    evidence_excerpt: "",
    what_demonstrated: [],
    what_incomplete: [],
    what_was_correct: [],
    accuracy_note: "Skipped answers are not evaluated for technical correctness.",
    concepts_to_revisit: [],
    improvement_suggestion: "No improvement is inferred from a skipped question.",
    example_structure: [],
    rationale: "Skipped questions are recorded as Not Assessed and are not penalized.",
    mode: "transparent_rule_based_rubric_v1",
    evaluation_notice: "Skipped questions are not assessed or penalized."
  };
}

function sendInterviewError(res, error) {
  if (error instanceof InterviewServiceError) {
    return res.status(error.status).json({ success: false, error: error.message });
  }
  console.error("Interview request failed:", error);
  return res.status(500).json({
    success: false,
    error: "Unable to save or retrieve this interview. Please try again."
  });
}

function validateStartBody(body) {
  return hasOnlyFields(body, new Set(["interview_type", "question_count"])) &&
    INTERVIEW_TYPES.has(body.interview_type) &&
    [5, 10, 15].includes(body.question_count);
}

export async function startInterview(req, res) {
  try {
    if (!validateStartBody(req.body)) {
      return res.status(400).json({
        success: false,
        error: "Choose an interview type and a length of 5, 10, or 15 questions."
      });
    }
    const userId = req.user.user_id;
    const roleData = store.getTargetRoleByUserId(userId);
    if (!roleData) {
      return res.status(409).json({
        success: false,
        error: "Set up a target role before starting interview practice."
      });
    }
    const resume = store.getResumeByUserId(userId);
    if (!resume) {
      return res.status(409).json({
        success: false,
        error: "Upload and review a resume before starting interview practice."
      });
    }

    const claims = getConfirmedClaims(userId, resume.resume_id);
    const sessionId = randomUUID();
    const startedAt = new Date().toISOString();
    const session = {
      session_id: sessionId,
      user_id: userId,
      resume_id: resume.resume_id,
      role_id: roleData.role.role_id,
      role_snapshot: roleData.role,
      requirements_snapshot: roleData.requirements,
      interview_type: req.body.interview_type,
      question_count: req.body.question_count,
      status: "active",
      started_at: startedAt
    };

    const generated = await callAiService("/api/generate-interview-question", {
      interview_type: session.interview_type,
      role_title: roleData.role.role_title,
      role_key: roleData.role.role_key,
      custom_jd: roleData.role.custom_jd || "",
      sequence_no: 1,
      claims,
      requirements: roleData.requirements,
      previous_questions: []
    });
    if (
      !generated?.success ||
      !isValidGeneratedQuestion(generated.question, roleData.requirements, claims)
    ) {
      throw new InterviewServiceError("The interview service returned an invalid question.", 502);
    }

    const question = persistableQuestion(generated.question, sessionId, 1);
    const savedSession = store.createInterviewStart(session, question);
    if (!savedSession) {
      throw new Error("Unable to create a unique interview session.");
    }
    return res.status(201).json({
      success: true,
      session: {
        session_id: sessionId,
        target_role: roleData.role.role_title,
        interview_type: session.interview_type,
        question_count: session.question_count,
        status: session.status,
        started_at: startedAt
      },
      current_question: question,
      confirmed_claim_count: claims.length
    });
  } catch (error) {
    return sendInterviewError(res, error);
  }
}

export function getInterviewSessions(req, res) {
  const sessions = store.getInterviewSessionsByUserId(req.user.user_id).map((session) => {
    const transcript = store.getSessionTranscript(session.session_id);
    const answered = transcript.filter((entry) => entry.answer && entry.answer.skipped !== true);
    const skipped = transcript.filter((entry) => entry.answer?.skipped === true);
    return {
      session_id: session.session_id,
      target_role: session.role_snapshot?.role_title || "Saved target role",
      interview_type: session.interview_type,
      question_count: session.question_count,
      answered_count: answered.length,
      skipped_count: skipped.length,
      status: session.status,
      report_available: session.status === "completed",
      started_at: session.started_at,
      ended_at: session.ended_at || null
    };
  });
  return res.json({ success: true, sessions });
}

export function getInterviewProgress(req, res) {
  const sessions = store.getInterviewSessionsByUserId(req.user.user_id);
  const byType = new Map();
  const byRole = new Map();
  const topicStatuses = new Map();
  const weakTopics = new Map();
  const conceptsToRevisit = new Map();
  const totals = {
    interviews: sessions.length,
    completed: 0,
    incomplete: 0,
    questions_answered: 0,
    questions_skipped: 0
  };

  const sessionProgress = sessions.map((session) => {
    const targetRole = session.role_snapshot?.role_title || "Saved target role";
    const interviewType = session.interview_type || "unknown";
    byType.set(interviewType, (byType.get(interviewType) || 0) + 1);
    byRole.set(targetRole, (byRole.get(targetRole) || 0) + 1);
    if (session.status === "completed") totals.completed += 1;
    else totals.incomplete += 1;

    const transcript = store.getSessionTranscript(session.session_id);
    const answered = transcript.filter((entry) => entry.answer && entry.answer.skipped !== true);
    const skipped = transcript.filter((entry) => entry.answer?.skipped === true);
    totals.questions_answered += answered.length;
    totals.questions_skipped += skipped.length;

    const evaluationCounts = Object.fromEntries(
      ["Demonstrated", "Partially Demonstrated", "Not Yet Demonstrated", "Not Assessed"]
        .map((status) => [status, 0])
    );
    for (const entry of transcript) {
      const topic = entry.question.requirement_text ||
        entry.question.question_type ||
        "Interview topic";
      const evidenceStatus = entry.evidence?.status;
      if (entry.answer?.skipped === true || evidenceStatus === "Not Assessed") {
        topicStatuses.set(`Not Assessed:${topic}`, { topic, status: "Not Assessed" });
      } else if ([
        "Demonstrated",
        "Partially Demonstrated",
        "Not Yet Demonstrated"
      ].includes(evidenceStatus)) {
        topicStatuses.set(`${evidenceStatus}:${topic}`, { topic, status: evidenceStatus });
      }

      const rubric = isObject(entry.evidence?.rubric_json)
        ? entry.evidence.rubric_json
        : {};
      for (const [dimension, result] of Object.entries(rubric)) {
        if (!isObject(result)) continue;
        if (Object.hasOwn(evaluationCounts, result.status)) {
          evaluationCounts[result.status] += 1;
        }
        if (result.status === "Partially Demonstrated" || result.status === "Not Yet Demonstrated") {
          const key = `${topic}:${dimension}`;
          weakTopics.set(key, {
            topic,
            dimension,
            occurrences: (weakTopics.get(key)?.occurrences || 0) + 1
          });
        }
      }

      const evaluation = entry.evidence?.evaluation_json;
      if (!isObject(evaluation) || !Array.isArray(evaluation.concepts_to_revisit)) continue;
      for (const concept of evaluation.concepts_to_revisit) {
        if (typeof concept !== "string" || !concept.trim()) continue;
        conceptsToRevisit.set(concept, (conceptsToRevisit.get(concept) || 0) + 1);
      }
    }

    return {
      session_id: session.session_id,
      target_role: targetRole,
      interview_type: interviewType,
      status: session.status || "unknown",
      started_at: session.started_at || null,
      answered_count: answered.length,
      skipped_count: skipped.length,
      evaluation_counts: evaluationCounts
    };
  });

  return res.json({
    success: true,
    totals,
    by_type: [...byType].map(([interview_type, count]) => ({ interview_type, count })),
    by_role: [...byRole].map(([target_role, count]) => ({ target_role, count })),
    concepts: {
      demonstrated: [...topicStatuses.values()]
        .filter((item) => item.status === "Demonstrated")
        .map((item) => item.topic),
      partially_demonstrated: [...topicStatuses.values()]
        .filter((item) => item.status === "Partially Demonstrated")
        .map((item) => item.topic),
      not_yet_demonstrated: [...topicStatuses.values()]
        .filter((item) => item.status === "Not Yet Demonstrated")
        .map((item) => item.topic),
      not_assessed: [...topicStatuses.values()]
        .filter((item) => item.status === "Not Assessed")
        .map((item) => item.topic)
    },
    recurring_weak_topics: [...weakTopics.values()]
      .sort((left, right) => right.occurrences - left.occurrences),
    concepts_to_revisit: [...conceptsToRevisit]
      .map(([concept, occurrences]) => ({ concept, occurrences }))
      .sort((left, right) => right.occurrences - left.occurrences),
    sessions: sessionProgress
  });
}

export function getInterviewSession(req, res) {
  const details = getSessionDetails(req.user.user_id, req.params.sessionId);
  if (details.error === "invalid") {
    return res.status(400).json({ success: false, error: "Invalid interview session ID." });
  }
  if (details.error) {
    return res.status(404).json({ success: false, error: "Interview session not found." });
  }
  const { session, transcript } = details;
  const result = {
    session: {
      session_id: session.session_id,
      target_role: session.role_snapshot?.role_title || "Saved target role",
      interview_type: session.interview_type,
      question_count: session.question_count,
      answered_count: transcript.filter((entry) =>
        entry.answer && entry.answer.skipped !== true
      ).length,
      status: session.status,
      started_at: session.started_at,
      ended_at: session.ended_at || null
    },
    transcript,
    current_question: getCurrentQuestion(transcript),
    last_evaluation: latestEvaluation(transcript)
  };
  if (session.status === "completed") result.report = createReport(session, transcript);
  return res.json({ success: true, ...result });
}

export async function submitAnswer(req, res) {
  try {
    const allowed = new Set(["session_id", "question_id", "answer_text", "skipped"]);
    if (
      !hasOnlyFields(req.body, allowed) ||
      !isValidSessionId(req.body.session_id) ||
      !isValidQuestionId(req.body.question_id) ||
      typeof req.body.skipped !== "boolean" ||
      typeof req.body.answer_text !== "string" ||
      req.body.answer_text.length > 10000 ||
      (!req.body.skipped && !req.body.answer_text.trim())
    ) {
      return res.status(400).json({
        success: false,
        error: "Provide a valid session, current question, and answer, or explicitly skip."
      });
    }
    const userId = req.user.user_id;
    const details = getSessionDetails(userId, req.body.session_id);
    if (details.error) {
      return res.status(details.error === "invalid" ? 400 : 404).json({
        success: false,
        error: details.error === "invalid" ? "Invalid interview session ID." : "Interview session not found."
      });
    }
    const { session, transcript } = details;
    if (session.status !== "active") {
      return res.status(409).json({ success: false, error: "This interview is already complete." });
    }
    const currentQuestion = getCurrentQuestion(transcript);
    if (!currentQuestion || currentQuestion.question_id !== req.body.question_id) {
      return res.status(409).json({
        success: false,
        error: "This is not the unanswered question for this interview."
      });
    }
    const claim = getClaimForQuestion(userId, session, currentQuestion);
    if (currentQuestion.claim_id && !claim) {
      return res.status(409).json({
        success: false,
        error: "The resume evidence for this question is no longer confirmed. Restart with current evidence."
      });
    }

    let evaluation;
    let followUp = null;
    if (req.body.skipped) {
      evaluation = skippedEvaluation();
    } else {
      const evaluationData = await callAiService("/api/evaluate-answer", {
        question: currentQuestion,
        candidate_answer: req.body.answer_text.trim(),
        claim: claim || {},
        skipped: false,
        next_sequence_no: transcript.length + 1,
        previous_questions: transcript.map((entry) => entry.question.question_text)
      });
      evaluation = evaluationData?.evaluation;
      followUp = evaluationData?.follow_up_question || null;
      const claims = getConfirmedClaims(userId, session.resume_id);
      if (!evaluationData?.success || !isValidEvaluation(evaluation)) {
        throw new InterviewServiceError("The evaluation service returned incomplete feedback.", 502);
      }
      if (!isValidFollowUp(followUp, session.requirements_snapshot || [], claims)) {
        throw new InterviewServiceError("The evaluation service returned an invalid follow-up question.", 502);
      }
    }

    const answerId = randomUUID();
    const evidence = {
      evidence_id: randomUUID(),
      answer_id: answerId,
      claim_id: currentQuestion.claim_id || null,
      rubric_json: evaluation.rubric_breakdown,
      evidence_excerpt: evaluation.evidence_excerpt,
      status: evaluation.status,
      rationale: evaluation.rationale,
      improvement_suggestion: evaluation.improvement_suggestion,
      follow_up_question: followUp,
      evaluation_json: evaluation,
      created_at: new Date().toISOString()
    };
    const saved = store.saveInterviewResponse({
      answer_id: answerId,
      question_id: currentQuestion.question_id,
      session_id: session.session_id,
      user_id: userId,
      answer_text: req.body.skipped ? "" : req.body.answer_text.trim(),
      skipped: req.body.skipped,
      submitted_at: new Date().toISOString()
    }, evidence);
    if (!saved) {
      return res.status(409).json({
        success: false,
        error: "This question was already answered. Refresh the session to continue."
      });
    }
    return res.json({
      success: true,
      evaluation,
      next_question_available: true
    });
  } catch (error) {
    return sendInterviewError(res, error);
  }
}

export async function getNextInterviewQuestion(req, res) {
  try {
    if (
      !hasOnlyFields(req.body, new Set(["session_id"])) ||
      !isValidSessionId(req.body.session_id)
    ) {
      return res.status(400).json({ success: false, error: "Provide a valid interview session ID." });
    }
    const details = getSessionDetails(req.user.user_id, req.body.session_id);
    if (details.error) {
      return res.status(details.error === "invalid" ? 400 : 404).json({
        success: false,
        error: details.error === "invalid" ? "Invalid interview session ID." : "Interview session not found."
      });
    }
    const { session, transcript } = details;
    if (session.status !== "active") {
      return res.json({
        success: true,
        status: "completed",
        report: createReport(session, transcript)
      });
    }

    const pending = getCurrentQuestion(transcript);
    if (pending) {
      return res.json({ success: true, status: "active", current_question: pending });
    }
    const answeredCount = transcript.filter((entry) => entry.answer).length;
    if (answeredCount >= session.question_count) {
      const completed = store.completeSession(req.user.user_id, session.session_id);
      if (!completed) {
        return res.status(404).json({ success: false, error: "Interview session not found." });
      }
      return res.json({
        success: true,
        status: "completed",
        report: createReport(completed, transcript)
      });
    }

    const lastEntry = [...transcript].reverse().find((entry) => entry.answer);
    const candidateFollowUp = lastEntry?.answer?.skipped
      ? null
      : lastEntry?.evidence?.follow_up_question;
    const nextSequence = transcript.length + 1;
    let nextQuestion;
    const claims = getConfirmedClaims(req.user.user_id, session.resume_id);
    const requirements = session.requirements_snapshot || [];

    if (
      candidateFollowUp &&
      isValidFollowUp(candidateFollowUp, requirements, claims) &&
      !transcript.some((entry) => (
        entry.question.question_text.trim().toLowerCase() ===
        candidateFollowUp.question_text.trim().toLowerCase()
      ))
    ) {
      nextQuestion = candidateFollowUp;
    } else {
      const generated = await callAiService("/api/generate-interview-question", {
        interview_type: session.interview_type,
        role_title: session.role_snapshot.role_title,
        role_key: session.role_snapshot.role_key,
        custom_jd: session.role_snapshot.custom_jd || "",
        sequence_no: nextSequence,
        claims,
        requirements,
        previous_questions: transcript.map((entry) => entry.question.question_text)
      });
      if (
        !generated?.success ||
        !isValidGeneratedQuestion(generated.question, requirements, claims) ||
        transcript.some((entry) => (
          entry.question.question_text.trim().toLowerCase() ===
          generated.question.question_text.trim().toLowerCase()
        ))
      ) {
        throw new InterviewServiceError(
          "A distinct valid next question could not be generated. Your answer is saved; retry to continue.",
          502
        );
      }
      nextQuestion = generated.question;
    }

    const savedQuestion = persistableQuestion(nextQuestion, session.session_id, nextSequence);
    if (!store.saveInterviewQuestion(session.session_id, savedQuestion)) {
      return res.status(409).json({
        success: false,
        error: "The next question could not be saved. Refresh the session and try again."
      });
    }
    return res.json({
      success: true,
      status: "active",
      current_question: savedQuestion
    });
  } catch (error) {
    return sendInterviewError(res, error);
  }
}

export function getEvidenceReport(req, res) {
  const sessionId = req.query.session_id;
  if (
    Object.keys(req.query).length !== 1 ||
    typeof sessionId !== "string" ||
    !isValidSessionId(sessionId)
  ) {
    return res.status(400).json({ success: false, error: "A valid interview session_id is required." });
  }
  const details = getSessionDetails(req.user.user_id, sessionId);
  if (details.error) {
    return res.status(404).json({ success: false, error: "Interview session not found." });
  }
  if (details.session.status !== "completed") {
    return res.status(409).json({
      success: false,
      error: "Complete this interview before opening its report."
    });
  }
  return res.json({
    success: true,
    report: createReport(details.session, details.transcript)
  });
}

export async function getPracticalScenario(req, res) {
  try {
    const userId = req.user.user_id;
    const resume = store.getResumeByUserId(userId);
    if (!resume) {
      return res.status(409).json({ success: false, error: "Upload a resume before requesting a scenario." });
    }
    const claims = getConfirmedClaims(userId, resume.resume_id);
    const claim = claims.find((item) => item.claim_type === "Project") || claims[0];
    if (!claim) {
      return res.status(409).json({ success: false, error: "Confirm resume evidence before requesting a scenario." });
    }
    const data = await callAiService("/api/generate-scenario", { claim });
    if (!data?.success || !isObject(data.scenario)) {
      throw new InterviewServiceError("The scenario service returned an invalid scenario.", 502);
    }
    return res.json({ success: true, scenario: data.scenario, claim });
  } catch (error) {
    return sendInterviewError(res, error);
  }
}

export async function submitPracticalScenario(req, res) {
  try {
    const allowed = new Set(["session_id", "scenario_id", "candidate_response", "claim_id"]);
    if (
      !hasOnlyFields(req.body, allowed) ||
      !isValidSessionId(req.body.session_id) ||
      typeof req.body.scenario_id !== "string" ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(req.body.scenario_id) ||
      typeof req.body.candidate_response !== "string" ||
      req.body.candidate_response.trim().length === 0 ||
      req.body.candidate_response.length > 10000 ||
      (req.body.claim_id != null && typeof req.body.claim_id !== "string")
    ) {
      return res.status(400).json({ success: false, error: "Provide a valid scenario and response." });
    }
    const details = getSessionDetails(req.user.user_id, req.body.session_id);
    if (details.error) {
      return res.status(details.error === "invalid" ? 400 : 404).json({
        success: false,
        error: details.error === "invalid" ? "Invalid interview session ID." : "Interview session not found."
      });
    }
    const userId = req.user.user_id;
    const claim = req.body.claim_id
      ? getConfirmedClaims(userId, details.session.resume_id).find(
        (item) => item.claim_id === req.body.claim_id
      )
      : null;
    if (req.body.claim_id && !claim) {
      return res.status(404).json({ success: false, error: "Confirmed resume evidence not found." });
    }
    const data = await callAiService("/api/evaluate-scenario", {
      scenario_id: req.body.scenario_id,
      candidate_response: req.body.candidate_response.trim()
    });
    if (!data?.success || !isObject(data.result)) {
      throw new InterviewServiceError("The scenario evaluator returned an invalid result.", 502);
    }
    store.savePracticalTask({
      task_id: randomUUID(),
      user_id: userId,
      session_id: details.session.session_id,
      claim_id: claim?.claim_id || null,
      task_type: "Failure and diagnostic scenario",
      prompt: req.body.scenario_id,
      candidate_response: req.body.candidate_response.trim(),
      rubric_json: data.result.matched_expectations || [],
      status: data.result.status,
      score: typeof data.result.score === "number" ? data.result.score : null,
      created_at: new Date().toISOString()
    });
    return res.json({ success: true, result: data.result });
  } catch (error) {
    return sendInterviewError(res, error);
  }
}
