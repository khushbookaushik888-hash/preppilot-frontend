import { randomUUID } from "node:crypto";
import { store } from "../db/store.js";

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://127.0.0.1:5000";

const REQUIRED_NUMERIC_FIELDS = [
  "age", "cgpa", "attendance_percentage", "study_hours_per_week",
  "dsa_score", "java_score", "python_score", "oops_score", "dbms_score",
  "operating_systems_score", "computer_networks_score", "aptitude_score",
  "logical_reasoning_score", "mathematics_score", "statistics_score",
  "machine_learning_score", "deep_learning_score", "web_development_score",
  "sql_score", "computer_vision_score", "programming_experience_months",
  "coding_questions_attempted", "coding_questions_solved", "easy_questions_solved",
  "medium_questions_solved", "hard_questions_solved", "communication_score",
  "mock_interview_score", "resume_score", "projects_count", "certifications_count",
  "prepilot_tests_taken", "prepilot_usage_hours"
];
const CATEGORICAL_OPTIONS = {
  degree: ["B.Tech"],
  university_year: ["First Year", "Second Year", "Third Year", "Fourth Year"],
  specialization: ["CSE", "CSE (AI/ML)", "Data Science", "ECE", "Information Technology"],
  target_role_match: [
    "AI/ML Engineer",
    "Data Engineer / Analyst",
    "Full Stack Web Developer",
    "Software Development Engineer (SDE)",
    "Technical Support / QA Engineer"
  ]
};
const INTEGER_FIELDS = new Set([
  "age",
  "programming_experience_months",
  "coding_questions_attempted",
  "coding_questions_solved",
  "easy_questions_solved",
  "medium_questions_solved",
  "hard_questions_solved",
  "projects_count",
  "certifications_count",
  "prepilot_tests_taken"
]);

function validateProfile(profile, { requireModelFeatures = false } = {}) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) return "Invalid profile.";
  if (profile.name !== undefined && typeof profile.name !== "string") return "Candidate name must be text.";

  for (const field of REQUIRED_NUMERIC_FIELDS) {
    const value = profile[field];
    const missing = value === null || value === undefined || value === "";
    if (missing && !requireModelFeatures) continue;
    if (missing) {
      return `Missing or invalid required assessment field: ${field}.`;
    }
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return `Assessment field '${field}' must be a finite number.`;
    }
    if (INTEGER_FIELDS.has(field) && !Number.isInteger(value)) {
      return `Assessment field '${field}' must be a whole number.`;
    }
    if (field === "age" && value < 1) return "Age must be greater than zero.";
    if (field === "cgpa" && (value < 0 || value > 10)) return "CGPA must be between 0 and 10.";
    if ((field.includes("score") || field.includes("percentage")) && (value < 0 || value > 100)) {
      return `${field} must be between 0 and 100.`;
    }
    if (field === "study_hours_per_week" && (value < 0 || value > 168)) {
      return "Study hours per week must be between 0 and 168.";
    }
    if (INTEGER_FIELDS.has(field) && field !== "age" && value < 0) {
      return `${field} cannot be negative.`;
    }
    if (field === "prepilot_usage_hours" && value < 0) {
      return "PrePilot usage hours cannot be negative.";
    }
  }

  for (const [field, allowedValues] of Object.entries(CATEGORICAL_OPTIONS)) {
    const value = profile[field];
    const missing = value === null || value === undefined || value === "";
    if (missing && !requireModelFeatures) continue;
    if (typeof value !== "string" || !allowedValues.includes(value.trim())) {
      return `Missing or invalid required field: ${field}.`;
    }
  }

  const hasAttemptCounts = typeof profile.coding_questions_solved === "number" &&
    typeof profile.coding_questions_attempted === "number";
  if (hasAttemptCounts && profile.coding_questions_solved > profile.coding_questions_attempted) {
    return "Solved coding questions cannot exceed attempted coding questions.";
  }

  const difficultyFields = ["easy_questions_solved", "medium_questions_solved", "hard_questions_solved"];
  if (
    difficultyFields.every((field) => typeof profile[field] === "number") &&
    typeof profile.coding_questions_solved === "number" &&
    difficultyFields.reduce((total, field) => total + profile[field], 0) > profile.coding_questions_solved
  ) {
    return "Difficulty-tier solved totals cannot exceed total questions solved.";
  }

  return null;
}

function validatePrediction(data, profile) {
  if (!data || data.status !== "success") return null;
  if (data.mode !== "live_ml") return null;
  if (typeof data.predicted_class !== "string" || !["Poor", "Average", "Good", "Excellent"].includes(data.predicted_class)) return null;
  if (typeof data.confidence !== "number" || !Number.isFinite(data.confidence) || data.confidence < 0 || data.confidence > 1) return null;
  if (!data.probabilities || typeof data.probabilities !== "object" || Array.isArray(data.probabilities)) return null;
  const probabilities = data.probabilities;
  const classes = ["Poor", "Average", "Good", "Excellent"];
  if (Object.keys(probabilities).length !== classes.length || !classes.every((key) =>
    typeof probabilities[key] === "number" && Number.isFinite(probabilities[key]) && probabilities[key] >= 0 && probabilities[key] <= 1
  )) return null;
  const sum = classes.reduce((total, key) => total + probabilities[key], 0);
  if (Math.abs(sum - 1) > 0.02) return null;
  const maxProbability = Math.max(...classes.map((key) => probabilities[key]));
  if (Math.abs(data.confidence - maxProbability) > 0.02) return null;
  if (probabilities[data.predicted_class] !== maxProbability) return null;
  if (data.target_role !== profile.target_role_match.trim()) return null;
  if (!data.model_info || data.model_info.algorithm !== "Random Forest") return null;
  if (typeof data.inference_time_ms !== "number" || !Number.isFinite(data.inference_time_ms) || data.inference_time_ms < 0) return null;
  return data;
}

export function getCandidateData(req, res) {
  const userId = req.user.user_id;
  const profileRecord = store.getCandidateProfile(userId);
  const readinessRecord = store.getReadinessRecord(userId);
  return res.json({
    success: true,
    profile: profileRecord?.profile || null,
    profile_updated_at: profileRecord?.updated_at || null,
    readiness: readinessRecord || null
  });
}

export function saveCandidateProfile(req, res) {
  const profileError = validateProfile(req.body?.profile);
  if (profileError) return res.status(400).json({ success: false, error: profileError });

  const record = store.saveCandidateProfile(req.user.user_id, req.body.profile);
  return res.json({ success: true, profile: record.profile, updated_at: record.updated_at });
}

export async function predictCandidateReadiness(req, res) {
  const profileError = validateProfile(req.body?.profile, { requireModelFeatures: true });
  if (profileError) return res.status(400).json({ success: false, error: profileError, status: "invalid_input" });

  const profile = req.body.profile;
  let mlResponse;
  try {
    mlResponse = await fetch(`${ML_SERVICE_URL}/api/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    return res.status(503).json({
      success: false,
      status: "prediction_unavailable",
      error: "Your readiness prediction is currently unavailable. Please try again when the prediction service is available."
    });
  }

  let mlData;
  try {
    mlData = await mlResponse.json();
  } catch {
    return res.status(502).json({
      success: false,
      status: "prediction_unavailable",
      error: "The prediction service returned an invalid response."
    });
  }

  if (mlData?.status === "error" && mlData.error_code === "invalid_input") {
    const detail = typeof mlData.error_message === "string" && mlData.error_message.trim()
      ? mlData.error_message.trim().slice(0, 2000)
      : "The prediction service rejected incomplete assessment input.";
    return res.status(422).json({
      success: false,
      status: "invalid_input",
      error: detail
    });
  }

  if (mlData?.status === "error") {
    return res.status(502).json({
      success: false,
      status: "prediction_unavailable",
      error: "The prediction service could not complete model inference."
    });
  }

  if (!mlResponse.ok) {
    return res.status(503).json({
      success: false,
      status: "prediction_unavailable",
      error: "Your readiness prediction is currently unavailable. Please try again when the prediction service is available."
    });
  }

  const prediction = validatePrediction(mlData, profile);
  if (!prediction) {
    return res.status(502).json({
      success: false,
      status: "prediction_unavailable",
      error: "The prediction service returned an invalid or incomplete prediction."
    });
  }

  const profileRecord = store.saveCandidateProfile(req.user.user_id, profile);
  const record = store.saveReadinessRecord(req.user.user_id, {
    prediction_id: `prd_${randomUUID()}`,
    status: "success",
    predicted_class: prediction.predicted_class,
    confidence: prediction.confidence,
    probabilities: prediction.probabilities,
    target_role: prediction.target_role,
    inference_time_ms: prediction.inference_time_ms,
    mode: "live_ml",
    model_info: prediction.model_info || null,
    warnings: Array.isArray(prediction.warnings) ? prediction.warnings : [],
    created_at: new Date().toISOString()
  });

  return res.json({
    success: true,
    profile: profileRecord.profile,
    profile_updated_at: profileRecord.updated_at,
    readiness: record
  });
}

export function clearCandidateData(req, res) {
  store.deleteCandidateData(req.user.user_id);
  return res.json({ success: true });
}
