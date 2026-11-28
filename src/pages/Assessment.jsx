import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FileSpreadsheet,
  AlertCircle,
  RefreshCw,
  ArrowRight
} from "lucide-react";
import { useStudent } from "../context/StudentContext";

const TARGET_ROLES = [
  "AI/ML Engineer",
  "Data Engineer / Analyst",
  "Full Stack Web Developer",
  "Software Development Engineer (SDE)",
  "Technical Support / QA Engineer"
];
const DEGREES = ["B.Tech"];
const UNIVERSITY_YEARS = ["First Year", "Second Year", "Third Year", "Fourth Year"];
const SPECIALIZATIONS = ["CSE", "CSE (AI/ML)", "Data Science", "ECE", "Information Technology"];
const UNSUPPORTED_CATEGORY = "__unsupported__";

const MODEL_NUMERIC_FIELDS = [
  { name: "age", label: "Age", min: 1, integer: true, help: "Your age in completed years." },
  { name: "cgpa", label: "CGPA", min: 0, max: 10, step: "0.01", help: "Your cumulative grade point average on a 0–10 scale." },
  { name: "attendance_percentage", label: "Attendance percentage", min: 0, max: 100, step: "0.01", help: "Your attendance as a percentage from 0 to 100." },
  { name: "study_hours_per_week", label: "Study hours per week", min: 0, max: 168, step: "0.25", help: "Hours you study in a typical week (0–168)." },
  { name: "dsa_score", label: "DSA score", min: 0, max: 100, step: "0.01", help: "Your data structures and algorithms assessment score out of 100." },
  { name: "java_score", label: "Java score", min: 0, max: 100, step: "0.01", help: "Your Java assessment score out of 100." },
  { name: "python_score", label: "Python score", min: 0, max: 100, step: "0.01", help: "Your Python assessment score out of 100." },
  { name: "oops_score", label: "OOP score", min: 0, max: 100, step: "0.01", help: "Your object-oriented programming assessment score out of 100." },
  { name: "dbms_score", label: "DBMS score", min: 0, max: 100, step: "0.01", help: "Your database management systems assessment score out of 100." },
  { name: "operating_systems_score", label: "Operating systems score", min: 0, max: 100, step: "0.01", help: "Your operating systems assessment score out of 100." },
  { name: "computer_networks_score", label: "Computer networks score", min: 0, max: 100, step: "0.01", help: "Your computer networks assessment score out of 100." },
  { name: "aptitude_score", label: "Aptitude score", min: 0, max: 100, step: "0.01", help: "Your aptitude assessment score out of 100." },
  { name: "logical_reasoning_score", label: "Logical reasoning score", min: 0, max: 100, step: "0.01", help: "Your logical reasoning assessment score out of 100." },
  { name: "mathematics_score", label: "Mathematics score", min: 0, max: 100, step: "0.01", help: "Your mathematics assessment score out of 100." },
  { name: "statistics_score", label: "Statistics score", min: 0, max: 100, step: "0.01", help: "Your statistics assessment score out of 100." },
  { name: "machine_learning_score", label: "Machine learning score", min: 0, max: 100, step: "0.01", help: "Your machine learning assessment score out of 100." },
  { name: "deep_learning_score", label: "Deep learning score", min: 0, max: 100, step: "0.01", help: "Your deep learning assessment score out of 100." },
  { name: "web_development_score", label: "Web development score", min: 0, max: 100, step: "0.01", help: "Your web development assessment score out of 100." },
  { name: "sql_score", label: "SQL score", min: 0, max: 100, step: "0.01", help: "Your SQL assessment score out of 100." },
  { name: "computer_vision_score", label: "Computer vision score", min: 0, max: 100, step: "0.01", help: "Your computer vision assessment score out of 100." },
  { name: "programming_experience_months", label: "Programming experience (months)", min: 0, integer: true, help: "Your total programming experience in months." },
  { name: "coding_questions_attempted", label: "Questions attempted", min: 0, integer: true, help: "The total number of coding questions you have attempted." },
  { name: "coding_questions_solved", label: "Questions solved", min: 0, integer: true, help: "The total number of coding questions you have solved." },
  { name: "easy_questions_solved", label: "Easy questions solved", min: 0, integer: true, help: "The number of easy coding questions you have solved." },
  { name: "medium_questions_solved", label: "Medium questions solved", min: 0, integer: true, help: "The number of medium coding questions you have solved." },
  { name: "hard_questions_solved", label: "Hard questions solved", min: 0, integer: true, help: "The number of hard coding questions you have solved." },
  { name: "communication_score", label: "Communication score", min: 0, max: 100, step: "0.01", help: "Your communication assessment score out of 100." },
  { name: "mock_interview_score", label: "Mock interview score", min: 0, max: 100, step: "0.01", help: "Your mock interview assessment score out of 100." },
  { name: "resume_score", label: "Resume score", min: 0, max: 100, step: "0.01", help: "An existing resume assessment score out of 100; PrePilot does not calculate this score." },
  { name: "projects_count", label: "Projects completed", min: 0, integer: true, help: "The number of projects you have completed." },
  { name: "certifications_count", label: "Certifications", min: 0, integer: true, help: "The number of certifications you have earned." },
  { name: "prepilot_tests_taken", label: "PrePilot tests taken", min: 0, integer: true, help: "Self-reported count; PrePilot does not currently track this metric." },
  { name: "prepilot_usage_hours", label: "PrePilot usage hours", min: 0, step: "0.01", help: "Self-reported total hours; PrePilot does not currently track this metric." }
];

const CATEGORICAL_FIELDS = [
  { name: "target_role_match", label: "Target job role", options: TARGET_ROLES, help: "Choose the supported role you are preparing for." },
  { name: "degree", label: "Degree", options: DEGREES, help: "Choose the degree category supported by this model." },
  { name: "university_year", label: "University year", options: UNIVERSITY_YEARS, help: "Choose your current year of study." },
  { name: "specialization", label: "Specialization", options: SPECIALIZATIONS, help: "Choose the closest supported specialization." }
];

function ModelNumberField({ field, formData, errors, onChange }) {
  const errorId = `${field.name}-error`;
  return (
    <div>
      <label htmlFor={field.name} className="block text-xs font-semibold text-slate-700 mb-1">
        {field.label} <span className="text-rose-500">* Required</span>
      </label>
      <input
        id={field.name}
        type="number"
        name={field.name}
        min={field.min}
        max={field.max}
        step={field.integer ? "1" : field.step || "any"}
        value={formData[field.name] ?? ""}
        onChange={onChange}
        aria-required="true"
        aria-invalid={Boolean(errors[field.name])}
        aria-describedby={errors[field.name] ? `${field.name}-help ${errorId}` : `${field.name}-help`}
        className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
          errors[field.name] ? "border-rose-400 bg-rose-50/50" : "border-slate-300"
        }`}
      />
      <p id={`${field.name}-help`} className="mt-1 text-[11px] leading-4 text-slate-500">{field.help}</p>
      {errors[field.name] && <p id={errorId} className="mt-1 text-xs text-rose-700">{errors[field.name]}</p>}
    </div>
  );
}

export default function Assessment() {
  const { profile, isLoading } = useStudent();

  if (isLoading) {
    return <div className="p-6 text-sm text-slate-600">Loading your saved assessment profile...</div>;
  }

  return <AssessmentForm initialProfile={profile} />;
}

function AssessmentForm({ initialProfile }) {
  const { saveProfile, predictReadiness, isPredicting } = useStudent();
  const profile = initialProfile;
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: profile?.name || "",
    target_role_match: profile?.target_role_match || "",
    degree: profile?.degree || "",
    university_year: profile?.university_year || "",
    specialization: profile?.specialization || "",
    ...profile
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setSubmitError("");
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const validate = () => {
    const newErrors = {};

    CATEGORICAL_FIELDS.forEach(({ name, label, options }) => {
      if (formData[name] === UNSUPPORTED_CATEGORY) {
        newErrors[name] = `${label} is not supported by the saved model; no prediction can be produced for it.`;
      } else if (!options.includes(formData[name])) {
        newErrors[name] = `${label} must be selected from the supported options.`;
      }
    });

    MODEL_NUMERIC_FIELDS.forEach((field) => {
      const rawValue = formData[field.name];
      if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
        newErrors[field.name] = `${field.label} is required.`;
        return;
      }

      const value = Number(rawValue);
      if (!Number.isFinite(value)) {
        newErrors[field.name] = `${field.label} must be a finite number.`;
      } else if (field.integer && !Number.isInteger(value)) {
        newErrors[field.name] = `${field.label} must be a whole number.`;
      } else if (value < field.min || (field.max !== undefined && value > field.max)) {
        newErrors[field.name] = field.max === undefined
          ? `${field.label} must be at least ${field.min}.`
          : `${field.label} must be between ${field.min} and ${field.max}.`;
      }
    });

    const attempted = Number(formData.coding_questions_attempted);
    const solved = Number(formData.coding_questions_solved);
    if (Number.isFinite(attempted) && Number.isFinite(solved) && solved > attempted) {
      newErrors.coding_questions_solved = "Solved coding questions cannot exceed attempted questions.";
    }

    const difficultyTotal = ["easy_questions_solved", "medium_questions_solved", "hard_questions_solved"]
      .reduce((total, name) => total + Number(formData[name]), 0);
    if (Number.isFinite(difficultyTotal) && Number.isFinite(solved) && difficultyTotal > solved) {
      newErrors.hard_questions_solved = "Difficulty-tier totals cannot exceed total questions solved.";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const candidateProfile = {
      ...formData,
      ...Object.fromEntries(
        MODEL_NUMERIC_FIELDS.map(({ name }) => [name, Number(formData[name])])
      )
    };

    let profileSaved = false;
    try {
      await saveProfile(candidateProfile);
      profileSaved = true;
      await predictReadiness(candidateProfile);
      navigate("/readiness");
    } catch (requestError) {
      const detail = requestError.message || "The prediction service could not complete the request.";
      setSubmitError(profileSaved ? `Your profile was saved, but no readiness prediction was created: ${detail}` : detail);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header card */}
      <div className="p-6 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-indigo-600 text-xs font-bold uppercase tracking-wider mb-1">
              <FileSpreadsheet className="w-4 h-4" />
              <span>Candidate Evaluation Intake</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Student Profile Assessment
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Enter all 37 required model features. PrePilot will not estimate or fill in missing values.
            </p>
          </div>

        </div>
      </div>

      {/* Form Error Banner */}
      {(Object.keys(errors).length > 0 || submitError) && (
        <div role="alert" className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            {submitError ? (
              <p>{submitError}</p>
            ) : (
              <>
                <strong className="font-bold">Please correct the highlighted fields:</strong>
                <ul className="list-disc list-inside mt-1 space-y-0.5">
                  {Object.values(errors).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Form */}
      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        {/* Section 1: Academic & Target Goal */}
        <div className="p-6 bg-white rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 pb-2 border-b border-slate-100">
            1. Student Identification & Career Goal
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name <span className="text-slate-500">(optional; not a model feature)</span>
              </label>
              <input
                type="text"
                name="name"
                value={formData.name || ""}
                onChange={handleChange}
                placeholder="e.g. Rahul Sharma"
                className={`w-full px-3.5 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  errors.name ? "border-rose-400 bg-rose-50/50" : "border-slate-300"
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Job Role <span className="text-rose-500">* Required</span>
              </label>
              <select
                name="target_role_match"
                value={formData.target_role_match || ""}
                onChange={handleChange}
                aria-required="true"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
              >
                <option value="" disabled>Select a target role</option>
                {TARGET_ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
                <option value={UNSUPPORTED_CATEGORY}>My target role is not listed</option>
              </select>
              <p className="mt-1 text-[11px] leading-4 text-slate-500">Choose the supported role you are preparing for.</p>
              {errors.target_role_match && <p className="mt-1 text-xs text-rose-700">{errors.target_role_match}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Degree <span className="text-rose-500">* Required</span>
              </label>
              <select
                name="degree"
                value={formData.degree || ""}
                onChange={handleChange}
                aria-required="true"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
              >
                <option value="" disabled>Select a degree</option>
                {DEGREES.map((degree) => <option key={degree} value={degree}>{degree}</option>)}
                <option value={UNSUPPORTED_CATEGORY}>My degree is not supported</option>
              </select>
              <p className="mt-1 text-[11px] leading-4 text-slate-500">Choose the degree category supported by this model.</p>
              {errors.degree && <p className="mt-1 text-xs text-rose-700">{errors.degree}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                University Year <span className="text-rose-500">* Required</span>
              </label>
              <select
                name="university_year"
                value={formData.university_year || ""}
                onChange={handleChange}
                aria-required="true"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
              >
                <option value="" disabled>Select your year</option>
                {UNIVERSITY_YEARS.map((year) => <option key={year} value={year}>{year}</option>)}
                <option value={UNSUPPORTED_CATEGORY}>My year is not listed</option>
              </select>
              <p className="mt-1 text-[11px] leading-4 text-slate-500">Choose your current year of study.</p>
              {errors.university_year && <p className="mt-1 text-xs text-rose-700">{errors.university_year}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Specialization <span className="text-rose-500">* Required</span>
              </label>
              <select
                name="specialization"
                value={formData.specialization || ""}
                onChange={handleChange}
                aria-required="true"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
              >
                <option value="" disabled>Select a specialization</option>
                {SPECIALIZATIONS.map((specialization) => (
                  <option key={specialization} value={specialization}>{specialization}</option>
                ))}
                <option value={UNSUPPORTED_CATEGORY}>My specialization is not listed</option>
              </select>
              <p className="mt-1 text-[11px] leading-4 text-slate-500">Choose the closest supported specialization.</p>
              {errors.specialization && <p className="mt-1 text-xs text-rose-700">{errors.specialization}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                CGPA (0.0 - 10.0) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="10"
                name="cgpa"
                value={formData.cgpa ?? ""}
                onChange={handleChange}
                placeholder="e.g. 8.2"
                className={`w-full px-3.5 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  errors.cgpa ? "border-rose-400 bg-rose-50/50" : "border-slate-300"
                }`}
              />
              <p className="mt-1 text-[11px] leading-4 text-slate-500">Your cumulative grade point average on a 0–10 scale.</p>
              {errors.cgpa && <p className="mt-1 text-xs text-rose-700">{errors.cgpa}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            {MODEL_NUMERIC_FIELDS.slice(0, 1).map((field) => (
              <ModelNumberField key={field.name} field={field} formData={formData} errors={errors} onChange={handleChange} />
            ))}
            {MODEL_NUMERIC_FIELDS.slice(2, 4).map((field) => (
              <ModelNumberField key={field.name} field={field} formData={formData} errors={errors} onChange={handleChange} />
            ))}
          </div>
        </div>

        {/* Section 2: Technical Scores */}
        <div className="p-6 bg-white rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 pb-2 border-b border-slate-100">
            2. Academic and Technical Scores
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            {MODEL_NUMERIC_FIELDS.slice(4, 20).map((field) => (
              <ModelNumberField key={field.name} field={field} formData={formData} errors={errors} onChange={handleChange} />
            ))}
          </div>
        </div>

        {/* Section 3: Experience, Practice, and Portfolio */}
        <div className="p-6 bg-white rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 pb-2 border-b border-slate-100">
            3. Experience, Practice, and Portfolio
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {MODEL_NUMERIC_FIELDS.slice(20).map((field) => (
              <ModelNumberField key={field.name} field={field} formData={formData} errors={errors} onChange={handleChange} />
            ))}
          </div>

          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
            Resume score, PrePilot tests taken, and PrePilot usage hours are not calculated or tracked by this app.
            Enter only values you already know; leave unknown values empty. A readiness prediction will remain unavailable
            until every required model input is supplied.
          </p>
        </div>

        {/* Submit Button & Status */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
          <p className="text-xs text-slate-500">
            All 37 model inputs are required. No values are estimated, imputed, or filled automatically.
          </p>

          <button
            type="submit"
            disabled={isPredicting}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 text-sm font-bold text-white rounded-xl shadow-md transition ${
              isPredicting
                ? "bg-indigo-400 cursor-not-allowed"
                : "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-500/25"
            }`}
          >
            {isPredicting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Evaluating with ML Model...</span>
              </>
            ) : (
              <>
                <span>Predict Career Readiness</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
