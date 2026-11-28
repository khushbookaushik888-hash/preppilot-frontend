/**
 * PrePilot 2.0 Relational Data Layer
 * Implements full SRS v2.0 Section 7.1 entities with strict user-level data isolation.
 * Persists data to JSON storage with relational integrity.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, "../../data");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_FILE = process.env.PREPILOT_DB_FILE || path.join(DATA_DIR, "preppilot_db.json");

const INITIAL_DB = {
  users: [],
  resume_versions: [],
  resume_claims: [],
  target_roles: [],
  role_requirements: [],
  claim_requirement_links: [],
  interview_sessions: [],
  interview_questions: [],
  answers: [],
  evidence_records: [],
  practical_tasks: [],
  recommendations: [],
  candidate_profiles: [],
  readiness_records: []
};

class RelationalStore {
  constructor() {
    this.db = this._load();
  }

  _load() {
    if (!fs.existsSync(DB_FILE)) {
      this._save(INITIAL_DB);
      return INITIAL_DB;
    }

    let parsed;
    try {
      const raw = fs.readFileSync(DB_FILE, "utf-8");
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new Error(
        `Database file could not be read as valid JSON; refusing to overwrite it: ${DB_FILE}`,
        { cause: error }
      );
    }

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      Object.entries(parsed).some(([key, value]) =>
        Object.hasOwn(INITIAL_DB, key) && !Array.isArray(value)
      )
    ) {
      throw new Error(`Database file has an invalid structure; refusing to overwrite it: ${DB_FILE}`);
    }

    return { ...INITIAL_DB, ...parsed };
  }

  _save(data = this.db) {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), "utf-8");
    } catch (e) {
      console.error("Failed to persist DB to disk.");
      throw new Error("The data store could not save this change.");
    }
  }

  // --- Users ---
  findUserByEmail(email) {
    return this.db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  }

  findUserByGoogleSub(googleSub) {
    return this.db.users.find((user) => user.google_sub === googleSub) || null;
  }

  findUserById(userId) {
    return this.db.users.find((u) => u.user_id === userId);
  }

  createUser(userData) {
    if (
      this.findUserByEmail(userData.email) ||
      (userData.google_sub && this.findUserByGoogleSub(userData.google_sub))
    ) {
      return null;
    }
    this.db.users.push(userData);
    try {
      this._save();
    } catch (error) {
      this.db.users = this.db.users.filter((user) => user !== userData);
      throw error;
    }
    return userData;
  }

  linkGoogleAccount(userId, googleSub) {
    const user = this.findUserById(userId);
    const existing = this.findUserByGoogleSub(googleSub);
    if (!user || (user.google_sub && user.google_sub !== googleSub) ||
        (existing && existing.user_id !== userId)) {
      return null;
    }
    const previousSub = user.google_sub;
    user.google_sub = googleSub;
    try {
      this._save();
    } catch (error) {
      if (previousSub === undefined) delete user.google_sub;
      else user.google_sub = previousSub;
      throw error;
    }
    return user;
  }

  // --- Resume Versions ---
  createResumeVersion(resumeData) {
    this.db.resume_versions.push(resumeData);
    this._save();
    return resumeData;
  }

  getResumeByUserId(userId) {
    const list = this.db.resume_versions
      .filter((r) => r.user_id === userId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return list[0] || null;
  }

  deleteResume(userId, resumeId) {
    this.db.resume_versions = this.db.resume_versions.filter(
      (r) => !(r.user_id === userId && r.resume_id === resumeId)
    );
    this.db.resume_claims = this.db.resume_claims.filter(
      (c) => !(c.user_id === userId && c.resume_id === resumeId)
    );
    this._save();
    return true;
  }

  // --- Resume Claims ---
  saveClaims(claims, userId, resumeId) {
    // Remove old claims for this resume
    this.db.resume_claims = this.db.resume_claims.filter(
      (c) => !(c.user_id === userId && c.resume_id === resumeId)
    );
    const enriched = claims.map((c) => ({
      ...c,
      candidate_confirmed: false,
      user_id: userId,
      resume_id: resumeId,
      created_at: new Date().toISOString()
    }));
    this.db.resume_claims.push(...enriched);
    this._save();
    return enriched;
  }

  getClaimsByUserId(userId) {
    return this.db.resume_claims.filter((c) => c.user_id === userId);
  }

  updateClaim(userId, claimId, updates, resumeId) {
    const claim = this.db.resume_claims.find(
      (c) =>
        c.user_id === userId &&
        c.claim_id === claimId &&
        (resumeId === undefined || c.resume_id === resumeId)
    );
    if (!claim) return null;
    Object.assign(claim, updates);
    this._save();
    return claim;
  }

  // --- Target Roles & Requirements ---
  saveTargetRole(roleData, requirements) {
    // Replace current target role for user
    const previousRoleIds = this.db.target_roles
      .filter((role) => role.user_id === roleData.user_id)
      .map((role) => role.role_id);
    this.db.target_roles = this.db.target_roles.filter((r) => r.user_id !== roleData.user_id);
    this.db.target_roles.push(roleData);

    this.db.role_requirements = this.db.role_requirements.filter(
      (req) => !previousRoleIds.includes(req.role_id) && req.role_id !== roleData.role_id
    );
    this.db.role_requirements.push(...requirements);
    this._save();
    return { roleData, requirements };
  }

  getTargetRoleByUserId(userId) {
    const role = this.db.target_roles.find((r) => r.user_id === userId);
    if (!role) return null;
    const requirements = this.db.role_requirements.filter((req) => req.role_id === role.role_id);
    return { role, requirements };
  }

  // --- Interview Sessions ---
  createInterviewSession(sessionData) {
    this.db.interview_sessions.push(sessionData);
    this._save();
    return sessionData;
  }

  createInterviewStart(sessionData, questionData) {
    if (
      this.db.interview_sessions.some((item) => item.session_id === sessionData.session_id) ||
      this.db.interview_questions.some((item) => item.question_id === questionData.question_id)
    ) {
      return null;
    }
    this.db.interview_sessions.push(sessionData);
    this.db.interview_questions.push(questionData);
    try {
      this._save();
    } catch (error) {
      this.db.interview_sessions = this.db.interview_sessions.filter(
        (item) => item.session_id !== sessionData.session_id
      );
      this.db.interview_questions = this.db.interview_questions.filter(
        (item) => item.question_id !== questionData.question_id
      );
      throw error;
    }
    return sessionData;
  }

  getInterviewSession(userId, sessionId) {
    return this.db.interview_sessions.find(
      (s) => s.user_id === userId && s.session_id === sessionId
    );
  }

  getInterviewSessionsByUserId(userId) {
    return this.db.interview_sessions
      .filter((session) => session.user_id === userId)
      .sort((left, right) => new Date(right.started_at) - new Date(left.started_at));
  }

  saveInterviewQuestion(sessionId, questionData) {
    if (
      !this.db.interview_sessions.some(
        (session) => session.session_id === sessionId && session.status === "active"
      ) ||
      this.db.interview_questions.some((question) => question.question_id === questionData.question_id)
    ) {
      return null;
    }
    this.db.interview_questions.push(questionData);
    try {
      this._save();
    } catch (error) {
      this.db.interview_questions = this.db.interview_questions.filter(
        (question) => question.question_id !== questionData.question_id
      );
      throw error;
    }
    return questionData;
  }

  saveInterviewResponse(answerData, evidenceData) {
    const questionExists = this.db.interview_questions.some(
      (question) =>
        question.session_id === answerData.session_id &&
        question.question_id === answerData.question_id
    );
    const alreadyAnswered = this.db.answers.some(
      (answer) =>
        answer.session_id === answerData.session_id &&
        answer.question_id === answerData.question_id
    );
    if (!questionExists || alreadyAnswered) return null;

    this.db.answers.push(answerData);
    this.db.evidence_records.push(evidenceData);
    try {
      this._save();
    } catch (error) {
      this.db.answers = this.db.answers.filter(
        (answer) => answer.answer_id !== answerData.answer_id
      );
      this.db.evidence_records = this.db.evidence_records.filter(
        (evidence) => evidence.evidence_id !== evidenceData.evidence_id
      );
      throw error;
    }
    return { answer: answerData, evidence: evidenceData };
  }

  saveQuestion(questionData) {
    this.db.interview_questions.push(questionData);
    this._save();
    return questionData;
  }

  saveAnswer(answerData) {
    this.db.answers.push(answerData);
    this._save();
    return answerData;
  }

  saveEvidence(evidenceData) {
    this.db.evidence_records.push(evidenceData);
    this._save();
    return evidenceData;
  }

  savePracticalTask(taskData) {
    this.db.practical_tasks.push(taskData);
    this._save();
    return taskData;
  }

  getPracticalTasksByUserId(userId) {
    return this.db.practical_tasks.filter((task) => task.user_id === userId);
  }

  completeSession(userId, sessionId) {
    const session = this.getInterviewSession(userId, sessionId);
    if (session) {
      const previousStatus = session.status;
      const previousEndedAt = session.ended_at;
      session.status = "completed";
      session.ended_at = new Date().toISOString();
      try {
        this._save();
      } catch (error) {
        session.status = previousStatus;
        if (previousEndedAt === undefined) delete session.ended_at;
        else session.ended_at = previousEndedAt;
        throw error;
      }
    }
    return session;
  }

  getSessionTranscript(sessionId) {
    const questions = this.db.interview_questions
      .filter((question) => question.session_id === sessionId)
      .sort((left, right) => left.sequence_no - right.sequence_no);
    const answers = this.db.answers.filter((answer) => answer.session_id === sessionId);
    const evidenceByAnswer = new Map(
      this.db.evidence_records.map((evidence) => [evidence.answer_id, evidence])
    );

    return questions.map((q) => {
      const a = answers.find((ans) => ans.question_id === q.question_id);
      const ev = a ? evidenceByAnswer.get(a.answer_id) || null : null;
      return {
        question: q,
        answer: a || null,
        evidence: ev || null
      };
    });
  }

  // --- Candidate Profile & Readiness Records ---
  saveCandidateProfile(userId, profile) {
    const previous = this.db.candidate_profiles.find((item) => item.user_id === userId);
    const record = {
      user_id: userId,
      profile: { ...profile },
      updated_at: new Date().toISOString(),
      created_at: previous?.created_at || new Date().toISOString()
    };
    this.db.candidate_profiles = this.db.candidate_profiles.filter((item) => item.user_id !== userId);
    this.db.candidate_profiles.push(record);
    this._save();
    return record;
  }

  getCandidateProfile(userId) {
    return this.db.candidate_profiles.find((item) => item.user_id === userId) || null;
  }

  saveReadinessRecord(userId, prediction) {
    const record = {
      ...prediction,
      user_id: userId,
      created_at: prediction.created_at || new Date().toISOString()
    };
    this.db.readiness_records = this.db.readiness_records.filter((item) => item.user_id !== userId);
    this.db.readiness_records.push(record);
    this._save();
    return record;
  }

  getReadinessRecord(userId) {
    return this.db.readiness_records.find((item) => item.user_id === userId) || null;
  }

  deleteCandidateData(userId) {
    this.db.candidate_profiles = this.db.candidate_profiles.filter((item) => item.user_id !== userId);
    this.db.readiness_records = this.db.readiness_records.filter((item) => item.user_id !== userId);
    this._save();
  }

  // --- Recommendations / Improvement Planner ---
  saveRecommendations(recs, userId, sessionId) {
    // Keep user's recommendations
    this.db.recommendations = this.db.recommendations.filter((r) => r.user_id !== userId);
    const enriched = recs.map((r) => ({
      ...r,
      user_id: userId,
      session_id: sessionId,
      created_at: new Date().toISOString()
    }));
    this.db.recommendations.push(...enriched);
    this._save();
    return enriched;
  }

  getRecommendationsByUserId(userId) {
    return this.db.recommendations.filter((r) => r.user_id === userId);
  }

  toggleRecommendationStatus(userId, recommendationId) {
    const rec = this.db.recommendations.find(
      (r) => r.user_id === userId && r.recommendation_id === recommendationId
    );
    if (!rec) return null;
    rec.completion_status = rec.completion_status === "Completed" ? "Pending" : "Completed";
    this._save();
    return rec;
  }
}

export const store = new RelationalStore();
