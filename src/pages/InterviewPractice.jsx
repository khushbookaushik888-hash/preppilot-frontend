import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleHelp,
  ClipboardList,
  LoaderCircle,
  MessageSquareText,
  SkipForward,
  Target,
  X
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { interviewApi, roleApi } from "../services/api";

const INTERVIEW_TYPES = [
  { value: "technical_fundamentals", label: "Technical fundamentals" },
  { value: "resume_project", label: "Resume and project-based" },
  { value: "role_specific", label: "Role-specific" },
  { value: "scenario_problem_solving", label: "Scenario and problem-solving" }
];
const QUESTION_LENGTHS = [5, 10, 15];

const DIMENSION_LABELS = {
  relevance: "Relevance",
  conceptual_correctness: "Conceptual understanding",
  reasoning: "Reasoning",
  specificity: "Specificity",
  application: "Practical application"
};

function FeedbackPanel({ evaluation }) {
  if (!evaluation) return null;
  const skipped = evaluation.status === "Not Assessed";

  return (
    <section
      className={`mt-5 rounded-xl border p-5 ${
        skipped
          ? "border-slate-200 bg-slate-50"
          : "border-indigo-200 bg-indigo-50/60"
      }`}
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold text-slate-900">
          {skipped ? "Question skipped" : "Evidence-based feedback"}
        </h3>
        <span className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
          {evaluation.status}
        </span>
      </div>
      <p className="mt-2 text-sm leading-6 text-slate-700">{evaluation.rationale}</p>
      {!skipped && (
        <>
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            <strong>Factual correctness:</strong> {evaluation.accuracy_note}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {Object.entries(evaluation.rubric_breakdown || {}).map(([key, result]) => (
              <article key={key} className="rounded-lg border border-white bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-800">
                    {DIMENSION_LABELS[key] || key}
                  </h4>
                  <span className="text-xs font-semibold text-indigo-700">{result.status}</span>
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-600">{result.reason}</p>
                {result.evidence && (
                  <blockquote className="mt-2 border-l-2 border-indigo-300 pl-2 text-xs italic leading-5 text-slate-600">
                    “{result.evidence}”
                  </blockquote>
                )}
              </article>
            ))}
          </div>
          {evaluation.what_demonstrated?.length > 0 && (
            <p className="mt-4 text-sm text-slate-700">
              <strong>Signals detected:</strong> {evaluation.what_demonstrated.join(", ")}.
            </p>
          )}
          {evaluation.what_incomplete?.length > 0 && (
            <p className="mt-2 text-sm text-slate-700">
              <strong>Could use more detail:</strong> {evaluation.what_incomplete.join(", ")}.
            </p>
          )}
          {evaluation.concepts_to_revisit?.length > 0 && (
            <p className="mt-2 text-sm text-slate-700">
              <strong>Topic to revisit:</strong> {evaluation.concepts_to_revisit.join(", ")}.
            </p>
          )}
          <p className="mt-3 text-sm leading-6 text-slate-700">
            <strong>Try next:</strong> {evaluation.improvement_suggestion}
          </p>
          {evaluation.example_structure?.length > 0 && (
            <div className="mt-3">
              <h4 className="text-sm font-semibold text-slate-800">
                A structure you could use next time
              </h4>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-600">
                {evaluation.example_structure.map((step, index) => <li key={index}>{step}</li>)}
              </ol>
              <p className="mt-1 text-xs text-slate-500">
                This is a general outline, not an example answer attributed to you.
              </p>
            </div>
          )}
        </>
      )}
      <p className="mt-4 border-t border-slate-200 pt-3 text-xs leading-5 text-slate-500">
        {evaluation.evaluation_notice ||
          "Feedback is formative and does not verify the factual correctness of technical statements."}
      </p>
    </section>
  );
}

export function InterviewReport({ report, onClose, backLabel = "Back to interview" }) {
  const answered = report.questions_answered || [];
  const skipped = report.questions_skipped || [];
  return (
    <section className="space-y-5" aria-labelledby="interview-report-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="interview-report-title" className="text-xs font-bold uppercase tracking-wider text-indigo-700">
            Interview report
          </h2>
          <h3 className="mt-1 text-2xl font-bold text-slate-900">
            {report.target_role}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {report.interview_type?.replaceAll("_", " ")} · {report.status}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {backLabel}
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Answered</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{answered.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Skipped · not assessed</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{skipped.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Question length</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{report.question_count}</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {[
          ["Demonstrated concepts", report.demonstrated_concepts],
          ["Partially demonstrated", report.partially_demonstrated_concepts],
          ["Not yet demonstrated", report.topics_not_yet_demonstrated],
          ["Concepts not assessed", report.concepts_not_assessed],
          ["Strong answer signals", report.strong_areas],
          ["Areas to improve", report.areas_to_improve]
        ].map(([title, items]) => (
          <section key={title} className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold text-slate-900">{title}</h3>
            {items?.length ? (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-500">No evidence recorded for this category.</p>
            )}
          </section>
        ))}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="font-bold text-slate-900">Preparation steps from your responses</h3>
        {report.recommended_next_steps?.length ? (
          <ul className="mt-3 space-y-3">
            {report.recommended_next_steps.map((step, index) => (
              <li key={`${step.topic}-${index}`} className="rounded-lg bg-slate-50 p-3">
                <p className="text-sm font-semibold text-slate-800">{step.topic}</p>
                <p className="mt-1 text-xs leading-5 text-slate-600">{step.why}</p>
                <p className="mt-1 text-sm text-indigo-800">{step.practice_activity}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-slate-600">No additional steps were inferred from these responses.</p>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="font-bold text-slate-900">Answer record</h3>
        {[...answered, ...skipped].sort(
          (left, right) => left.question.sequence_no - right.question.sequence_no
        ).map((entry) => (
          <details key={entry.question.question_id} className="rounded-xl border border-slate-200 bg-white p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-800">
              Question {entry.question.sequence_no}: {entry.question.question_text}
            </summary>
            <p className="mt-3 text-xs font-semibold uppercase text-slate-500">
              {entry.answer.skipped ? "Skipped · Not Assessed" : entry.evidence?.status}
            </p>
            {!entry.answer.skipped && (
              <blockquote className="mt-2 whitespace-pre-wrap border-l-2 border-indigo-300 pl-3 text-sm leading-6 text-slate-700">
                {entry.answer.answer_text}
              </blockquote>
            )}
            {entry.evidence?.evaluation_json && (
              <FeedbackPanel evaluation={entry.evidence.evaluation_json} />
            )}
          </details>
        ))}
      </section>
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900">
        {report.evaluation_notice}
      </p>
    </section>
  );
}

export default function InterviewPractice() {
  const [searchParams] = useSearchParams();
  const requestedResumeId = searchParams.get("resume");
  const [targetRole, setTargetRole] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [interviewType, setInterviewType] = useState(INTERVIEW_TYPES[0].value);
  const [questionCount, setQuestionCount] = useState(5);
  const [session, setSession] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [transcript, setTranscript] = useState([]);
  const [answerText, setAnswerText] = useState("");
  const [evaluation, setEvaluation] = useState(null);
  const [report, setReport] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [error, setError] = useState("");

  const completedAnswers = useMemo(
    () => transcript.filter((entry) => entry.answer).length,
    [transcript]
  );

  const refreshSessions = async () => {
    const result = await interviewApi.sessions();
    setSessions(result.sessions || []);
  };

  useEffect(() => {
    let active = true;
    Promise.all([roleApi.current(), interviewApi.sessions()])
      .then(([roleResult, sessionResult]) => {
        if (!active) return;
        setTargetRole(roleResult.role || null);
        setSessions(sessionResult.sessions || []);
        if (requestedResumeId) {
          return interviewApi.get(requestedResumeId).then((result) => {
            if (!active) return;
            setSession(result.session);
            setTranscript(result.transcript || []);
            setCurrentQuestion(result.current_question || null);
            setEvaluation(result.current_question ? null : result.last_evaluation || null);
            setReport(result.report || null);
          });
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to load interview setup.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [requestedResumeId]);

  const loadSession = async (sessionId) => {
    setError("");
    setIsLoading(true);
    try {
      const result = await interviewApi.get(sessionId);
      setSession(result.session);
      setTranscript(result.transcript || []);
      setCurrentQuestion(result.current_question || null);
      setEvaluation(result.current_question ? null : result.last_evaluation || null);
      setReport(result.report || null);
      setAnswerText("");
    } catch (requestError) {
      setError(requestError.message || "Unable to open this interview.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleStart = async (event) => {
    event.preventDefault();
    if (isStarting || !targetRole) return;
    setError("");
    setIsStarting(true);
    try {
      const result = await interviewApi.start({
        interview_type: interviewType,
        question_count: Number(questionCount)
      });
      setSession(result.session);
      setCurrentQuestion(result.current_question);
      setTranscript([]);
      setEvaluation(null);
      setReport(null);
      setAnswerText("");
      await refreshSessions();
    } catch (requestError) {
      setError(requestError.message || "Unable to start interview practice.");
    } finally {
      setIsStarting(false);
    }
  };

  const handleAnswer = async (event, skipped = false) => {
    event?.preventDefault();
    if (isSubmitting || !session || !currentQuestion) return;
    if (!skipped && !answerText.trim()) {
      setError("Write an answer or choose Skip question. Empty answers are not evaluated.");
      return;
    }
    setError("");
    setIsSubmitting(true);
    try {
      const result = await interviewApi.answer({
        session_id: session.session_id,
        question_id: currentQuestion.question_id,
        answer_text: skipped ? "" : answerText,
        skipped
      });
      setEvaluation(result.evaluation);
      const refreshed = await interviewApi.get(session.session_id);
      setTranscript(refreshed.transcript || []);
      setSession(refreshed.session);
      setCurrentQuestion(refreshed.current_question || currentQuestion);
      await refreshSessions();
    } catch (requestError) {
      setError(requestError.message || "Your answer could not be evaluated. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNext = async () => {
    if (isAdvancing || !session) return;
    setError("");
    setIsAdvancing(true);
    try {
      const result = await interviewApi.next(session.session_id);
      if (result.status === "completed") {
        setCurrentQuestion(null);
        setReport(result.report);
        setSession((current) => ({ ...current, status: "completed" }));
      } else {
        setCurrentQuestion(result.current_question);
        setEvaluation(null);
        setAnswerText("");
      }
      await refreshSessions();
    } catch (requestError) {
      setError(requestError.message || "Unable to load the next question. Your saved answer is safe; retry.");
    } finally {
      setIsAdvancing(false);
    }
  };

  const handleOpenReport = async (sessionId) => {
    setError("");
    setIsLoading(true);
    try {
      const result = await interviewApi.report(sessionId);
      setSession({ session_id: sessionId, status: "completed" });
      setReport(result.report);
    } catch (requestError) {
      setError(requestError.message || "Unable to open this report.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleExit = () => {
    if (window.confirm("Exit this interview? Your saved progress will remain available to resume.")) {
      setSession(null);
      setCurrentQuestion(null);
      setEvaluation(null);
      setReport(null);
      setAnswerText("");
    }
  };

  const handleReportBack = () => {
    if (session?.status === "completed") {
      setSession(null);
      setCurrentQuestion(null);
      setEvaluation(null);
      setReport(null);
      setTranscript([]);
    } else {
      setReport(null);
    }
  };

  const currentEntry = currentQuestion
    ? transcript.find((entry) => entry.question.question_id === currentQuestion.question_id)
    : null;
  const currentQuestionAnswered = Boolean(currentEntry?.answer);
  const progressCount = session
    ? Math.max(completedAnswers, transcript.filter((entry) => entry.answer).length)
    : 0;

  if (report) {
    return <InterviewReport report={report} onClose={handleReportBack} />;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading interview practice…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {session ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Link to="/target-role" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Target role setup
              </Link>
              <h2 className="mt-2 text-2xl font-bold text-slate-900">{session.target_role}</h2>
              <p className="mt-1 text-sm text-slate-600">
                {INTERVIEW_TYPES.find((item) => item.value === session.interview_type)?.label || session.interview_type}
              </p>
            </div>
            {session.status !== "completed" && (
              <button
                type="button"
                onClick={handleExit}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Exit interview
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Session progress</span>
              <span>{progressCount} of {session.question_count} questions completed</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all"
                style={{ width: `${Math.min(100, (progressCount / session.question_count) * 100)}%` }}
              />
            </div>
          </div>

          {currentQuestion ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800">
                  <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                  Question {currentQuestion.sequence_no} of {session.question_count}
                </span>
                <span className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
                  {currentQuestion.question_type}
                </span>
              </div>
              <h3 className="mt-5 text-lg font-bold leading-7 text-slate-900 sm:text-xl">
                {currentQuestion.question_text}
              </h3>
              {currentQuestion.assessment_purpose && (
                <p className="mt-2 text-sm text-slate-600">
                  Focus: {currentQuestion.assessment_purpose}
                </p>
              )}
              {currentQuestion.claim_context && (
                <blockquote className="mt-4 rounded-lg border-l-2 border-indigo-300 bg-indigo-50/60 px-4 py-3 text-sm leading-6 text-slate-700">
                  Resume evidence being discussed: “{currentQuestion.claim_context}”
                </blockquote>
              )}

              {!currentQuestionAnswered && !evaluation && (
                <form className="mt-5 space-y-3" onSubmit={(event) => handleAnswer(event)}>
                  <label htmlFor="interview-answer" className="block text-sm font-semibold text-slate-800">
                    Your answer
                  </label>
                  <textarea
                    id="interview-answer"
                    value={answerText}
                    onChange={(event) => setAnswerText(event.target.value)}
                    maxLength={10000}
                    rows={8}
                    placeholder="Explain your reasoning, relevant details, and your own contribution where applicable."
                    className="w-full resize-y rounded-xl border border-slate-300 px-4 py-3 text-sm leading-6 text-slate-800 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                    disabled={isSubmitting}
                  />
                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={() => handleAnswer(null, true)}
                      disabled={isSubmitting}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <SkipForward className="h-4 w-4" aria-hidden="true" />
                      Skip question
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isSubmitting && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
                      {isSubmitting ? "Reviewing answer…" : "Submit answer"}
                      {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </div>
                </form>
              )}

              {(evaluation || currentQuestionAnswered) && (
                <FeedbackPanel evaluation={evaluation || currentEntry?.evidence?.evaluation_json} />
              )}
              {(evaluation || currentQuestionAnswered) && (
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={isAdvancing}
                  className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  {isAdvancing && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {isAdvancing
                    ? "Loading next question…"
                    : progressCount >= session.question_count
                      ? "Finish and view report"
                      : "Next question"}
                  {!isAdvancing && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              )}
            </section>
          ) : (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
              <h3 className="font-semibold text-amber-950">Your last answer is saved</h3>
              <p className="mt-2 text-sm leading-6 text-amber-900">
                A next question may not have loaded. Retry to continue; your recorded answer remains saved.
              </p>
              {evaluation && <FeedbackPanel evaluation={evaluation} />}
              <button
                type="button"
                onClick={handleNext}
                disabled={isAdvancing}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {isAdvancing ? "Retrying…" : "Retry next question"}
                {isAdvancing
                  ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                  : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              </button>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 p-6 text-white shadow-sm sm:p-8">
            <div className="flex items-start gap-4">
              <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:flex">
                <Target className="h-6 w-6 text-indigo-200" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
                  Evidence-based interview practice
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                  Practice explaining what you know
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-indigo-100">
                  Questions use your saved target role and confirmed resume claims. Feedback is rule-based and helps you reflect; it is not a hiring assessment.
                </p>
              </div>
            </div>
          </div>

          {!targetRole ? (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
              <h3 className="font-semibold text-amber-950">Set up a target role first</h3>
              <p className="mt-2 text-sm leading-6 text-amber-900">
                Interview questions need a saved target role and its requirements.
              </p>
              <Link to="/target-role" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
                Go to Target Role Setup
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="mb-5">
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-700">Interview setup</p>
                <h3 className="mt-1 text-lg font-bold text-slate-900">{targetRole.role_title}</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Your saved job description and confirmed evidence will be used when relevant.
                </p>
              </div>
              <form className="space-y-5" onSubmit={handleStart}>
                <div>
                  <label htmlFor="interview-type" className="mb-2 block text-sm font-semibold text-slate-800">
                    Interview type
                  </label>
                  <select
                    id="interview-type"
                    value={interviewType}
                    onChange={(event) => setInterviewType(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  >
                    {INTERVIEW_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="question-count" className="mb-2 block text-sm font-semibold text-slate-800">
                    Interview length
                  </label>
                  <select
                    id="question-count"
                    value={questionCount}
                    onChange={(event) => setQuestionCount(Number(event.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  >
                    {QUESTION_LENGTHS.map((length) => (
                      <option key={length} value={length}>{length} questions</option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={isStarting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  {isStarting && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {isStarting ? "Preparing interview…" : "Start interview"}
                  {!isStarting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </form>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-indigo-700" aria-hidden="true" />
              <h3 className="text-lg font-bold text-slate-900">Your interview history</h3>
            </div>
            {sessions.length ? (
              <ul className="mt-4 space-y-3">
                {sessions.map((item) => (
                  <li key={item.session_id} className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center">
                    <div>
                      <p className="font-semibold text-slate-900">{item.target_role}</p>
                      <p className="mt-1 text-xs text-slate-600">
                        {INTERVIEW_TYPES.find((type) => type.value === item.interview_type)?.label || item.interview_type}
                        {" · "}{item.answered_count} of {item.question_count} questions recorded
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {new Date(item.started_at).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => item.status === "completed"
                        ? handleOpenReport(item.session_id)
                        : loadSession(item.session_id)}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-100"
                    >
                      {item.status === "completed" ? "View report" : "Resume interview"}
                      {item.status === "completed"
                        ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-600">
                Your completed and in-progress interviews will appear here.
              </p>
            )}
          </section>
          <p className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-4 text-xs leading-5 text-slate-600">
            <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" aria-hidden="true" />
            Skipping records a question as Not Assessed. It does not lower a score; this feature does not calculate an overall score.
          </p>
          <Link to="/target-role" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900">
            Review your saved target role
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}
