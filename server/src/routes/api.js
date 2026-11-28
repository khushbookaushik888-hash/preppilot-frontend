/**
 * PrePilot 2.0 API Router
 */
import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../middleware/auth.js";
import {
  register,
  login,
  me,
  googleConfig,
  googleState,
  googleLogin,
  linkGoogleAccount
} from "../controllers/authController.js";
import {
  uploadResume,
  getClaims,
  updateClaim,
  getActiveResume,
  deleteResume
} from "../controllers/resumeController.js";
import { setTargetRole, getTargetRole } from "../controllers/roleController.js";
import {
  startInterview,
  getInterviewSessions,
  getInterviewProgress,
  getInterviewSession,
  submitAnswer,
  getNextInterviewQuestion,
  getPracticalScenario,
  submitPracticalScenario,
  getEvidenceReport
} from "../controllers/interviewController.js";
import { getPlan, togglePlanStatus } from "../controllers/planController.js";
import {
  getCandidateData,
  saveCandidateProfile,
  predictCandidateReadiness,
  clearCandidateData
} from "../controllers/candidateController.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

const router = Router();

// --- Public Health Endpoint ---
router.get("/health", (req, res) => {
  res.json({
    status: "online",
    service: "PrePilot 2.0 Application Backend (Node.js/Express)",
    version: "2.0.0",
    srs_standard: "PrePilot SRS v2.0"
  });
});

// --- Auth Routes ---
router.post("/auth/register", register);
router.post("/auth/login", login);
router.get("/auth/google/config", googleConfig);
router.post("/auth/google/state", googleState);
router.post("/auth/google", googleLogin);
router.post("/auth/google/link", requireAuth, linkGoogleAccount);
router.get("/auth/me", requireAuth, me);

// --- Resume & Claims Routes ---
router.post("/resumes/upload", requireAuth, upload.single("file"), uploadResume);
router.get("/resumes/active", requireAuth, getActiveResume);
router.delete("/resumes/:id", requireAuth, deleteResume);
router.get("/claims", requireAuth, getClaims);
router.put("/resumes/:resumeId/claims/:id", requireAuth, updateClaim);
router.put("/claims/:id", requireAuth, updateClaim);

// --- Target Role Routes ---
router.post("/roles/target", requireAuth, setTargetRole);
router.get("/roles/target", requireAuth, getTargetRole);

// --- Adaptive Interview & Evidence Routes ---
router.post("/interview/start", requireAuth, startInterview);
router.get("/interview/sessions", requireAuth, getInterviewSessions);
router.get("/interview/progress", requireAuth, getInterviewProgress);
router.get("/interview/sessions/:sessionId", requireAuth, getInterviewSession);
router.post("/interview/answer", requireAuth, submitAnswer);
router.post("/interview/next", requireAuth, getNextInterviewQuestion);
router.get("/interview/scenario", requireAuth, getPracticalScenario);
router.post("/interview/scenario", requireAuth, submitPracticalScenario);
router.get("/interview/report", requireAuth, getEvidenceReport);

// --- Improvement Plan Routes ---
router.get("/plan", requireAuth, getPlan);
router.put("/plan/:id/toggle", requireAuth, togglePlanStatus);

// --- Candidate Profile & Readiness ---
router.get("/candidate", requireAuth, getCandidateData);
router.put("/candidate/profile", requireAuth, saveCandidateProfile);
router.post("/candidate/predict", requireAuth, predictCandidateReadiness);
router.delete("/candidate", requireAuth, clearCandidateData);

export default router;
