"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  BookOpenCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Flame,
  Gavel,
  LogOut,
  Mic,
  Shield,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { RANK_TRACKS } from "@/lib/promo/catalog";
import type { OralBoardScenario, PromoDomain, RankTrack } from "@/lib/promo/catalog";
import type {
  ApprovalQueueItem,
  AuditReceipt,
  PromoReadinessReport,
} from "@/lib/promo/store";
import { ReadinessRadar } from "./ReadinessRadar";
import { PracticeExamRunner } from "./PracticeExamRunner";
import { OralBoardDrill } from "./OralBoardDrill";
import { GovernancePanel } from "./GovernancePanel";

interface ActiveSessionInfo {
  officerKey: string;
  user_name: string;
  user_email: string;
  corporation_name: string;
  membership: string;
  access_source: string;
  granted_scopes: string[];
}

type WorkspaceTab = "readiness" | "exam" | "oral_board" | "governance";

export function PromoCoachApp() {
  const [rankTrack, setRankTrack] = useState<RankTrack>("sergeant");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("readiness");
  const [mode, setMode] = useState<"authenticated" | "sandbox">("sandbox");
  const [session, setSession] = useState<ActiveSessionInfo | null>(null);
  const [readiness, setReadiness] = useState<PromoReadinessReport | null>(null);
  const [scenarios, setScenarios] = useState<OralBoardScenario[]>([]);
  const [governance, setGovernance] = useState<{
    approvals: ApprovalQueueItem[];
    receipts: AuditReceipt[];
  }>({ approvals: [], receipts: [] });
  const [loadedTrack, setLoadedTrack] = useState<RankTrack | null>(null);

  const [drillDomainFilter, setDrillDomainFilter] = useState<PromoDomain | "all">("all");
  const [autoStartSignal, setAutoStartSignal] = useState(0);

  const loading = loadedTrack !== rankTrack;

  const fetchState = useCallback(async (track: RankTrack) => {
    const res = await fetch(`/api/readiness?rankTrack=${encodeURIComponent(track)}`, {
      cache: "no-store",
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setMode(data.mode);
      setSession(data.session);
      setReadiness(data.readiness);
      setScenarios(data.oralBoardScenarios);
      setGovernance(data.governance);
    }
    setLoadedTrack(track);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function syncTrack() {
      const res = await fetch(`/api/readiness?rankTrack=${encodeURIComponent(rankTrack)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (cancelled) return;
      if (res.ok && data.ok) {
        setMode(data.mode);
        setSession(data.session);
        setReadiness(data.readiness);
        setScenarios(data.oralBoardScenarios);
        setGovernance(data.governance);
      }
      setLoadedTrack(rankTrack);
    }
    syncTrack();
    return () => {
      cancelled = true;
    };
  }, [rankTrack]);

  async function handleSignOut() {
    await fetch("/api/nuvola/launch", { method: "DELETE" });
    fetchState(rankTrack);
  }

  function handleDrillDomain(domain: PromoDomain) {
    setDrillDomainFilter(domain);
    setAutoStartSignal((n) => n + 1);
    setActiveTab("exam");
  }

  const pendingApprovals = governance.approvals.filter((a) => a.status === "pending").length;

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Top Sandbox / Nuvola SSO Session Banner */}
      {mode === "sandbox" ? (
        <div className="border-b border-amber-500/25 bg-gradient-to-r from-amber-500/15 via-slate-900 to-indigo-500/15">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs sm:px-6">
            <div className="flex items-center gap-2 text-amber-100">
              <span className="rounded-md border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 font-bold uppercase tracking-wider text-amber-300">
                Live Sandbox · Isolated Session
              </span>
              <span className="text-slate-300">
                Exploring in an isolated per-session sandbox seeded with Classen-Buck officer readiness data. Launch through Nuvola Academy for verified HS256 SSO &amp; live agency syncing.
              </span>
            </div>
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1 font-semibold text-slate-950 transition hover:bg-amber-300"
            >
              Launch via Nuvola Academy
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      ) : (
        session && (
          <div className="border-b border-emerald-500/25 bg-emerald-500/10">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs sm:px-6">
              <div className="flex flex-wrap items-center gap-2 text-emerald-100">
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 font-bold text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Nuvola SSO · Verified
                </span>
                <span className="font-semibold text-white">{session.user_name}</span>
                <span className="text-emerald-200/80">· {session.corporation_name}</span>
                <span className="hidden text-emerald-200/70 sm:inline">
                  · Tier: {session.membership}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {session.granted_scopes.map((scope) => (
                    <span
                      key={scope}
                      className="rounded border border-emerald-500/30 bg-slate-950/60 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300"
                    >
                      {scope}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-slate-950/50 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:bg-slate-900"
              >
                <LogOut className="h-3.5 w-3.5" />
                Exit SSO
              </button>
            </div>
          </div>
        )
      )}

      {/* Main Header */}
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 ring-1 ring-indigo-500/30">
              <Shield className="h-6 w-6 text-indigo-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Promotional Exam &amp; Sergeant/Detective Prep Coach
                </h1>
                <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-300">
                  Nuvola Academy Add-on
                </span>
                {mode === "sandbox" ? (
                  <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                    Live Sandbox · Isolated Session
                  </span>
                ) : (
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    Nuvola SSO · Verified
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-400 sm:text-sm">
                Texas Penal Code, CCP, Constitutional Search &amp; Seizure, Supervision Policy &amp; Oral-Board Mastery for Classen-Buck, CLEAT, AACOG &amp; Lubbock PD.
              </p>
            </div>
          </div>

          {readiness && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Officer</p>
                <p className="text-xs font-semibold text-white">
                  {readiness.officerName}{" "}
                  <span className="font-mono text-indigo-300">{readiness.badgeNumber}</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Readiness</p>
                <p className="font-mono text-sm font-bold text-emerald-400">
                  {readiness.overallReadiness}%{" "}
                  <span className="text-[11px] font-normal text-slate-400">
                    / {readiness.competitiveScore}% target
                  </span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Study Streak</p>
                <p className="flex items-center gap-1 font-mono text-sm font-bold text-amber-300">
                  <Flame className="h-3.5 w-3.5" />
                  {readiness.streakDays}d
                </p>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Content Shell */}
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6">
        {/* Rank Track Selector */}
        <section aria-label="Promotional Rank Track Selector">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Select Promotional Exam Track
            </h2>
            <span className="text-xs text-slate-500">
              $19/mo member · $79/mo agency via Nuvola /addons
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {RANK_TRACKS.map((track) => {
              const active = track.id === rankTrack;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => setRankTrack(track.id)}
                  className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                    active
                      ? "border-indigo-500 bg-indigo-500/15 shadow-lg shadow-indigo-950/30"
                      : "border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-sm font-bold ${
                          active ? "text-white" : "text-slate-200"
                        }`}
                      >
                        {track.shortLabel}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          active
                            ? "bg-indigo-500/30 text-indigo-200"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        Target {track.competitiveScore}%
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {track.subtitle}
                    </p>
                  </div>
                  <p className="mt-3 text-[11px] font-medium text-indigo-300/90">
                    {track.examFormat}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Workspace Navigation Tabs */}
        <nav className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
          {[
            { id: "readiness" as const, label: "Readiness Radar & Domains", icon: Target },
            { id: "exam" as const, label: "Timed Practice Exam", icon: BookOpenCheck },
            { id: "oral_board" as const, label: "Oral-Board Scenario Drill", icon: Mic },
            {
              id: "governance" as const,
              label: `AMOS Governance & Receipts (${pendingApprovals})`,
              icon: Gavel,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  isActive
                    ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                    : "border border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Tab 1: Readiness Radar & 5-Domain Breakdown */}
        {activeTab === "readiness" && readiness && (
          <div className="space-y-6">
            {/* Next Study Focus Banner */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-indigo-500/30 bg-gradient-to-r from-indigo-500/15 via-slate-900 to-slate-900 p-5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-indigo-400" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                    AI Promotional Coach Prescription · {readiness.readinessBand}
                  </p>
                  <p className="mt-1 text-sm text-slate-100">{readiness.nextStudyFocus}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDrillDomain(readiness.weakestDomain.domain)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
              >
                Drill {readiness.weakestDomain.shortLabel} Now
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Radar Card */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-6 lg:col-span-5">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-white">
                      5-Domain Readiness Radar
                    </h3>
                    <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 font-mono text-xs text-indigo-300">
                      {readiness.rankLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Weighted mastery against {readiness.cutScore}% cut-score and {readiness.competitiveScore}% top-quartile promotion band.
                  </p>
                </div>

                <div className="my-4">
                  <ReadinessRadar
                    domains={readiness.domains}
                    competitiveScore={readiness.competitiveScore}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 border-t border-slate-800 pt-4 text-center">
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Overall</p>
                    <p className="font-mono text-lg font-bold text-white">
                      {readiness.overallReadiness}%
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Cut-Score</p>
                    <p className="font-mono text-lg font-bold text-amber-300">
                      {readiness.cutScore}%
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Drills</p>
                    <p className="font-mono text-lg font-bold text-indigo-300">
                      {readiness.totalAttempts}
                    </p>
                  </div>
                </div>
              </div>

              {/* Interactive Domain Breakdown Bars */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Domain Mastery &amp; Weak-Statute Tracker
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Click any domain to launch a targeted timed practice drill.
                    </p>
                  </div>
                  {loading && (
                    <span className="text-xs text-indigo-300">Syncing...</span>
                  )}
                </div>

                <div className="mt-4 space-y-4">
                  {readiness.domains.map((d) => {
                    const barColor =
                      d.status === "exam_ready"
                        ? "bg-emerald-400"
                        : d.status === "competitive"
                          ? "bg-indigo-400"
                          : "bg-rose-400";
                    return (
                      <div
                        key={d.domain}
                        className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-4 transition hover:border-slate-700"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-white">
                                {d.label}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                                {d.statuteScope}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-400">
                              Priority Citation:{" "}
                              <span className="font-mono text-amber-300/90">
                                {d.weakestCitation}
                              </span>
                            </p>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <span className="font-mono text-base font-bold text-white">
                                {d.score}%
                              </span>
                              <span
                                className={`ml-1.5 inline-flex items-center text-[11px] font-semibold ${
                                  d.delta >= 0 ? "text-emerald-400" : "text-rose-400"
                                }`}
                              >
                                {d.delta >= 0 ? (
                                  <TrendingUp className="mr-0.5 h-3 w-3" />
                                ) : (
                                  <TrendingDown className="mr-0.5 h-3 w-3" />
                                )}
                                {d.delta >= 0 ? `+${d.delta}` : d.delta}%
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDrillDomain(d.domain)}
                              className="rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                            >
                              Drill
                            </button>
                          </div>
                        </div>

                        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                            style={{ width: `${d.score}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Recent Exam Attempts & Oral Board History */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Clock className="h-4 w-4 text-indigo-400" />
                  Recent Exam &amp; MCP Drill History
                </h3>
                <div className="mt-3 space-y-2.5">
                  {readiness.recentAttempts.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No attempts recorded yet — launch a Timed Practice Exam to establish your baseline.
                    </p>
                  ) : (
                    readiness.recentAttempts.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold capitalize text-slate-200">
                            {att.rankTrack.replace("_", " ")} Track
                          </span>
                          <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                            {att.source}
                          </span>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {att.correctCount}/{att.totalCount} correct ·{" "}
                            {Math.round(att.elapsedSeconds / 60)}m{" "}
                            {att.elapsedSeconds % 60}s
                          </p>
                        </div>
                        <span
                          className={`font-mono text-sm font-bold ${
                            att.scorePercent >= 85
                              ? "text-emerald-400"
                              : att.scorePercent >= 70
                                ? "text-amber-300"
                                : "text-rose-400"
                          }`}
                        >
                          {att.scorePercent}%
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Award className="h-4 w-4 text-amber-400" />
                  Completed Oral-Board Assessments
                </h3>
                <div className="mt-3 space-y-2.5">
                  {readiness.oralBoardDrills.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Complete an Oral-Board Scenario Drill to log rubric mastery.
                    </p>
                  ) : (
                    readiness.oralBoardDrills.map((ob) => (
                      <div
                        key={ob.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-200">
                            {ob.scenarioTitle}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {ob.scorePercent}%
                          </span>
                        </div>
                        {ob.selfNotes && (
                          <p className="mt-1 text-[11px] text-slate-400">
                            &ldquo;{ob.selfNotes}&rdquo;
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Timed Practice Exam Runner */}
        {activeTab === "exam" && (
          <PracticeExamRunner
            key={`${rankTrack}-${drillDomainFilter}-${autoStartSignal}`}
            rankTrack={rankTrack}
            initialDomainFilter={drillDomainFilter}
            autoStartSignal={autoStartSignal}
            onGraded={(updated) => {
              setReadiness(updated);
              fetchState(rankTrack);
            }}
          />
        )}

        {/* Tab 3: Oral-Board Scenario Drill */}
        {activeTab === "oral_board" && (
          <OralBoardDrill
            key={rankTrack}
            scenarios={scenarios}
            onSaved={(updated) => {
              setReadiness(updated);
              fetchState(rankTrack);
            }}
          />
        )}

        {/* Tab 4: AMOS Governance Queue & Receipt Log */}
        {activeTab === "governance" && (
          <GovernancePanel
            approvals={governance.approvals}
            receipts={governance.receipts}
            academyName={readiness?.academyName ?? "Classen-Buck Regional Training Academy"}
            onUpdated={(next) => setGovernance(next)}
          />
        )}
      </main>

      {/* Clean Footer with Nuvola & Agent-Readable Discovery Links */}
      <footer className="mt-10 border-t border-slate-800/80 bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:px-6">
          <div>
            <p className="font-semibold text-slate-200">
              nuvola-promo-prep · Promotional Exam &amp; Sergeant/Detective Prep Coach
            </p>
            <p className="mt-0.5 text-slate-500">
              Hosted on AMOS Labs ECS · Distributed via Nuvola Academy Add-ons (80/20 payout ledger)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-indigo-300 hover:text-indigo-200"
            >
              Nuvola Academy Add-ons
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="/.well-known/agent.json"
              className="font-mono text-slate-400 hover:text-slate-200"
            >
              /.well-known/agent.json
            </a>
            <a
              href="/llms.txt"
              className="font-mono text-slate-400 hover:text-slate-200"
            >
              /llms.txt
            </a>
            <a
              href="/agent-context.md"
              className="font-mono text-slate-400 hover:text-slate-200"
            >
              /agent-context.md
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
