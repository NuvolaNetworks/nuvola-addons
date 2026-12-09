"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock,
  Flag,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { PROMO_DOMAINS } from "@/lib/promo/catalog";
import type { PromoDomain, RankTrack } from "@/lib/promo/catalog";
import type {
  GeneratedMockQuiz,
  PromoReadinessReport,
  QuizGradeResult,
} from "@/lib/promo/store";

interface PracticeExamRunnerProps {
  rankTrack: RankTrack;
  initialDomainFilter: PromoDomain | "all";
  autoStartSignal: number;
  onGraded: (updatedReadiness: PromoReadinessReport) => void;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function PracticeExamRunner({
  rankTrack,
  initialDomainFilter,
  autoStartSignal,
  onGraded,
}: PracticeExamRunnerProps) {
  const [domainFilter, setDomainFilter] = useState<PromoDomain | "all">(initialDomainFilter);
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [loading, setLoading] = useState(autoStartSignal > 0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [quiz, setQuiz] = useState<GeneratedMockQuiz | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [gradeResult, setGradeResult] = useState<QuizGradeResult | null>(null);

  const startQuiz = useCallback(
    async (overrideDomain?: PromoDomain | "all", overrideCount?: number) => {
      setLoading(true);
      setError(null);
      setGradeResult(null);
      try {
        const res = await fetch("/api/quizzes/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rankTrack,
            domain: overrideDomain ?? domainFilter,
            count: overrideCount ?? questionCount,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "Could not generate timed practice exam");
        }
        setQuiz(data.quiz);
        setCurrentIdx(0);
        setAnswers({});
        setFlagged({});
        setRemainingSeconds(data.quiz.timeLimitSeconds);
        setElapsedSeconds(0);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to start exam");
      } finally {
        setLoading(false);
      }
    },
    [rankTrack, domainFilter, questionCount]
  );

  // Auto-launch targeted domain drill when mounted via "Drill This Domain"
  useEffect(() => {
    if (autoStartSignal <= 0) return;
    let cancelled = false;

    async function loadAutoDrill() {
      try {
        const res = await fetch("/api/quizzes/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rankTrack,
            domain: initialDomainFilter,
            count: 5,
          }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "Could not generate timed practice exam");
        }
        setQuiz(data.quiz);
        setCurrentIdx(0);
        setAnswers({});
        setFlagged({});
        setRemainingSeconds(data.quiz.timeLimitSeconds);
        setElapsedSeconds(0);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to start exam");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadAutoDrill();
    return () => {
      cancelled = true;
    };
  }, [autoStartSignal, initialDomainFilter, rankTrack]);

  // Countdown timer while quiz is active
  useEffect(() => {
    if (!quiz || gradeResult) return;
    const interval = setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [quiz, gradeResult]);

  async function handleSubmitExam() {
    if (!quiz) return;
    setSubmitting(true);
    setError(null);
    try {
      const payloadAnswers = quiz.questions.map((q) => ({
        questionId: q.id,
        selectedIndex: answers[q.id] ?? -1,
      }));
      const res = await fetch("/api/quizzes/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rankTrack: quiz.rankTrack,
          answers: payloadAnswers,
          elapsedSeconds: Math.max(1, elapsedSeconds),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to grade exam");
      }
      setGradeResult(data.grade);
      onGraded(data.grade.updatedReadiness);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit exam");
    } finally {
      setSubmitting(false);
    }
  }

  // Idle / Configuration State
  if (!quiz && !gradeResult) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 sm:flex-row sm:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-semibold text-indigo-300">
              <Clock className="h-3.5 w-3.5" />
              Timed Promotional Exam Simulator
            </span>
            <h2 className="mt-2 text-xl font-bold text-white">
              Configure Statutory &amp; Supervisory Drill
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Weighted automatically toward your weakest Texas Penal Code, CCP, Constitutional, and supervisory statutes.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Domain Focus
            </label>
            <select
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value as PromoDomain | "all")}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All 5 Promotional Domains (Adaptive Weak-Spot Mix)</option>
              {PROMO_DOMAINS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} ({d.statuteScope})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Drill Length
            </label>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {[3, 5, 10].map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setQuestionCount(cnt)}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                    questionCount === cnt
                      ? "border-indigo-500 bg-indigo-500/20 text-indigo-200"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {cnt} Qs
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4">
          <div className="text-xs text-slate-400">
            Includes full <span className="font-semibold text-slate-200">Texas statutory citations</span> and{" "}
            <span className="font-semibold text-slate-200">post-exam rationale review</span> graded live via{" "}
            <code className="rounded bg-slate-800 px-1 py-0.5 text-indigo-300">POST /api/quizzes/grade</code>.
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => startQuiz()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Launch Timed Practice Exam
          </button>
        </div>
      </div>
    );
  }

  // Graded Post-Exam Statutory Rationale Review
  if (gradeResult) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  gradeResult.isCompetitive
                    ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : gradeResult.passedCutScore
                      ? "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                      : "border border-rose-500/40 bg-rose-500/15 text-rose-300"
                }`}
              >
                {gradeResult.isCompetitive
                  ? "Competitive Top-Quartile Score"
                  : gradeResult.passedCutScore
                    ? "Passing Cut-Score — Push Higher for List Ranking"
                    : "Below Cut-Score — Immediate Statutory Remediation"}
              </span>
              <h2 className="mt-2 text-2xl font-bold text-white">
                Exam Score: {gradeResult.scorePercent}% ({gradeResult.correctCount}/{gradeResult.totalCount})
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Completed in {formatClock(gradeResult.elapsedSeconds)} · Readiness radar &amp; weak-spot tracker updated automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setQuiz(null);
                setGradeResult(null);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              New Timed Drill
            </button>
          </div>

          {/* Domain Breakdown Pills */}
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {gradeResult.domainSummary.map((d) => (
              <div
                key={d.domain}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
              >
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-medium text-slate-200">{d.label}</span>
                  <span className="font-mono font-bold text-indigo-300">
                    {d.correct}/{d.total} ({d.scorePercent}%)
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full ${
                      d.scorePercent >= 80
                        ? "bg-emerald-400"
                        : d.scorePercent >= 60
                          ? "bg-amber-400"
                          : "bg-rose-400"
                    }`}
                    style={{ width: `${d.scorePercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 text-sm text-indigo-200">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
            <div>
              <span className="font-semibold text-white">Next Coach Prescription: </span>
              {gradeResult.nextStudyFocus}
            </div>
          </div>
        </div>

        {/* Per-Question Statutory Rationales */}
        <div className="space-y-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
            <BookOpen className="h-4 w-4 text-indigo-400" />
            Statutory Rationale &amp; Exam Trap Review
          </h3>

          {gradeResult.results.map((item, idx) => (
            <div
              key={item.questionId}
              className={`rounded-2xl border p-5 ${
                item.isCorrect
                  ? "border-emerald-500/25 bg-slate-900/70"
                  : "border-rose-500/30 bg-slate-900/80"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {item.isCorrect ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  ) : (
                    <XCircle className="h-5 w-5 text-rose-400" />
                  )}
                  <span className="text-sm font-bold text-white">
                    Question {idx + 1} · {item.domainLabel}
                  </span>
                </div>
                <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 font-mono text-xs text-indigo-300">
                  {item.citation}
                </span>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-200">{item.prompt}</p>

              <div className="mt-3 space-y-1.5 text-sm">
                {item.choices.map((choice, cIdx) => {
                  const isCorrectChoice = cIdx === item.correctIndex;
                  const isSelected = cIdx === item.selectedIndex;
                  return (
                    <div
                      key={cIdx}
                      className={`rounded-lg border px-3 py-2 ${
                        isCorrectChoice
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                          : isSelected
                            ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                            : "border-slate-800/70 bg-slate-950/40 text-slate-400"
                      }`}
                    >
                      <span className="mr-2 font-mono font-bold">
                        {String.fromCharCode(65 + cIdx)}.
                      </span>
                      {choice}
                      {isCorrectChoice && (
                        <span className="ml-2 text-xs font-semibold text-emerald-400">
                          (Correct Answer)
                        </span>
                      )}
                      {isSelected && !isCorrectChoice && (
                        <span className="ml-2 text-xs font-semibold text-rose-400">
                          (Your Selection)
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-3.5 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs leading-relaxed text-slate-300">
                <span className="font-semibold text-indigo-300">Statutory Rationale: </span>
                {item.rationale}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Active Timed Exam Runner
  const currentQ = quiz!.questions[currentIdx];
  const answeredCount = Object.keys(answers).length;
  const lowTime = remainingSeconds <= 60;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
      {/* Top Timer & Progress Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
            {quiz!.rankLabel} · Question {currentIdx + 1} of {quiz!.questionCount}
          </p>
          <p className="text-xs text-slate-400">
            {currentQ.domainLabel} · Citation Anchor: <span className="font-mono text-slate-300">{currentQ.citation}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-sm font-bold ${
              lowTime
                ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                : "border-slate-700 bg-slate-950 text-amber-300"
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatClock(remainingSeconds)}
          </div>
          <button
            type="button"
            onClick={() =>
              setFlagged((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
            }
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              flagged[currentQ.id]
                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                : "border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200"
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            {flagged[currentQ.id] ? "Flagged" : "Flag"}
          </button>
        </div>
      </div>

      {/* Question Navigator Pills */}
      <div className="mt-4 flex flex-wrap gap-2">
        {quiz!.questions.map((q, idx) => {
          const isAnswered = answers[q.id] !== undefined;
          const isCurrent = idx === currentIdx;
          const isFlagged = flagged[q.id];
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => setCurrentIdx(idx)}
              className={`relative flex h-8 w-9 items-center justify-center rounded-lg border text-xs font-bold transition ${
                isCurrent
                  ? "border-indigo-400 bg-indigo-500/25 text-white"
                  : isAnswered
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700"
              }`}
            >
              {idx + 1}
              {isFlagged && (
                <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-400" />
              )}
            </button>
          );
        })}
      </div>

      {/* Question Prompt */}
      <div className="mt-6">
        <p className="text-base font-medium leading-relaxed text-slate-100">
          {currentQ.prompt}
        </p>

        <div className="mt-5 space-y-2.5">
          {currentQ.choices.map((choice, cIdx) => {
            const selected = answers[currentQ.id] === cIdx;
            return (
              <button
                key={cIdx}
                type="button"
                onClick={() =>
                  setAnswers((prev) => ({ ...prev, [currentQ.id]: cIdx }))
                }
                className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left text-sm transition ${
                  selected
                    ? "border-indigo-400 bg-indigo-500/20 text-white shadow-sm shadow-indigo-500/20"
                    : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:bg-slate-900"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                    selected
                      ? "bg-indigo-500 text-white"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {String.fromCharCode(65 + cIdx)}
                </span>
                <span className="leading-relaxed">{choice}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Navigation & Submit Footer */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={currentIdx >= quiz!.questionCount - 1}
            onClick={() =>
              setCurrentIdx((i) => Math.min(quiz!.questionCount - 1, i + 1))
            }
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 disabled:opacity-40"
          >
            Next
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400">
            {answeredCount}/{quiz!.questionCount} answered
          </span>
          <button
            type="button"
            disabled={submitting || answeredCount === 0}
            onClick={handleSubmitExam}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Submit &amp; Grade Exam
          </button>
        </div>
      </div>
    </div>
  );
}
