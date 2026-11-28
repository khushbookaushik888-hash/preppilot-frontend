import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Target
} from "lucide-react";
import { planApi } from "../services/api";

function evidenceDescription(evidence) {
  if (evidence.source === "target_role_mapping") {
    return `Target role mapping${evidence.requirement_status ? ` · ${evidence.requirement_status}` : ""}`;
  }
  if (evidence.source === "claim_assessment") {
    return `Assessed resume claim${evidence.assessment_status ? ` · ${evidence.assessment_status}` : ""}`;
  }
  if (evidence.source === "practical_scenario") {
    return `Recorded practical scenario · score ${evidence.score}/5`;
  }
  return "Verified candidate evidence";
}

function formatCreatedAt(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
}

export default function Preparation() {
  const [plan, setPlan] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const loadPlan = async () => {
    setIsLoading(true);
    setError("");
    try {
      const result = await planApi.current();
      setPlan(Array.isArray(result.plan) ? result.plan : []);
    } catch (requestError) {
      setPlan([]);
      setError(requestError.message || "Personalized recommendations are currently unavailable.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    planApi.current()
      .then((result) => {
        if (active) setPlan(Array.isArray(result.plan) ? result.plan : []);
      })
      .catch((requestError) => {
        if (active) {
          setPlan([]);
          setError(requestError.message || "Personalized recommendations are currently unavailable.");
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleStatus = async (item) => {
    setBusyId(item.recommendation_id);
    setError("");
    try {
      const result = await planApi.toggle(item.recommendation_id);
      setPlan((current) => current.map((entry) =>
        entry.recommendation_id === item.recommendation_id ? result.item : entry
      ));
    } catch (requestError) {
      setError(requestError.message || "Unable to update this recommendation.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 p-6 text-white shadow-sm sm:p-8">
        <div className="flex items-start gap-4">
          <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:flex">
            <Sparkles className="h-6 w-6 text-indigo-200" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
              Evidence-based preparation
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Your preparation recommendations
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-indigo-100">
              Recommendations are shown only when supported by your confirmed resume claims,
              target-role evidence, or recorded practical assessments.
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p>{error}</p>
          <button
            type="button"
            onClick={loadPlan}
            className="mt-3 inline-flex items-center gap-2 font-semibold text-amber-900 underline"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        </div>
      )}

      {isLoading ? (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading evidence-based recommendations…
        </div>
      ) : plan.length > 0 ? (
        <div className="space-y-4">
          {plan.map((item) => {
            const completed = item.completion_status === "Completed";
            const createdAt = formatCreatedAt(item.created_at);
            return (
              <article
                key={item.recommendation_id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800">
                        <Target className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.skill_tag}
                      </span>
                      {item.priority && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                          {item.priority} priority
                        </span>
                      )}
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-900">{item.reason}</p>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      <div className="rounded-xl bg-slate-50 p-3">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Practice task</h3>
                        <p className="mt-1 text-sm text-slate-800">{item.practice_task}</p>
                      </div>
                      {item.expected_outcome && (
                        <div className="rounded-xl bg-slate-50 p-3">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Expected outcome</h3>
                          <p className="mt-1 text-sm text-slate-800">{item.expected_outcome}</p>
                        </div>
                      )}
                    </div>
                    {item.measurable_completion_condition && (
                      <p className="mt-3 text-sm text-slate-700">
                        <strong>Completion evidence:</strong> {item.measurable_completion_condition}
                      </p>
                    )}
                    <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Evidence: {evidenceDescription(item.evidence || {})}</span>
                      {createdAt && <span>· Created {createdAt}</span>}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === item.recommendation_id}
                    onClick={() => toggleStatus(item)}
                    className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-60 ${
                      completed
                        ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "bg-indigo-600 text-white hover:bg-indigo-700"
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {completed ? "Mark pending" : "Mark complete"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : !error ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center sm:p-8">
          <h3 className="text-lg font-bold text-slate-900">Not enough evidence for personalized recommendations yet</h3>
          <p className="mt-2 text-sm text-slate-600">
            Confirm accurate resume claims, map a target role, and complete interview or practical assessments.
            General guidance is not presented as a personalized insight.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link to="/resume" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
              Review resume claims <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link to="/interview-practice" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
              Practice interview
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
