"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  FileCheck2,
  Clock,
  Mail,
  CheckCircle2,
  XCircle,
  Search,
  Send,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  ScrollText,
  Lock,
  Check,
  Loader2,
  Pencil,
} from "lucide-react";
import {
  MANDATED_COURSE_CATALOG,
  type AgencyComplianceSummary,
  type AuditReceipt,
  type ComputedOfficer,
  type InspectionBinder,
  type MandatedCourseKey,
  type OfficerNudge,
} from "@/lib/audit/store";
import { InspectionBinderModal } from "./InspectionBinderModal";

interface SessionBadgeInfo {
  academy_id: string;
  academy_name: string;
  agency_id: string;
  agency_name: string;
  user_name: string;
  role: string;
  scopes: string[];
}

interface AuditPackDashboardProps {
  initialMode: "authenticated" | "sandbox";
  initialSession: SessionBadgeInfo | null;
  initialSummary: AgencyComplianceSummary;
  initialNudges: OfficerNudge[];
  initialReceipts: AuditReceipt[];
}

export function AuditPackDashboard({
  initialMode,
  initialSession,
  initialSummary,
  initialNudges,
  initialReceipts,
}: AuditPackDashboardProps) {
  const [mode, setMode] = useState<"authenticated" | "sandbox">(initialMode);
  const [session] = useState(initialSession);
  const [summary, setSummary] = useState<AgencyComplianceSummary>(initialSummary);
  const [nudges, setNudges] = useState<OfficerNudge[]>(initialNudges);
  const [receipts, setReceipts] = useState<AuditReceipt[]>(initialReceipts);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [divisionFilter, setDivisionFilter] = useState<"ALL" | "Patrol" | "CID" | "Admin">("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "compliant" | "at_risk" | "non_compliant"
  >("ALL");
  const [queueFilter, setQueueFilter] = useState<"pending" | "history">("pending");

  // Modals & action states
  const [activeBinder, setActiveBinder] = useState<InspectionBinder | null>(null);
  const [binderLoading, setBinderLoading] = useState(false);
  const [draftTargetOfficer, setDraftTargetOfficer] = useState<ComputedOfficer | null>(null);
  const [customNote, setCustomNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedNudgeId, setExpandedNudgeId] = useState<string | null>(
    initialNudges.find((n) => n.status === "pending_approval")?.id ?? null
  );
  const [toast, setToast] = useState<{ kind: "success" | "info" | "error"; text: string } | null>(
    null
  );
  const [editingNudgeId, setEditingNudgeId] = useState<string | null>(null);
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editRationale, setEditRationale] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function hydrateSessionPartition() {
      try {
        const res = await fetch("/api/audit/overview", { cache: "no-store" });
        const data = (await res.json()) as {
          ok: boolean;
          mode?: "authenticated" | "sandbox";
          summary?: AgencyComplianceSummary;
          nudges?: OfficerNudge[];
          receipts?: AuditReceipt[];
        };
        if (!cancelled && res.ok && data.ok && data.summary) {
          if (data.mode) setMode(data.mode);
          setSummary(data.summary);
          setNudges(data.nudges ?? []);
          setReceipts(data.receipts ?? []);
        }
      } catch {
        // Keep initial SSR snapshot if offline
      }
    }
    void hydrateSessionPartition();
    return () => {
      cancelled = true;
    };
  }, []);

  function showToast(kind: "success" | "info" | "error", text: string) {
    setToast({ kind, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }

  async function refreshAgency() {
    setBusyId("switch-agency");
    try {
      const res = await fetch("/api/audit/overview", { cache: "no-store" });
      const data = (await res.json()) as {
        ok: boolean;
        mode?: "authenticated" | "sandbox";
        summary: AgencyComplianceSummary;
        nudges: OfficerNudge[];
        receipts: AuditReceipt[];
      };
      if (data.ok) {
        if (data.mode) setMode(data.mode);
        setSummary(data.summary);
        setNudges(data.nudges);
        setReceipts(data.receipts);
        setExpandedNudgeId(data.nudges.find((n) => n.status === "pending_approval")?.id ?? null);
      }
    } catch {
      showToast("error", "Unable to load agency compliance roster.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleGenerateBinder() {
    setBinderLoading(true);
    try {
      const res = await fetch("/api/audit/binder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as {
        ok: boolean;
        binder?: InspectionBinder;
        receipt?: AuditReceipt;
        error?: string;
      };
      if (res.ok && data.ok && data.binder) {
        setActiveBinder(data.binder);
        if (data.receipt) {
          setReceipts((prev) => [data.receipt!, ...prev]);
        }
        showToast("success", `Inspection Binder ${data.binder.binderId} compiled & sealed.`);
      } else {
        showToast("error", data.error ?? "Failed to generate inspection binder.");
      }
    } catch {
      showToast("error", "Network error generating TCOLE inspection binder.");
    } finally {
      setBinderLoading(false);
    }
  }

  async function handleDraftNudgeSubmit(officer: ComputedOfficer, note: string) {
    setBusyId(`draft-${officer.id}`);
    try {
      const res = await fetch("/api/audit/nudges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          officerId: officer.id,
          customNote: note,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        nudge?: OfficerNudge;
        receipt?: AuditReceipt;
        error?: string;
      };
      if (res.ok && data.ok && data.nudge) {
        setNudges((prev) => [data.nudge!, ...prev]);
        if (data.receipt) {
          setReceipts((prev) => [data.receipt!, ...prev]);
        }
        setSummary((prev) => ({
          ...prev,
          metrics: {
            ...prev.metrics,
            pendingNudgesCount: prev.metrics.pendingNudgesCount + 1,
          },
        }));
        setQueueFilter("pending");
        setExpandedNudgeId(data.nudge.id);
        setDraftTargetOfficer(null);
        setCustomNote("");
        showToast(
          "info",
          `Drafted nudge for ${officer.rank} ${officer.name} — parked in Coordinator Approval Queue (never auto-sent).`
        );
      } else {
        showToast("error", data.error ?? "Failed to draft officer nudge.");
      }
    } catch {
      showToast("error", "Network error drafting officer nudge.");
    } finally {
      setBusyId(null);
    }
  }

  function beginEditNudge(nudge: OfficerNudge) {
    setEditingNudgeId(nudge.id);
    setEditSubject(nudge.subject);
    setEditBody(nudge.body);
    setEditRationale("");
    setExpandedNudgeId(nudge.id);
  }

  async function handleNudgeDecision(
    nudgeId: string,
    action: "approve" | "reject",
    options?: { editedPayload?: Record<string, unknown>; rationale?: string }
  ) {
    setBusyId(`nudge-${nudgeId}`);
    try {
      const res = await fetch(`/api/audit/nudges/${encodeURIComponent(nudgeId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(options?.editedPayload ? { editedPayload: options.editedPayload } : {}),
          ...(options?.rationale ? { rationale: options.rationale } : {}),
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        nudge?: OfficerNudge;
        receipt?: AuditReceipt;
        error?: string;
      };
      if (res.ok && data.ok && data.nudge) {
        setNudges((prev) => prev.map((n) => (n.id === nudgeId ? data.nudge! : n)));
        if (editingNudgeId === nudgeId) {
          setEditingNudgeId(null);
        }
        if (data.receipt) {
          setReceipts((prev) => [data.receipt!, ...prev]);
        }
        setSummary((prev) => ({
          ...prev,
          metrics: {
            ...prev.metrics,
            pendingNudgesCount: Math.max(0, prev.metrics.pendingNudgesCount - 1),
            sentNudgesCount:
              action === "approve" ? prev.metrics.sentNudgesCount + 1 : prev.metrics.sentNudgesCount,
          },
        }));
        showToast(
          action === "approve" ? "success" : "info",
          action === "approve"
            ? `Approved & dispatched nudge to ${data.nudge.officerRank} ${data.nudge.officerName} (ref ${data.nudge.deliveryReference}).`
            : `Dismissed draft nudge for ${data.nudge.officerRank} ${data.nudge.officerName}.`
        );
      } else {
        showToast("error", data.error ?? "Unable to update nudge status.");
      }
    } catch {
      showToast("error", "Network error processing nudge decision.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleVerifyCourse(officer: ComputedOfficer, courseKey: MandatedCourseKey) {
    setBusyId(`course-${officer.id}-${courseKey}`);
    try {
      const res = await fetch(`/api/audit/officers/${encodeURIComponent(officer.id)}/courses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseKey,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        receipt?: AuditReceipt;
        error?: string;
      };
      if (res.ok && data.ok) {
        await refreshAgency();
        const courseDef = MANDATED_COURSE_CATALOG.find((c) => c.key === courseKey);
        showToast(
          "success",
          `Verified ${courseDef?.code ?? courseKey} for ${officer.rank} ${officer.name} — KPIs & receipt log updated.`
        );
      } else {
        showToast("error", data.error ?? "Unable to verify course completion.");
      }
    } catch {
      showToast("error", "Network error verifying TCOLE course completion.");
    } finally {
      setBusyId(null);
    }
  }

  const filteredOfficers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.officers.filter((o) => {
      if (divisionFilter !== "ALL" && o.division !== divisionFilter) return false;
      if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.pid.toLowerCase().includes(q) ||
        o.badgeNumber.toLowerCase().includes(q) ||
        o.rank.toLowerCase().includes(q)
      );
    });
  }, [summary.officers, searchQuery, divisionFilter, statusFilter]);

  const pendingNudges = useMemo(
    () => nudges.filter((n) => n.status === "pending_approval"),
    [nudges]
  );
  const historicalNudges = useMemo(
    () => nudges.filter((n) => n.status !== "pending_approval"),
    [nudges]
  );
  const visibleNudges = queueFilter === "pending" ? pendingNudges : historicalNudges;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Nuvola Context Banner */}
      <div className="no-print border-b border-slate-800/90 bg-slate-900/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {mode === "authenticated" && session ? (
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                <ShieldCheck className="h-3.5 w-3.5" />
                Nuvola SSO · Verified
              </span>
              <span className="text-slate-300">
                <strong className="text-white">{session.agency_name}</strong> · {session.user_name} (
                {session.role})
              </span>
              <span className="hidden text-slate-500 md:inline">
                Scopes: {session.scopes.join(", ") || "standard"}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 font-medium text-amber-200 ring-1 ring-amber-500/30">
                <Sparkles className="h-3.5 w-3.5" />
                Live Sandbox · Isolated Session
              </span>
              <span className="text-slate-300">
                Exploring in an isolated per-session sandbox seeded with Texas TCOLE roster data. Launch from Nuvola Academy for live agency SSO.
              </span>
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25"
            >
              Nuvola Add-ons ($49/mo)
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="no-print border-b border-slate-800/80 bg-gradient-to-b from-slate-900/90 to-slate-950">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600/20 text-indigo-400 ring-1 ring-indigo-500/35">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Chief &amp; Training Coordinator Audit Pack
                </h1>
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-300 ring-1 ring-slate-700">
                  {summary.agency.tcoleAgencyNumber}
                </span>
                {mode === "sandbox" ? (
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 ring-1 ring-amber-500/30">
                    Live Sandbox · Isolated Session
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                    Nuvola SSO · Verified
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-400">
                <strong className="text-slate-200">{summary.agency.name}</strong> ·{" "}
                {summary.agency.cityState} · {summary.agency.cycleLabel} ({summary.agency.cycleStart}{" "}
                – {summary.agency.cycleEnd})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleGenerateBinder}
              disabled={binderLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-500 disabled:opacity-60"
            >
              {binderLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileCheck2 className="h-4 w-4" />
              )}
              1-Click TCOLE / POST Inspection Binder
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="no-print fixed right-4 bottom-4 z-40 max-w-md rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-3 text-xs font-medium text-slate-100 shadow-2xl backdrop-blur">
          <div className="flex items-start gap-2.5">
            {toast.kind === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : toast.kind === "error" ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            ) : (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      <main className="no-print mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* KPI Strip */}
        <section aria-label="Agency Cycle Readiness KPIs" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Roster Compliance %</span>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums text-white">
                {summary.metrics.compliancePct}%
              </span>
              <span className="text-xs text-slate-400">
                ({summary.metrics.compliantCount}/{summary.metrics.totalOfficers} compliant)
              </span>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${summary.metrics.compliancePct}%` }}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Officers At Risk / Non-Compliant</span>
              <ShieldAlert className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums text-amber-300">
                {summary.metrics.atRiskCount + summary.metrics.nonCompliantCount}
              </span>
              <span className="text-xs text-slate-400">officers need action</span>
            </div>
            <div className="mt-3 flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1 text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                {summary.metrics.atRiskCount} At Risk
              </span>
              <span className="inline-flex items-center gap-1 text-rose-300">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                {summary.metrics.nonCompliantCount} Non-Compliant
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Missing Mandated Hours</span>
              <Clock className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums text-white">
                {summary.metrics.totalMissingHours}
              </span>
              <span className="text-xs text-slate-400">hrs across roster</span>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              40-hr statutory requirement · Unit ends {summary.agency.cycleEnd}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Pending Officer Nudges</span>
              <Mail className="h-4 w-4 text-indigo-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums text-indigo-300">
                {pendingNudges.length}
              </span>
              <span className="text-xs text-slate-400">awaiting approval</span>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              {summary.metrics.sentNudgesCount} approved &amp; dispatched · Zero auto-send
            </p>
          </div>
        </section>

        {/* Mandated Course Deficit Overview */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Statutory Mandated Courses Deficit Snapshot (Click any incomplete badge in table to verify TCOLE certificate)
            </h2>
            <span className="text-[11px] text-slate-500">Tex. Occ. Code §1701.352 · SB 30</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {summary.missingMandatedCourseBreakdown.map((course) => {
              const deficit = course.officersMissing + course.officersInProgress;
              return (
                <div
                  key={course.key}
                  className="rounded-xl border border-slate-800/90 bg-slate-950/70 px-3 py-2.5"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono text-indigo-300">{course.code}</span>
                    <span className="text-slate-500">{course.hours} hrs</span>
                  </div>
                  <p className="mt-1 truncate text-xs font-medium text-slate-200">{course.title}</p>
                  <div className="mt-2 flex items-center gap-2 text-[11px]">
                    {deficit === 0 ? (
                      <span className="text-emerald-400">100% Completed</span>
                    ) : (
                      <>
                        <span className="text-rose-300">{course.officersMissing} missing</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-amber-300">{course.officersInProgress} in prog.</span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Officer Roster & Mandated Course Table */}
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Sworn Officer Roster &amp; Mandated TCOLE Courses
              </h2>
              <p className="text-xs text-slate-400">
                Showing {filteredOfficers.length} of {summary.officers.length} active peace officers
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search officer, PID, badge…"
                  className="w-48 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none sm:w-56"
                />
              </div>

              <select
                aria-label="Filter by division"
                value={divisionFilter}
                onChange={(e) =>
                  setDivisionFilter(e.target.value as "ALL" | "Patrol" | "CID" | "Admin")
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="ALL">All Divisions</option>
                <option value="Patrol">Patrol</option>
                <option value="CID">CID</option>
                <option value="Admin">Admin</option>
              </select>

              <select
                aria-label="Filter by compliance status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as "ALL" | "compliant" | "at_risk" | "non_compliant"
                  )
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="compliant">Compliant</option>
                <option value="at_risk">At Risk</option>
                <option value="non_compliant">Non-Compliant</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold text-slate-400 uppercase">
                <tr>
                  <th className="px-4 py-3">Officer / PID</th>
                  <th className="px-3 py-3">Division</th>
                  <th className="px-3 py-3">Cycle Hours</th>
                  <th className="px-3 py-3">Mandated Courses</th>
                  <th className="px-3 py-3">License / Window</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredOfficers.map((officer) => {
                  const pct = Math.min(
                    100,
                    Math.round((officer.cycleHoursCompleted / officer.cycleHoursRequired) * 100)
                  );
                  return (
                    <tr
                      key={officer.id}
                      className="transition hover:bg-slate-800/35"
                    >
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-white">
                          {officer.rank} {officer.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-slate-400">
                          <span>PID #{officer.pid}</span>
                          <span>·</span>
                          <span>{officer.badgeNumber}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                          {officer.division}
                        </span>
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="font-semibold text-white">
                            {officer.cycleHoursCompleted}
                          </span>
                          <span className="text-slate-500">/ {officer.cycleHoursRequired} hrs</span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${
                              officer.status === "compliant"
                                ? "bg-emerald-500"
                                : officer.status === "at_risk"
                                  ? "bg-amber-400"
                                  : "bg-rose-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {MANDATED_COURSE_CATALOG.map((def) => {
                            const rec = officer.mandatedCourses[def.key];
                            const isComplete = rec.status === "completed";
                            const isInProgress = rec.status === "in_progress";
                            const isBusy = busyId === `course-${officer.id}-${def.key}`;
                            return (
                              <button
                                key={def.key}
                                type="button"
                                disabled={isComplete || isBusy}
                                title={
                                  isComplete
                                    ? `${def.code} ${def.title} — Completed (${rec.certificateId ?? "Verified"})`
                                    : `Click to verify TCOLE completion for ${def.code} ${def.title}`
                                }
                                onClick={() => void handleVerifyCourse(officer, def.key)}
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 transition ${
                                  isComplete
                                    ? "cursor-default bg-emerald-500/10 text-emerald-300 ring-emerald-500/25"
                                    : isInProgress
                                      ? "bg-amber-500/15 text-amber-200 ring-amber-500/35 hover:bg-amber-500/25"
                                      : "bg-rose-500/15 text-rose-200 ring-rose-500/35 hover:bg-rose-500/25"
                                }`}
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : isComplete ? (
                                  <Check className="h-3 w-3" />
                                ) : null}
                                {def.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="font-mono text-[11px] tabular-nums text-slate-200">
                          {officer.daysUntilLicenseExpiry} days left
                        </div>
                        <div className="text-[11px] text-slate-500">{officer.licenseExpiresAt}</div>
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            officer.status === "compliant"
                              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                              : officer.status === "at_risk"
                                ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/30"
                                : "bg-rose-500/15 text-rose-200 ring-1 ring-rose-500/30"
                          }`}
                        >
                          {officer.status === "compliant"
                            ? "Compliant"
                            : officer.status === "at_risk"
                              ? "At Risk"
                              : "Non-Compliant"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setDraftTargetOfficer(officer);
                            setCustomNote("");
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                            officer.status === "compliant"
                              ? "border border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800"
                              : "bg-indigo-600/90 text-white hover:bg-indigo-500"
                          }`}
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Draft Nudge
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom Operational Grid: Coordinator Approval Queue + Immutable Receipt Log */}
        <section className="grid gap-6 lg:grid-cols-12">
          {/* Training Coordinator Approval Queue */}
          <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/75 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-white">
                    Training Coordinator Approval Queue
                  </h2>
                  <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-200 ring-1 ring-indigo-500/35">
                    {pendingNudges.length} pending
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  Every compliance nudge drafted via UI or MCP agent requires explicit human approval before dispatch.
                </p>
              </div>

              <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setQueueFilter("pending")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    queueFilter === "pending"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Pending ({pendingNudges.length})
                </button>
                <button
                  type="button"
                  onClick={() => setQueueFilter("history")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    queueFilter === "history"
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Processed ({historicalNudges.length})
                </button>
              </div>
            </div>

            <div className="mx-5 mt-4 flex items-center gap-2 rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-200">
              <Lock className="h-4 w-4 shrink-0 text-indigo-400" />
              <span>
                <strong>AMOS Governance Rail:</strong> Auto-send is permanently disabled. Approving a draft logs an immutable SHA-256 audit receipt.
              </span>
            </div>

            <div className="flex-1 space-y-3 p-5">
              {visibleNudges.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-xs text-slate-500">
                  {queueFilter === "pending"
                    ? "No pending nudges in queue. Click 'Draft Nudge' on any officer row to queue a reminder."
                    : "No processed nudges recorded yet for this agency."}
                </div>
              ) : (
                visibleNudges.map((nudge) => {
                  const isExpanded = expandedNudgeId === nudge.id;
                  const isBusy = busyId === `nudge-${nudge.id}`;
                  return (
                    <div
                      key={nudge.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/75 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-white">
                              {nudge.officerRank} {nudge.officerName}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              PID #{nudge.officerPid}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                nudge.source === "mcp"
                                  ? "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              {nudge.source === "mcp" ? "MCP Agent Draft" : "Coordinator Draft"}
                            </span>
                            {nudge.wasEdited && (
                              <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-300 ring-1 ring-indigo-500/35">
                                Coordinator Edited
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs font-medium text-indigo-200">{nudge.subject}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            To: {nudge.officerEmail} · Drafted by {nudge.draftedBy}
                          </p>
                        </div>

                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            nudge.status === "pending_approval"
                              ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/30"
                              : nudge.status === "approved_sent"
                                ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                                : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {nudge.status === "pending_approval"
                            ? "Pending Approval"
                            : nudge.status === "approved_sent"
                              ? "Approved & Sent"
                              : "Dismissed"}
                        </span>
                      </div>

                      {editingNudgeId === nudge.id && nudge.status === "pending_approval" ? (
                        <div className="mt-3 space-y-2.5 rounded-xl border border-indigo-500/30 bg-slate-900/90 p-3">
                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                              Edit Email Subject
                            </label>
                            <input
                              type="text"
                              value={editSubject}
                              onChange={(e) => setEditSubject(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                              Edit Email Body
                            </label>
                            <textarea
                              rows={6}
                              value={editBody}
                              onChange={(e) => setEditBody(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs leading-relaxed text-white focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Coordinator Rationale (Optional)
                            </label>
                            <input
                              type="text"
                              value={editRationale}
                              onChange={(e) => setEditRationale(e.target.value)}
                              placeholder="Note why subject/body was refined before dispatch"
                              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleNudgeDecision(nudge.id, "approve", {
                                  editedPayload: { subject: editSubject, body: editBody },
                                  rationale: editRationale,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              Save Edits &amp; Approve
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setEditingNudgeId(null)}
                              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => setExpandedNudgeId(isExpanded ? null : nudge.id)}
                            className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                          >
                            {isExpanded ? "Hide email body" : "Inspect drafted email body"}
                          </button>
                          {isExpanded && (
                            <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-900 p-3 font-sans text-xs leading-relaxed text-slate-300">
                              {nudge.body}
                            </pre>
                          )}
                        </div>
                      )}

                      {nudge.status === "pending_approval" && editingNudgeId !== nudge.id ? (
                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleNudgeDecision(nudge.id, "approve")}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            Approve &amp; Send
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => beginEditNudge(nudge)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/20 disabled:opacity-60"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit before Approve
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleNudgeDecision(nudge.id, "reject")}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-60"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Dismiss
                          </button>
                        </div>
                      ) : nudge.status !== "pending_approval" ? (
                        <div className="mt-3 border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-400">
                          {nudge.status === "approved_sent" ? (
                            <span>
                              Approved by <strong className="text-slate-200">{nudge.approvedBy}</strong>{" "}
                              · Delivery ref{" "}
                              <code className="text-emerald-300">{nudge.deliveryReference}</code>
                            </span>
                          ) : (
                            <span>
                              Dismissed by <strong className="text-slate-200">{nudge.rejectedBy}</strong>
                            </span>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Immutable Audit Receipt Log */}
          <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/75 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-white">Immutable Audit Receipt Log</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  SHA-256 sealed log of every binder export, course verification, and approved nudge.
                </p>
              </div>
              <ScrollText className="h-5 w-5 text-slate-500" />
            </div>

            <div className="flex-1 divide-y divide-slate-800/80 overflow-y-auto px-5 py-2">
              {receipts.map((rcpt) => (
                <div key={rcpt.id} className="py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-300 uppercase">
                      {rcpt.action.replace(/_/g, " ")}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {new Date(rcpt.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{rcpt.summary}</p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-slate-500">
                    <span>
                      Actor: {rcpt.actor} ({rcpt.source.toUpperCase()})
                    </span>
                    <span className="text-emerald-400/80">sha256:{rcpt.sha256.slice(0, 12)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Draft Nudge Quick Modal */}
      {draftTargetOfficer && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-white">
              Draft Officer Compliance Nudge
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Recipient:{" "}
              <strong className="text-slate-200">
                {draftTargetOfficer.rank} {draftTargetOfficer.name}
              </strong>{" "}
              (PID #{draftTargetOfficer.pid} · {draftTargetOfficer.email})
            </p>

            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Current TCOLE Hours:</span>
                <span className="font-mono font-semibold text-white">
                  {draftTargetOfficer.cycleHoursCompleted} / {draftTargetOfficer.cycleHoursRequired}{" "}
                  hrs ({draftTargetOfficer.missingHours} missing)
                </span>
              </div>
              <div className="mt-1.5 text-slate-400">
                Missing Mandated Courses:{" "}
                <span className="text-amber-200">
                  {draftTargetOfficer.missingMandatedCourses.length > 0
                    ? draftTargetOfficer.missingMandatedCourses
                        .map((c) => `${c.code} ${c.title}`)
                        .join(", ")
                    : "None — all 5 mandated courses complete"}
                </span>
              </div>
            </div>

            <label className="mt-4 block text-xs font-medium text-slate-300">
              Optional Coordinator Instructions
              <textarea
                rows={3}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="e.g. Please complete TCOLE #3188 before next Tuesday's shift briefing."
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <p className="mt-3 text-[11px] text-slate-400">
              This draft will be parked in <strong>Pending Approval</strong> in the Training Coordinator Approval Queue. No email is ever sent automatically.
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraftTargetOfficer(null)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === `draft-${draftTargetOfficer.id}`}
                onClick={() => void handleDraftNudgeSubmit(draftTargetOfficer, customNote)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
              >
                {busyId === `draft-${draftTargetOfficer.id}` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mail className="h-3.5 w-3.5" />
                )}
                Queue Draft for Approval
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1-Click Inspection Binder Modal */}
      {activeBinder && (
        <InspectionBinderModal binder={activeBinder} onClose={() => setActiveBinder(null)} />
      )}

      {/* Footer */}
      <footer className="no-print mt-12 border-t border-slate-800/80 bg-slate-950/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-400 sm:px-6">
          <div>
            <span className="font-semibold text-slate-200">
              Chief &amp; Training Coordinator Audit Pack
            </span>{" "}
            (<span className="font-mono text-indigo-300">nuvola-audit-pack</span>) · Built for
            Nuvola Academy &amp; AMOS Labs
          </div>
          <nav className="flex flex-wrap items-center gap-4">
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="hover:text-indigo-300"
            >
              Nuvola Add-ons
            </a>
            <a href="/.well-known/agent.json" className="hover:text-indigo-300">
              /.well-known/agent.json
            </a>
            <a href="/llms.txt" className="hover:text-indigo-300">
              /llms.txt
            </a>
            <a href="/agent-context.md" className="hover:text-indigo-300">
              /agent-context.md
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
