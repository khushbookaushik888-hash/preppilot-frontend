import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  BarChart3,
  LoaderCircle,
  RefreshCw
} from "lucide-react";
import { interviewApi } from "../services/api";

const EVALUATION_STATUSES = [
  { key: "Demonstrated", label: "Demonstrated", color: "bg-emerald-500" },
  { key: "Partially Demonstrated", label: "Partially demonstrated", color: "bg-amber-400" },
  { key: "Not Yet Demonstrated", label: "Not yet demonstrated", color: "bg-rose-400" },
  { key: "Not Assessed", label: "Not assessed", color: "bg-slate-400" }
];

function Metric({ label, value }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
    </article>
  );
}

function TopicList({ title, items, emptyText }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-bold text-slate-900">{title}</h3>
      {items?.length ? (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700" key={`${item.topic || item.concept}-${item.dimension || ""}`}>
              <span>{item.topic || item.concept}</span>
              {typeof item.occurrences === "number" && (
                <span className="text-xs font-semibold text-slate-500">
                  {item.occurrences} saved {item.occurrences === 1 ? "instance" : "instances"}
                  {item.dimension ? ` · ${item.dimension.replaceAll("_", " ")}` : ""}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-500">{emptyText}</p>
      )}
    </section>
  );
}

export default function InterviewProgress() {
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const loadProgress = async () => {
    setIsLoading(true);
    setError("");
    try {
      const result = await interviewApi.progress();
      setProgress(result);
    } catch (requestError) {
      setError(requestError.message || "Unable to load interview progress.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    interviewApi.progress()
      .then((result) => {
        if (active) setProgress(result);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to load interview progress.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={loadProgress} className="font-semibold underline">Retry</button>
        </div>
      )}

      <section className="flex flex-wrap items-start justify-between gap-4 rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 p-6 text-white sm:p-8">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">Evidence from your saved interviews</p>
          <h2 className="mt-1 text-2xl font-bold sm:text-3xl">Interview Progress</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-indigo-100">
            Counts and topics below come from persisted interview answers and evaluations. No hiring score or improvement percentage is calculated.
          </p>
        </div>
        <BarChart3 className="h-7 w-7 text-indigo-200" aria-hidden="true" />
      </section>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600" role="status">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading saved progress…
        </div>
      ) : progress && progress.totals.interviews === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <h3 className="text-lg font-bold text-slate-900">Progress will appear after your first interview</h3>
          <p className="mt-2 text-sm text-slate-600">
            There are no persisted interviews for this account yet, so no chart or progress statistic can be calculated.
          </p>
          <Link to="/interview-practice" className="mt-4 inline-flex rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white">
            Start interview practice
          </Link>
        </section>
      ) : progress && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Interview totals">
            <Metric label="Total interviews" value={progress.totals.interviews} />
            <Metric label="Completed" value={progress.totals.completed} />
            <Metric label="Questions answered" value={progress.totals.questions_answered} />
            <Metric label="Questions skipped" value={progress.totals.questions_skipped} />
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-bold text-slate-900">Practice by interview type</h3>
              {progress.by_type.length ? (
                <ul className="mt-3 space-y-2">
                  {progress.by_type.map((item) => (
                    <li key={item.interview_type} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      <span className="text-slate-700">{item.interview_type.replaceAll("_", " ")}</span>
                      <strong className="text-slate-900">{item.count}</strong>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-slate-500">No interview types recorded.</p>}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-bold text-slate-900">Practice by target role</h3>
              {progress.by_role.length ? (
                <ul className="mt-3 space-y-2">
                  {progress.by_role.map((item) => (
                    <li key={item.target_role} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      <span className="text-slate-700">{item.target_role}</span>
                      <strong className="text-slate-900">{item.count}</strong>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-slate-500">No target roles recorded.</p>}
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <TopicList title="Demonstrated concepts" items={progress.concepts.demonstrated.map((topic) => ({ topic }))} emptyText="No concepts have a saved Demonstrated evaluation yet." />
            <TopicList title="Partially demonstrated" items={progress.concepts.partially_demonstrated.map((topic) => ({ topic }))} emptyText="No partially demonstrated concepts in saved evaluations." />
            <TopicList title="Not yet demonstrated" items={progress.concepts.not_yet_demonstrated.map((topic) => ({ topic }))} emptyText="No Not Yet Demonstrated concepts in saved evaluations." />
            <TopicList title="Not assessed" items={progress.concepts.not_assessed.map((topic) => ({ topic }))} emptyText="No skipped or Not Assessed concepts recorded." />
            <TopicList title="Recurring weak topics" items={progress.recurring_weak_topics} emptyText="No recurring weak rubric dimensions are supported by saved evaluations." />
            <TopicList title="Concepts to revisit" items={progress.concepts_to_revisit} emptyText="No saved evaluation includes a concept to revisit." />
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h3 className="font-bold text-slate-900">Evaluation evidence across interviews</h3>
            <p className="mt-1 text-sm text-slate-600">
              Bars show saved rubric-dimension counts per session—not a score. Differences do not by themselves establish improvement.
            </p>
            {progress.sessions.some((session) =>
              Object.values(session.evaluation_counts).some((count) => count > 0)
            ) ? (
              <div className="mt-5 space-y-4">
                {[...progress.sessions].reverse().map((session) => {
                  const total = Object.values(session.evaluation_counts).reduce((sum, count) => sum + count, 0);
                  return (
                    <article key={session.session_id}>
                      <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">{session.target_role} · {session.interview_type.replaceAll("_", " ")}</span>
                        <span>{session.started_at ? new Date(session.started_at).toLocaleString() : "Date unavailable"} · {session.status}</span>
                      </div>
                      {total > 0 ? (
                        <div
                          className="mt-2 flex h-4 overflow-hidden rounded-full bg-slate-100"
                          aria-label={`${total} saved rubric evaluations`}
                          role="img"
                        >
                          {EVALUATION_STATUSES.map((status) => {
                            const count = session.evaluation_counts[status.key] || 0;
                            return count ? (
                              <div
                                aria-label={`${count} ${status.label}`}
                                className={status.color}
                                key={status.key}
                                style={{ width: `${(count / total) * 100}%` }}
                                title={`${count} ${status.label}`}
                              />
                            ) : null;
                          })}
                        </div>
                      ) : (
                        <p className="mt-1 text-xs text-slate-500">No saved evaluation detail for this session.</p>
                      )}
                      {total > 0 && (
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                          {EVALUATION_STATUSES.map((status) => (
                            <span className="text-xs text-slate-600" key={status.key}>
                              {status.label}: {session.evaluation_counts[status.key] || 0}
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                There are no saved rubric evaluations to chart yet. Incomplete sessions or older records without saved evaluations are not assigned results.
              </p>
            )}
          </section>

          <div className="flex justify-end">
            <button type="button" onClick={loadProgress} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh progress
            </button>
          </div>
        </>
      )}
    </div>
  );
}
