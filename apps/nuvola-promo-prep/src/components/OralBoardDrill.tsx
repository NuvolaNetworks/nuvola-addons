"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Mic,
  Send,
  ShieldAlert,
} from "lucide-react";
import type { OralBoardScenario } from "@/lib/promo/catalog";
import type { PromoReadinessReport } from "@/lib/promo/store";

interface OralBoardDrillProps {
  scenarios: OralBoardScenario[];
  onSaved: (updatedReadiness: PromoReadinessReport, approvalQueued: boolean) => void;
}

export function OralBoardDrill({ scenarios, onSaved }: OralBoardDrillProps) {
  const [selectedId, setSelectedId] = useState<string>(scenarios[0]?.id ?? "");
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [showModel, setShowModel] = useState(false);
  const [requestReview, setRequestReview] = useState(false);
  const [timerRunning, setTimerRunning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(8 * 60);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const activeScenario =
    scenarios.find((s) => s.id === selectedId) ?? scenarios[0] ?? null;

  useEffect(() => {
    if (!timerRunning) return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [timerRunning]);

  if (!activeScenario) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-sm text-slate-400">
        No oral-board scenarios loaded for this track.
      </div>
    );
  }

  const earnedPoints = activeScenario.rubric
    .filter((r) => checkedIds.includes(r.id))
    .reduce((sum, r) => sum + r.points, 0);
  const totalPoints =
    activeScenario.rubric.reduce((sum, r) => sum + r.points, 0) || 100;
  const rubricScore = Math.round((earnedPoints / totalPoints) * 100);

  function selectScenario(sc: OralBoardScenario) {
    setSelectedId(sc.id);
    setCheckedIds([]);
    setNotes("");
    setShowModel(false);
    setTimerRunning(false);
    setSecondsLeft(sc.timeLimitMinutes * 60);
    setSavedMessage(null);
  }

  function toggleRubricItem(id: string) {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSaveDrill() {
    if (!activeScenario) return;
    setSaving(true);
    setSavedMessage(null);
    try {
      const res = await fetch("/api/oral-board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioId: activeScenario.id,
          checkedRubricIds: checkedIds,
          selfNotes: notes,
          requestSupervisorReview: requestReview,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not record oral-board drill");
      }
      setSavedMessage(
        requestReview
          ? `Recorded ${rubricScore}% oral-board drill and queued Training Sergeant review in AMOS Governance Queue.`
          : `Recorded ${rubricScore}% oral-board drill and updated Supervision & Use-of-Force readiness.`
      );
      onSaved(data.updatedReadiness, Boolean(data.approvalCreated));
    } catch (err) {
      setSavedMessage(
        err instanceof Error ? err.message : "Failed to save oral-board drill"
      );
    } finally {
      setSaving(false);
    }
  }

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  return (
    <div className="space-y-5">
      {/* Scenario Selector Tabs */}
      {scenarios.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {scenarios.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => selectScenario(sc)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                sc.id === activeScenario.id
                  ? "border-indigo-500 bg-indigo-500/20 text-indigo-200"
                  : "border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              {sc.title}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Scenario Briefing */}
        <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/80 p-6 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                <Mic className="h-3.5 w-3.5" />
                Assessment Center Oral-Board Scenario
              </span>
              <h2 className="mt-2 text-xl font-bold text-white">
                {activeScenario.title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {activeScenario.agencyContext}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setTimerRunning((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold transition ${
                timerRunning
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-700 bg-slate-950 text-slate-300 hover:border-indigo-500/50"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")} ·{" "}
              {timerRunning ? "Pause" : "Start Timer"}
            </button>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm leading-relaxed text-slate-200">
            {activeScenario.briefing}
          </div>

          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-rose-300">
              <ShieldAlert className="h-4 w-4" />
              Complicating Factors &amp; Board Traps
            </h3>
            <ul className="mt-2.5 space-y-2">
              {activeScenario.complicatingFactors.map((factor, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-xs text-slate-300"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  <span>{factor}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowModel((v) => !v)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-300 hover:text-indigo-200"
            >
              {showModel ? (
                <>
                  <EyeOff className="h-4 w-4" /> Hide Model Supervisor Response Outline
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4" /> Reveal Model Supervisor Response Outline
                </>
              )}
            </button>

            {showModel && (
              <div className="mt-3 space-y-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 text-xs leading-relaxed text-indigo-100">
                {activeScenario.modelResponseOutline.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Structured 5-Dimension Rubric Checklist */}
        <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/80 p-6 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-white">
                <ClipboardCheck className="h-5 w-5 text-indigo-400" />
                5-Dimension Oral-Board Rubric
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Deliver your verbal response aloud, then score each assessor dimension honestly.
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-wider text-slate-500">Rubric Score</p>
              <p
                className={`font-mono text-2xl font-bold ${
                  rubricScore >= 80
                    ? "text-emerald-400"
                    : rubricScore >= 60
                      ? "text-amber-300"
                      : "text-slate-300"
                }`}
              >
                {rubricScore}%
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {activeScenario.rubric.map((item) => {
              const checked = checkedIds.includes(item.id);
              return (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                    checked
                      ? "border-emerald-500/40 bg-emerald-500/10"
                      : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRubricItem(item.id)}
                    className="mt-1 h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-500 focus:ring-indigo-500"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                        {item.categoryLabel}
                      </span>
                      <span className="font-mono text-xs text-slate-400">
                        +{item.points} pts
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      {item.criterion}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Self-Debrief &amp; Statutory Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Note statutes missed, radio phrasing to sharpen, or follow-up steps for your next mock board..."
              className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/50 px-3.5 py-2.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={requestReview}
              onChange={(e) => setRequestReview(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-500"
            />
            Queue Training Sergeant Oral-Board Feedback Request in AMOS Human Approval Queue
          </label>

          {savedMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{savedMessage}</span>
            </div>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveDrill}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Record Oral-Board Score ({rubricScore}%)
          </button>
        </div>
      </div>
    </div>
  );
}
