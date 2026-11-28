import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GitCompareArrows,
  LoaderCircle,
  RefreshCw
} from "lucide-react";
import { interviewApi } from "../services/api";
import { InterviewReport } from "./InterviewPractice";

const INTERVIEW_TYPES = [
  { value: "technical_fundamentals", label: "Technical fundamentals" },
  { value: "resume_project", label: "Resume and project-based" },
  { value: "role_specific", label: "Role-specific" },
  { value: "scenario_problem_solving", label: "Scenario and problem-solving" }
];

function formatType(type) {
  return INTERVIEW_TYPES.find((item) => item.value === type)?.label || type;
}

function formatDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : "Date unavailable";
}

function reportEntries(report) {
  return [...(report.questions_answered || []), ...(report.questions_skipped || [])]
    .sort((left, right) => left.question.sequence_no - right.question.sequence_no);
}

function ComparisonColumn({ report }) {
  const entries = reportEntries(report);
  const concepts = [
    ["Demonstrated", report.demonstrated_concepts],
    ["Partially demonstrated", report.partially_demonstrated_concepts],
    ["Not yet demonstrated", report.topics_not_yet_demonstrated],
    ["Not assessed", report.concepts_not_assessed]
  ];

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="border-b border-slate-100 pb-3">
        <h3 className="font-bold text-slate-900">{report.target_role}</h3>
        <p className="mt-1 text-xs text-slate-600">
          {formatType(report.interview_type)} · {formatDate(report.started_at)}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          {report.answered_count} answered · {report.skipped_count} skipped
        </p>
      </div>
      <div className="mt-4 space-y-3">
        {concepts.map(([label, items]) => (
          <div key={label}>
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">{label}</h4>
            {items?.length ? (
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-500">No saved evidence in this category.</p>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 border-t border-slate-100 pt-4">
        <h4 className="font-semibold text-slate-900">Questions and saved evaluations</h4>
        <div className="mt-2 space-y-2">
          {entries.map((entry) => (
            <details key={entry.question.question_id} className="rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm font-medium text-slate-800">
                Q{entry.question.sequence_no}: {entry.question.question_text}
              </summary>
              <p className="mt-2 text-xs font-semibold text-slate-600">
                {entry.answer?.skipped
                  ? "Skipped · Not Assessed"
                  : entry.evidence?.status || "Evaluation not available in saved records"}
              </p>
              {!entry.answer?.skipped && entry.answer?.answer_text && (
                <blockquote className="mt-2 whitespace-pre-wrap border-l-2 border-indigo-300 pl-3 text-sm text-slate-700">
                  {entry.answer.answer_text}
                </blockquote>
              )}
              {entry.evidence?.evaluation_json && (
                <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                  <p>{entry.evidence.evaluation_json.rationale}</p>
                  {Object.entries(entry.evidence.evaluation_json.rubric_breakdown || {}).map(
                    ([dimension, result]) => (
                      <p key={dimension}>
                        <strong>{dimension.replaceAll("_", " ")}:</strong> {result.status} — {result.reason}
                      </p>
                    )
                  )}
                  {entry.evidence.evaluation_json.improvement_suggestion && (
                    <p>
                      <strong>Try next:</strong> {entry.evidence.evaluation_json.improvement_suggestion}
                    </p>
                  )}
                </div>
              )}
              {!entry.evidence?.evaluation_json && !entry.answer?.skipped && (
                <p className="mt-2 text-xs text-slate-500">
                  No evaluation was saved for this answer; none is inferred here.
                </p>
              )}
            </details>
          ))}
        </div>
      </div>
      <div className="mt-4 border-t border-slate-100 pt-4">
        <h4 className="font-semibold text-slate-900">Recommendations from this report</h4>
        {report.recommended_next_steps?.length ? (
          <ul className="mt-2 space-y-2">
            {report.recommended_next_steps.map((step, index) => (
              <li className="rounded-lg bg-indigo-50 p-3 text-sm" key={`${step.topic}-${index}`}>
                <p className="font-semibold text-slate-800">{step.topic}</p>
                <p className="mt-1 text-slate-700">{step.why}</p>
                <p className="mt-1 text-indigo-800">{step.practice_activity}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-slate-500">No saved recommendation can be derived from this report.</p>
        )}
      </div>
    </section>
  );
}

export default function InterviewHistory() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [roleFilter, setRoleFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [report, setReport] = useState(null);
  const [firstId, setFirstId] = useState("");
  const [secondId, setSecondId] = useState("");
  const [comparison, setComparison] = useState(null);
  const [retryAction, setRetryAction] = useState(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isComparing, setIsComparing] = useState(false);

  const loadSessions = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const result = await interviewApi.sessions();
      setSessions(Array.isArray(result.sessions) ? result.sessions : []);
      setRetryAction(null);
    } catch (requestError) {
      setError(requestError.message || "Unable to load interview history.");
      setRetryAction(() => loadSessions);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    interviewApi.sessions()
      .then((result) => {
        if (active) setSessions(Array.isArray(result.sessions) ? result.sessions : []);
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message || "Unable to load interview history.");
          setRetryAction(() => loadSessions);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadSessions]);

  const roles = useMemo(
    () => [...new Set(sessions.map((item) => item.target_role).filter(Boolean))].sort(),
    [sessions]
  );
  const filteredSessions = useMemo(
    () => sessions.filter((session) =>
      (!roleFilter || session.target_role === roleFilter) &&
      (!typeFilter || session.interview_type === typeFilter) &&
      (!statusFilter || session.status === statusFilter)
    ),
    [roleFilter, sessions, statusFilter, typeFilter]
  );
  const completedSessions = useMemo(
    () => sessions.filter((session) => session.status === "completed" && session.report_available),
    [sessions]
  );
  const firstSession = completedSessions.find((session) => session.session_id === firstId);
  const comparisonCandidates = completedSessions.filter(
    (session) => session.target_role === firstSession?.target_role && session.session_id !== firstId
  );

  const openReport = async (sessionId) => {
    setError("");
    setIsLoading(true);
    try {
      const result = await interviewApi.report(sessionId);
      setReport(result.report);
      setComparison(null);
      setRetryAction(null);
    } catch (requestError) {
      setError(requestError.message || "Unable to open the saved interview report.");
      setRetryAction(() => () => openReport(sessionId));
    } finally {
      setIsLoading(false);
    }
  };

  const compareSessions = async (event) => {
    event.preventDefault();
    if (!firstId || !secondId) return;
    setIsComparing(true);
    setError("");
    try {
      const [first, second] = await Promise.all([
        interviewApi.report(firstId),
        interviewApi.report(secondId)
      ]);
      if (first.report.target_role !== second.report.target_role) {
        throw new Error("Choose two completed interviews for the same target role.");
      }
      setComparison([first.report, second.report]);
      setReport(null);
      setRetryAction(null);
    } catch (requestError) {
      setError(requestError.message || "Unable to compare these interviews.");
      setRetryAction(() => () => compareSessions({ preventDefault() {} }));
    } finally {
      setIsComparing(false);
    }
  };

  if (report) {
    return (
      <InterviewReport
        report={report}
        backLabel="Back to interview history"
        onClose={() => setReport(null)}
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={retryAction || loadSessions} className="font-semibold underline">Retry</button>
        </div>
      )}

      <section className="rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 p-6 text-white sm:p-8">
        <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">Saved practice</p>
        <h2 className="mt-1 text-2xl font-bold sm:text-3xl">Interview History</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-indigo-100">
          Review persisted sessions and reports, resume your own incomplete session, or compare completed sessions for the same role.
        </p>
      </section>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600" role="status">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading your saved interviews…
        </div>
      ) : sessions.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <h3 className="text-lg font-bold text-slate-900">No interview history yet</h3>
          <p className="mt-2 text-sm text-slate-600">Completed and in-progress interviews will appear here after you start practice.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link to="/interview-practice" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white">
              Start interview practice <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <button type="button" onClick={loadSessions} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh history
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Compare completed interviews</h3>
                <p className="mt-1 text-sm text-slate-600">Select two reports for the same role. The comparison shows saved evidence only and does not calculate an improvement score.</p>
              </div>
              <GitCompareArrows className="h-5 w-5 text-indigo-700" aria-hidden="true" />
            </div>
            {completedSessions.length < 2 ? (
              <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                Two completed interviews are required. Complete another session to compare saved responses.
              </p>
            ) : (
              <form className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto]" onSubmit={compareSessions}>
                <label className="text-sm font-medium text-slate-700">
                  First interview
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
                    value={firstId}
                    onChange={(event) => {
                      setFirstId(event.target.value);
                      setSecondId("");
                      setComparison(null);
                    }}
                    required
                  >
                    <option value="">Select a completed interview</option>
                    {completedSessions.map((session) => (
                      <option key={session.session_id} value={session.session_id}>
                        {session.target_role} · {formatDate(session.started_at)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Second interview · same role
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 disabled:bg-slate-100"
                    value={secondId}
                    onChange={(event) => {
                      setSecondId(event.target.value);
                      setComparison(null);
                    }}
                    disabled={!firstId}
                    required
                  >
                    <option value="">Select a completed interview</option>
                    {comparisonCandidates.map((session) => (
                      <option key={session.session_id} value={session.session_id}>
                        {session.target_role} · {formatDate(session.started_at)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="mt-auto inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={!firstId || !secondId || isComparing}
                  type="submit"
                >
                  {isComparing ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <GitCompareArrows className="h-4 w-4" aria-hidden="true" />}
                  Compare
                </button>
              </form>
            )}
          </section>

          {comparison && (
            <section aria-label="Interview comparison" className="space-y-3">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                This is a side-by-side comparison of saved answers and evaluations. Differences alone do not establish improvement.
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {comparison.map((item) => <ComparisonColumn key={item.session_id} report={item} />)}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Your interviews</h3>
                <p className="mt-1 text-sm text-slate-600">Only sessions owned by your authenticated account are returned.</p>
              </div>
              <button type="button" onClick={loadSessions} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-600">
                Role
                <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
                  <option value="">All roles</option>
                  {roles.map((role) => <option key={role} value={role}>{role}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Interview type
                <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                  <option value="">All types</option>
                  {INTERVIEW_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Status
                <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="">All statuses</option>
                  <option value="completed">Completed</option>
                  <option value="active">Incomplete</option>
                </select>
              </label>
            </div>
            {filteredSessions.length === 0 ? (
              <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No saved interviews match these filters.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {filteredSessions.map((session) => (
                  <li key={session.session_id} className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-semibold text-slate-900">{session.target_role}</h4>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${session.status === "completed" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                          {session.status === "completed" ? "Completed" : "Incomplete"}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">{formatType(session.interview_type)} · {formatDate(session.started_at)}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {session.question_count} total · {session.answered_count} answered · {session.skipped_count || 0} skipped
                      </p>
                    </div>
                    {session.report_available ? (
                      <button type="button" onClick={() => openReport(session.session_id)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-100">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Open saved report
                      </button>
                    ) : (
                      <button type="button" onClick={() => navigate(`/interview-practice?resume=${encodeURIComponent(session.session_id)}`)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Resume interview
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
