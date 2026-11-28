import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  CircleHelp,
  FileText,
  LoaderCircle,
  Target
} from "lucide-react";
import { resumeApi, roleApi } from "../services/api";

const ROLES = [
  { key: "python_dev", title: "Python Developer", description: "Python applications and backend services" },
  { key: "aiml", title: "AI/ML Engineer", description: "Machine learning models and data pipelines" },
  { key: "data_analyst", title: "Data Analyst", description: "SQL, analysis, and evidence-based insights" },
  { key: "sde", title: "Software Developer (SDE)", description: "Software design, algorithms, and implementation" },
  { key: "frontend", title: "Frontend Developer", description: "Responsive, accessible web interfaces" },
  { key: "fullstack", title: "Full Stack Web Developer", description: "Frontend applications and backend APIs" },
  { key: "data_eng", title: "Data Engineer", description: "Data ingestion, modeling, and processing" }
];

const STATUS_DETAILS = {
  Matched: {
    label: "Supported by confirmed resume evidence",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800"
  },
  "Partially Evidenced": {
    label: "Partially supported",
    className: "border-amber-200 bg-amber-50 text-amber-900"
  },
  "Not Yet Evidenced": {
    label: "Not yet demonstrated",
    className: "border-slate-200 bg-slate-50 text-slate-700"
  },
  "Needs Clarification": {
    label: "Needs clarification",
    className: "border-violet-200 bg-violet-50 text-violet-800"
  }
};

const SUMMARY_ITEMS = [
  { key: "matched", label: "Supported" },
  { key: "partially_evidenced", label: "Partial" },
  { key: "needs_clarification", label: "Clarification" },
  { key: "not_yet_evidenced", label: "Not yet evidenced" }
];

const REQUIREMENT_GROUPS = [
  { status: "Matched", title: "Supported by confirmed evidence" },
  { status: "Partially Evidenced", title: "Partially supported" },
  { status: "Needs Clarification", title: "Needs clarification" },
  { status: "Not Yet Evidenced", title: "Not yet demonstrated" }
];

function isValidSavedMapping(mapping) {
  return Boolean(
    mapping &&
    mapping.role_info &&
    Array.isArray(mapping.mapped_requirements) &&
    mapping.summary
  );
}

function validateJobDescription(text) {
  const trimmed = text.trim();
  if (trimmed && trimmed.length < 30) return "Enter at least 30 characters for a useful job description, or leave it blank.";
  if (trimmed.length > 10000) return "The job description must be 10,000 characters or fewer.";
  return "";
}

function RequirementCard({ requirement, evidenceClaims }) {
  const status = STATUS_DETAILS[requirement.status] || STATUS_DETAILS["Not Yet Evidenced"];
  const supportingClaims = Array.isArray(requirement.supporting_claims)
    ? requirement.supporting_claims
      .map((claimId) => evidenceClaims.get(claimId))
      .filter(Boolean)
    : [];
  const evidenceMissing = Array.isArray(requirement.supporting_claims) &&
    requirement.supporting_claims.length > 0 &&
    supportingClaims.length === 0;

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-bold leading-6 text-slate-900">{requirement.text}</h4>
            {requirement.importance && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {requirement.importance}
              </span>
            )}
          </div>
          {requirement.skill_tag && (
            <p className="mt-1 text-xs font-medium text-indigo-700">{requirement.skill_tag}</p>
          )}
        </div>
        <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${status.className}`}>
          {requirement.status === "Needs Clarification" ? (
            <CircleHelp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : requirement.status === "Matched" ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          {status.label}
        </span>
      </div>

      <p className="mt-4 text-sm leading-6 text-slate-600">
        {evidenceMissing
          ? "The saved match referenced claims that are no longer confirmed. Run matching again to refresh this result."
          : requirement.reason}
      </p>

      {supportingClaims.length > 0 && (
        <div className="mt-4 space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Confirmed resume evidence
          </h5>
          {supportingClaims.map((claim) => (
            <blockquote
              className="rounded-lg border-l-2 border-indigo-300 bg-indigo-50/60 px-3 py-2.5 text-sm leading-6 text-slate-700"
              key={claim.claim_id}
            >
              “{claim.source_text}”
              {(claim.source_section || claim.source_reference) && (
                <cite className="mt-1 block not-italic text-xs text-slate-500">
                  {claim.source_section || claim.source_reference}
                  {claim.source_section && claim.source_reference
                    ? ` · ${claim.source_reference}`
                    : ""}
                </cite>
              )}
            </blockquote>
          ))}
        </div>
      )}

      <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-700">
        <span className="font-semibold">Suggested next step: </span>
        {requirement.next_step || "Prepare a truthful example that addresses this requirement."}
      </p>
    </article>
  );
}

export default function TargetRole() {
  const [resume, setResume] = useState(null);
  const [claims, setClaims] = useState([]);
  const [selectedRole, setSelectedRole] = useState(ROLES[0].key);
  const [customJd, setCustomJd] = useState("");
  const [mapping, setMapping] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([resumeApi.active(), roleApi.current()])
      .then(([resumeResult, roleResult]) => {
        if (!active) return;
        const activeResume = resumeResult.resume && typeof resumeResult.resume === "object"
          ? resumeResult.resume
          : null;
        const activeClaims = Array.isArray(resumeResult.claims)
          ? resumeResult.claims.filter((claim) => claim?.resume_id === activeResume?.resume_id)
          : [];
        setResume(activeResume);
        setClaims(activeClaims);
        if (roleResult.role) {
          setSelectedRole(roleResult.role.role_key);
          setCustomJd(roleResult.role.custom_jd || "");
          setMapping(isValidSavedMapping(roleResult.mapping) ? roleResult.mapping : null);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to load your resume and saved target role.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const confirmedClaims = useMemo(
    () => claims.filter((claim) => claim.candidate_confirmed === true),
    [claims]
  );
  const evidenceClaims = useMemo(
    () => new Map(confirmedClaims.map((claim) => [claim.claim_id, claim])),
    [confirmedClaims]
  );

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting || !resume) return;

    const validationError = validateJobDescription(customJd);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    setError("");
    setNotice("");
    try {
      const result = await roleApi.save({
        role_key: selectedRole,
        custom_jd: customJd.trim()
      });
      if (!result.role || !isValidSavedMapping(result.mapping)) {
        throw new Error("The matching service returned incomplete results. Please try again.");
      }
      setMapping(result.mapping);
      setNotice("Target role and evidence mapping saved to your account.");
    } catch (requestError) {
      setError(requestError.message || "Unable to match this target role.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const requirements = mapping?.mapped_requirements || [];
  const selectedRoleTitle = mapping?.role_info?.title ||
    ROLES.find((role) => role.key === selectedRole)?.title ||
    selectedRole;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900"
          to="/resume"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to resume review
        </Link>
        <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
          <BriefcaseBusiness className="h-3.5 w-3.5" aria-hidden="true" />
          Target role setup
        </span>
      </div>

      <section className="rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 p-6 text-white shadow-sm sm:p-8">
        <div className="flex items-start gap-4">
          <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:flex">
            <Target className="h-6 w-6 text-indigo-200" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
              Resume-to-role evidence map
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Choose a role to prepare for
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-indigo-100">
              Compare role requirements with claims you have explicitly confirmed. A match reflects resume wording, not a verified skill assessment.
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
          {!isLoading && !resume && (
            <Link className="ml-auto shrink-0 font-semibold underline underline-offset-2" to="/resume">
              Upload a resume
            </Link>
          )}
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800" role="status">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading your resume and saved role…
        </div>
      ) : !resume ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h3 className="font-semibold text-amber-950">Upload and review a resume first</h3>
          <p className="mt-2 text-sm leading-6 text-amber-900">
            Target role matching needs your resume as its source. Upload a resume and review its claims before continuing.
          </p>
          <Link
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            to="/resume"
          >
            Go to resume review
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      ) : (
        <>
          {confirmedClaims.length === 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <p>
                You have no confirmed claims yet. You can continue, but the matcher will treat every requirement as not yet evidenced. Confirm accurate claims on the{" "}
                <Link className="font-semibold underline" to="/resume">resume review page</Link>.
              </p>
            </div>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-5">
              <h3 className="text-lg font-bold text-slate-900">Role details</h3>
              <p className="mt-1 text-sm text-slate-600">
                Choose a role profile and optionally add the actual job description you are targeting.
              </p>
            </div>
            <form className="space-y-5" onSubmit={handleSubmit}>
              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-800" htmlFor="target-role">
                  Target job role
                </label>
                <select
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  id="target-role"
                  onChange={(event) => setSelectedRole(event.target.value)}
                  value={selectedRole}
                >
                  {ROLES.map((role) => (
                    <option key={role.key} value={role.key}>{role.title}</option>
                  ))}
                </select>
                <p className="mt-2 text-xs text-slate-500">
                  {ROLES.find((role) => role.key === selectedRole)?.description}
                </p>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label className="block text-sm font-semibold text-slate-800" htmlFor="custom-jd">
                    Job description <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <span className="text-xs text-slate-500">{customJd.length}/10,000</span>
                </div>
                <textarea
                  className="min-h-40 w-full resize-y rounded-lg border border-slate-300 px-3.5 py-3 text-sm leading-6 text-slate-800 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  id="custom-jd"
                  maxLength={10000}
                  onChange={(event) => setCustomJd(event.target.value)}
                  placeholder="Paste the job description here. Its individual requirements will be matched against your confirmed resume claims."
                  value={customJd}
                />
                <p className="mt-2 text-xs text-slate-500">
                  If entered, use at least 30 characters. The description is saved with your role.
                </p>
              </div>

              <button
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                disabled={isSubmitting || !resume}
                type="submit"
              >
                {isSubmitting ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Matching confirmed evidence…
                  </>
                ) : (
                  <>
                    <Target className="h-4 w-4" aria-hidden="true" />
                    Save role and map evidence
                  </>
                )}
              </button>
            </form>
          </section>

          {mapping && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Evidence mapping</p>
                  <h3 className="mt-1 text-xl font-bold text-slate-900">{selectedRoleTitle}</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {confirmedClaims.length} confirmed resume {confirmedClaims.length === 1 ? "claim" : "claims"} considered · {requirements.length} individual requirements
                  </p>
                </div>
                <div className="flex flex-wrap gap-2" aria-label="Requirement summary">
                  {SUMMARY_ITEMS.map((item) => (
                    <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700" key={item.key}>
                      <strong>{mapping.summary?.[item.key] || 0}</strong> {item.label}
                    </span>
                  ))}
                </div>
              </div>

              {requirements.length > 0 ? (
                <div className="space-y-3">
                  {REQUIREMENT_GROUPS.map((group) => {
                    const groupedRequirements = requirements.filter(
                      (requirement) => requirement.status === group.status
                    );
                    if (groupedRequirements.length === 0) return null;
                    return (
                      <section className="space-y-3" key={group.status}>
                        <div className="flex items-center justify-between gap-3 px-1">
                          <h4 className="text-sm font-bold text-slate-800">{group.title}</h4>
                          <span className="text-xs font-medium text-slate-500">
                            {groupedRequirements.length}
                          </span>
                        </div>
                        {groupedRequirements.map((requirement) => (
                          <RequirementCard
                            evidenceClaims={evidenceClaims}
                            key={requirement.requirement_id}
                            requirement={requirement}
                          />
                        ))}
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
                  No requirements were returned. Edit the job description or choose another role and try matching again.
                </div>
              )}
            </section>
          )}

          <section className="flex flex-col gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <FileText className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700" aria-hidden="true" />
              <div>
                <p className="font-semibold text-slate-900">
                  {mapping ? "Evidence map saved to your account" : "Review your resume evidence"}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {mapping
                    ? "Continue with practice questions grounded in your saved role and confirmed claims."
                    : "Confirm accurate claims before creating your target-role evidence map."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-800 hover:bg-indigo-50" to="/resume">
                Review resume claims
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
              {mapping && (
                <Link className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700" to="/interview-practice">
                  Start interview practice
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
