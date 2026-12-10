"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Filter,
  Gavel,
  Lock,
  Plus,
  Printer,
  Radio,
  Scale,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import type {
  AttendanceRecord,
  AuditReceipt,
  BriefingTopic,
  RollCallBriefing,
} from "../lib/briefings/store.ts";

export interface SupervisorContext {
  authenticated: boolean;
  mode: "authenticated" | "sandbox";
  user_name: string;
  user_email: string;
  corporation_name: string;
  membership: string;
  granted_scopes: string[];
}

interface InlineBriefingEditState {
  title: string;
  summary: string;
  talkingPointsText: string;
  supervisorPrompt: string;
  fieldTakeaway: string;
  rationale: string;
}

export interface StoreStats {
  totalBriefings: number;
  approvedCount: number;
  pendingApprovalCount: number;
  totalAttendance: number;
  passRate: number;
  totalReceipts: number;
}

interface RollCallWorkspaceProps {
  initialSupervisor: SupervisorContext;
  initialBriefings: RollCallBriefing[];
  initialAttendance: AttendanceRecord[];
  initialReceipts: AuditReceipt[];
  initialStats: StoreStats;
}

const TOPIC_META: Record<
  BriefingTopic,
  { label: string; badgeClass: string; shortLabel: string }
> = {
  legislative_update: {
    label: "Legislative Update",
    shortLabel: "Legislative",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  use_of_force: {
    label: "Use of Force",
    shortLabel: "Use of Force",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
  search_seizure: {
    label: "Search & Seizure",
    shortLabel: "Search & Seizure",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  crisis_intervention: {
    label: "Crisis Intervention",
    shortLabel: "CIT / Crisis",
    badgeClass: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  },
  de_escalation: {
    label: "De-Escalation & BWC",
    shortLabel: "De-Escalation",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  officer_wellness: {
    label: "Officer Wellness",
    shortLabel: "Wellness",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  },
};

const SHIFTS = [
  "Alpha Shift (0600-1400)",
  "Bravo Shift (1400-2200)",
  "Charlie Shift (2200-0600)",
  "Traffic & Specialized Unit",
];

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "UTC",
    }) + " UTC";
  } catch {
    return iso;
  }
}

export default function RollCallWorkspace({
  initialSupervisor,
  initialBriefings,
  initialAttendance,
  initialReceipts,
  initialStats,
}: RollCallWorkspaceProps) {
  const [briefings, setBriefings] = useState<RollCallBriefing[]>(initialBriefings);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(initialAttendance);
  const [receipts, setReceipts] = useState<AuditReceipt[]>(initialReceipts);
  const [stats, setStats] = useState<StoreStats>(initialStats);

  const [selectedTopic, setSelectedTopic] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"library" | "approvals">("library");
  const [selectedBriefingId, setSelectedBriefingId] = useState<string>(
    initialBriefings.find((b) => b.status === "approved")?.id ?? initialBriefings[0]?.id ?? ""
  );

  // Generator modal state
  const [showGenerator, setShowGenerator] = useState(false);
  const [genTopic, setGenTopic] = useState<BriefingTopic>("legislative_update");
  const [genFocusArea, setGenFocusArea] = useState("");
  const [genTitle, setGenTitle] = useState("");
  const [genJurisdiction, setGenJurisdiction] = useState("Texas / TCOLE");
  const [genStatutoryFocus, setGenStatutoryFocus] = useState("");
  const [genSubmitting, setGenSubmitting] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Sign-off & 3-question quiz state
  const [badgeNumber, setBadgeNumber] = useState("");
  const [officerName, setOfficerName] = useState("");
  const [shiftName, setShiftName] = useState(SHIFTS[0]);
  const [squad, setSquad] = useState("Sector 2 Patrol");
  const [quizAnswers, setQuizAnswers] = useState<[number | null, number | null, number | null]>([
    null,
    null,
    null,
  ]);
  const [signOffSubmitting, setSignOffSubmitting] = useState(false);
  const [signOffError, setSignOffError] = useState<string | null>(null);
  const [lastSignOffResult, setLastSignOffResult] = useState<{
    record: AttendanceRecord;
    receiptId: string;
    questionResults: Array<{
      questionId: string;
      selectedIndex: number;
      correctIndex: number;
      correct: boolean;
      rationale: string;
    }>;
  } | null>(null);

  // Toast / status banner
  const [toast, setToast] = useState<{ title: string; detail: string; receiptId?: string } | null>(
    null
  );
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [inlineEdits, setInlineEdits] = useState<Record<string, InlineBriefingEditState>>({});

  useEffect(() => {
    if (initialSupervisor.mode === "sandbox") {
      void fetch("/api/nuvola/session", { cache: "no-store" }).catch(() => undefined);
    }
  }, [initialSupervisor.mode]);

  function openInlineEditor(briefing: RollCallBriefing) {
    setInlineEdits((prev) => ({
      ...prev,
      [briefing.id]: prev[briefing.id] ?? {
        title: briefing.title,
        summary: briefing.summary,
        talkingPointsText: briefing.talkingPoints.join("\n"),
        supervisorPrompt: briefing.supervisorPrompt,
        fieldTakeaway: briefing.fieldTakeaway,
        rationale: "",
      },
    }));
    setEditingDraftId(briefing.id);
    setActiveTab("approvals");
  }

  const filteredBriefings = useMemo(() => {
    return briefings.filter((b) => {
      if (b.status === "archived") return false;
      if (selectedTopic !== "all" && b.topic !== selectedTopic) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${b.code} ${b.title} ${b.tcoleCourseCode} ${b.summary} ${b.statutoryCitations.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [briefings, selectedTopic, searchQuery]);

  const pendingBriefings = useMemo(
    () => briefings.filter((b) => b.status === "pending_approval"),
    [briefings]
  );

  const activeBriefing = useMemo(
    () => briefings.find((b) => b.id === selectedBriefingId) ?? filteredBriefings[0] ?? briefings[0],
    [briefings, selectedBriefingId, filteredBriefings]
  );

  const activeBriefingAttendance = useMemo(
    () => attendance.filter((a) => a.briefingId === activeBriefing?.id),
    [attendance, activeBriefing?.id]
  );

  async function refreshAll() {
    const res = await fetch("/api/briefings", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      briefings: RollCallBriefing[];
      attendance: AttendanceRecord[];
      receipts: AuditReceipt[];
      stats: StoreStats;
    };
    setBriefings(data.briefings);
    setAttendance(data.attendance);
    setReceipts(data.receipts);
    setStats(data.stats);
  }

  function handleSelectBriefing(id: string) {
    setSelectedBriefingId(id);
    setQuizAnswers([null, null, null]);
    setLastSignOffResult(null);
    setSignOffError(null);
    setActiveTab("library");
  }

  async function handleGenerateBriefing(e: React.FormEvent) {
    e.preventDefault();
    setGenError(null);
    if (!genFocusArea.trim()) {
      setGenError("Enter a focus area or policy topic to generate a 5-minute roll-call briefing.");
      return;
    }

    setGenSubmitting(true);
    try {
      const res = await fetch("/api/briefings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: genTopic,
          focusArea: genFocusArea.trim(),
          title: genTitle.trim() || undefined,
          jurisdiction: genJurisdiction.trim() || "Texas / TCOLE",
          statutoryFocus: genStatutoryFocus.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        briefing?: RollCallBriefing;
        receipt?: AuditReceipt;
      };

      if (!res.ok || !data.briefing) {
        setGenError(data.error ?? "Failed to generate shift briefing.");
        return;
      }

      await refreshAll();
      setSelectedBriefingId(data.briefing.id);
      setActiveTab("approvals");
      setShowGenerator(false);
      setGenFocusArea("");
      setGenTitle("");
      setGenStatutoryFocus("");
      setToast({
        title: "Briefing Parked in Supervisor Approval Queue",
        detail: `${data.briefing.code} · "${data.briefing.title}" requires Sergeant approval prior to shift release.`,
        receiptId: data.receipt?.id,
      });
    } catch {
      setGenError("Network error generating briefing.");
    } finally {
      setGenSubmitting(false);
    }
  }

  async function handleReviewBriefing(
    briefingId: string,
    action: "approve" | "reject",
    useInlineEdits = false
  ) {
    setReviewingId(briefingId);
    try {
      const editState = useInlineEdits ? inlineEdits[briefingId] : undefined;
      const requestBody: Record<string, unknown> = { action };
      if (editState) {
        const parsedPoints = editState.talkingPointsText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        requestBody.editedPayload = {
          title: editState.title.trim(),
          summary: editState.summary.trim(),
          talkingPoints: parsedPoints,
          supervisorPrompt: editState.supervisorPrompt.trim(),
          fieldTakeaway: editState.fieldTakeaway.trim(),
        };
        if (editState.rationale.trim()) {
          requestBody.rationale = editState.rationale.trim();
        }
      }

      const res = await fetch(`/api/briefings/${encodeURIComponent(briefingId)}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        briefing?: RollCallBriefing;
        receipt?: AuditReceipt;
        wasEdited?: boolean;
      };
      if (res.ok && data.briefing) {
        await refreshAll();
        setEditingDraftId((prev) => (prev === briefingId ? null : prev));
        if (action === "approve") {
          setSelectedBriefingId(data.briefing.id);
        }
        setToast({
          title:
            action === "approve"
              ? data.wasEdited
                ? "Edited & Approved for Patrol Roll Call (Preference Pair Saved)"
                : "Approved for Patrol Roll Call"
              : "Draft Briefing Archived",
          detail: `${data.briefing.code} · ${data.briefing.title}`,
          receiptId: data.receipt?.id,
        });
      }
    } finally {
      setReviewingId(null);
    }
  }

  async function handleSignOffSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBriefing) return;
    setSignOffError(null);

    if (!badgeNumber.trim() || !officerName.trim()) {
      setSignOffError("Enter both Officer Badge # and Full Name to record roll-call sign-off.");
      return;
    }
    if (quizAnswers.some((a) => a === null)) {
      setSignOffError("Answer all 3 shift verification questions before signing off.");
      return;
    }

    setSignOffSubmitting(true);
    try {
      const res = await fetch("/api/briefings/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefingId: activeBriefing.id,
          badgeNumber: badgeNumber.trim(),
          officerName: officerName.trim(),
          shiftName,
          squad: squad.trim() || "Patrol Division",
          answers: quizAnswers as [number, number, number],
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        record?: AttendanceRecord;
        receipt?: AuditReceipt;
        questionResults?: Array<{
          questionId: string;
          selectedIndex: number;
          correctIndex: number;
          correct: boolean;
          rationale: string;
        }>;
      };

      if (!res.ok || !data.record || !data.receipt) {
        setSignOffError(data.error ?? "Unable to record shift attendance.");
        return;
      }

      await refreshAll();
      setLastSignOffResult({
        record: data.record,
        receiptId: data.receipt.id,
        questionResults: data.questionResults ?? [],
      });
      setBadgeNumber("");
      setOfficerName("");
      setQuizAnswers([null, null, null]);
      setToast({
        title: `Shift Sign-Off Logged (${data.record.quizScore}/${data.record.quizTotal})`,
        detail: `Badge #${data.record.badgeNumber} (${data.record.officerName}) recorded on ${data.record.shiftName}.`,
        receiptId: data.receipt.id,
      });
    } catch {
      setSignOffError("Network error saving shift sign-off.");
    } finally {
      setSignOffSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* Top Nuvola SSO / Demo Supervisor Banner */}
      <div
        className={`no-print border-b px-4 py-2.5 text-xs sm:text-sm ${
          initialSupervisor.authenticated
            ? "border-emerald-500/25 bg-emerald-950/40 text-emerald-100"
            : "border-amber-500/30 bg-amber-950/35 text-amber-100"
        }`}
      >
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {initialSupervisor.authenticated ? (
              <>
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="font-semibold text-emerald-200">
                  Verified Nuvola Academy SSO
                </span>
                <span className="text-emerald-200/80">
                  · {initialSupervisor.user_name} ({initialSupervisor.corporation_name})
                </span>
                <span className="hidden md:inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  Scopes: {initialSupervisor.granted_scopes.join(", ")}
                </span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="font-semibold text-amber-200">
                  Preview / Demo Supervisor Mode
                </span>
                <span className="text-amber-100/80">
                  · Exploring sample TCOLE roll-call briefings as{" "}
                  <strong>{initialSupervisor.user_name}</strong>. Launch from Nuvola Academy for
                  live agency SSO &amp; MCP tool sync.
                </span>
              </>
            )}
          </div>
          <a
            href="https://classen.nuvolaacademy.com/addons"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-indigo-300 hover:text-indigo-200 transition"
          >
            Nuvola Academy Add-ons
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Header */}
      <header className="no-print border-b border-slate-800/80 bg-slate-900/60 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-lg shadow-indigo-500/20">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                  Roll-Call Briefing &amp; Shift Training Generator
                </h1>
                <span className="rounded-full bg-indigo-500/15 border border-indigo-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-300">
                  Nuvola Add-on · 5-Min Cards
                </span>
                {initialSupervisor.mode === "authenticated" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Nuvola SSO · Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    Live Sandbox · Isolated Session
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-400">
                Patrol Sergeant &amp; FTO briefing scripts, TCOLE statutory refreshers, 3-question
                shift sign-offs &amp; printable rosters ·{" "}
                <span className="text-slate-300 font-medium">
                  $29/mo supervisor · $79/mo department
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-1">
              <button
                type="button"
                onClick={() => setActiveTab("library")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                  activeTab === "library"
                    ? "bg-indigo-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Briefing Deck
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("approvals")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                  activeTab === "approvals"
                    ? "bg-indigo-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Approval Queue
                {stats.pendingApprovalCount > 0 && (
                  <span className="ml-0.5 rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-slate-950">
                    {stats.pendingApprovalCount}
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
            >
              <Printer className="h-4 w-4 text-slate-300" />
              Print Card
            </button>

            <button
              type="button"
              onClick={() => setShowGenerator(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 shadow-lg shadow-indigo-600/20 transition"
            >
              <Plus className="h-4 w-4" />
              Generate New Briefing
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 space-y-6">
        {/* Toast Confirmation */}
        {toast && (
          <div className="no-print rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-4 py-3 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-emerald-200">{toast.title}</p>
                <p className="text-xs text-emerald-100/80">{toast.detail}</p>
                {toast.receiptId && (
                  <p className="mt-1 text-[11px] font-mono text-emerald-300/90">
                    Audit Receipt: {toast.receiptId}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-emerald-300/70 hover:text-emerald-100"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* KPI Strip */}
        <section className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
              <span>Approved Roll-Call Cards</span>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{stats.approvedCount}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">Ready for 5-min shift delivery</p>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab("approvals")}
            className="text-left rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 hover:border-amber-500/40 transition"
          >
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
              <span>Pending Sergeant Approval</span>
              <Clock className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-300">{stats.pendingApprovalCount}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              AI/MCP drafts gated before squad release
            </p>
          </button>

          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
              <span>Shift Sign-Offs Logged</span>
              <Users className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{stats.totalAttendance}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">Verified officer badge completions</p>
          </div>

          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
              <span>3-Question Quiz Pass Rate</span>
              <Award className="h-4 w-4 text-cyan-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-cyan-300">{stats.passRate}%</p>
            <p className="mt-0.5 text-[11px] text-slate-400">Minimum 2/3 required for credit</p>
          </div>
        </section>

        {activeTab === "library" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Shift Briefing Library */}
            <aside className="no-print lg:col-span-4 space-y-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Filter className="h-4 w-4 text-indigo-400" />
                    Shift Briefing Library
                  </h2>
                  <span className="text-xs text-slate-400">{filteredBriefings.length} cards</span>
                </div>

                {/* Search */}
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search statute, TCOLE code, topic..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950/80 pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Topic Filter Pills */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedTopic("all")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                      selectedTopic === "all"
                        ? "bg-indigo-600 border-indigo-500 text-white"
                        : "bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    All Topics
                  </button>
                  {(Object.keys(TOPIC_META) as BriefingTopic[]).map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setSelectedTopic(topic)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                        selectedTopic === topic
                          ? "bg-indigo-600 border-indigo-500 text-white"
                          : "bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {TOPIC_META[topic].shortLabel}
                    </button>
                  ))}
                </div>

                {/* Briefing List */}
                <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-0.5">
                  {filteredBriefings.map((briefing) => {
                    const isSelected = activeBriefing?.id === briefing.id;
                    const meta = TOPIC_META[briefing.topic];
                    const signOffCount = attendance.filter(
                      (a) => a.briefingId === briefing.id
                    ).length;

                    return (
                      <button
                        key={briefing.id}
                        type="button"
                        onClick={() => handleSelectBriefing(briefing.id)}
                        className={`w-full text-left rounded-xl border p-3.5 transition ${
                          isSelected
                            ? "border-indigo-500/70 bg-indigo-500/10 shadow-md shadow-indigo-950/50"
                            : "border-slate-800/90 bg-slate-950/50 hover:border-slate-700 hover:bg-slate-900/90"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-[11px] font-mono font-semibold text-slate-400">
                            {briefing.code} · {briefing.tcoleCourseCode}
                          </span>
                          {briefing.status === "approved" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Approved
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                              <Clock className="h-3 w-3" />
                              Pending Approval
                            </span>
                          )}
                        </div>

                        <p className="text-sm font-semibold text-white leading-snug">
                          {briefing.title}
                        </p>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-[11px] text-slate-400 flex items-center gap-1">
                            <UserCheck className="h-3 w-3 text-slate-500" />
                            {signOffCount} signed
                          </span>
                        </div>
                      </button>
                    );
                  })}

                  {filteredBriefings.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                      No roll-call briefings match this filter. Click{" "}
                      <button
                        type="button"
                        onClick={() => setShowGenerator(true)}
                        className="text-indigo-400 font-semibold hover:underline"
                      >
                        Generate New Briefing
                      </button>{" "}
                      to draft one.
                    </div>
                  )}
                </div>
              </div>
            </aside>

            {/* Right Column: Printable 5-Minute Roll-Call Card + 3-Question Sign-Off + Roster */}
            <section className="lg:col-span-8 space-y-6">
              {activeBriefing && (
                <>
                  {/* Printable 5-Minute Supervisor Roll-Call Card */}
                  <article className="print-card rounded-2xl border border-slate-800 bg-slate-900/75 overflow-hidden shadow-xl">
                    {/* Card Header */}
                    <div className="border-b border-slate-800 bg-slate-900/90 p-5 sm:p-6">
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-xs font-mono font-bold text-indigo-300">
                            {activeBriefing.code}
                          </span>
                          <span
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${TOPIC_META[activeBriefing.topic].badgeClass}`}
                          >
                            {TOPIC_META[activeBriefing.topic].label}
                          </span>
                          <span className="rounded-lg bg-slate-800/80 border border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-200">
                            {activeBriefing.tcoleCourseCode} · {activeBriefing.durationMinutes} Min
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {activeBriefing.status === "pending_approval" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openInlineEditor(activeBriefing)}
                                className="no-print inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 transition"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit Before Approve
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === activeBriefing.id}
                                onClick={() => handleReviewBriefing(activeBriefing.id, "approve")}
                                className="no-print inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 transition disabled:opacity-50"
                              >
                                <ShieldCheck className="h-4 w-4" />
                                Approve for Roll Call
                              </button>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approved · {activeBriefing.approvedBy ?? "Supervisor"}
                              {activeBriefing.wasEdited ? " (Edited)" : ""}
                            </span>
                          )}
                        </div>
                      </div>

                      <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                        {activeBriefing.title}
                      </h2>
                      <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                        {activeBriefing.summary}
                      </p>

                      {/* 5-Minute Pacing Bar */}
                      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                          <p className="font-mono text-indigo-400 font-semibold">0:00 – 2:30</p>
                          <p className="text-slate-300">Supervisor Talking Points</p>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                          <p className="font-mono text-indigo-400 font-semibold">2:30 – 3:30</p>
                          <p className="text-slate-300">Statutes &amp; Case Law</p>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                          <p className="font-mono text-indigo-400 font-semibold">3:30 – 4:30</p>
                          <p className="text-slate-300">60-Sec Squad Scenario</p>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                          <p className="font-mono text-indigo-400 font-semibold">4:30 – 5:00</p>
                          <p className="text-slate-300">3-Q Quiz &amp; Sign-Off</p>
                        </div>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-5 sm:p-6 space-y-5">
                      {/* Supervisor Talking Points */}
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2.5 flex items-center gap-1.5">
                          <Radio className="h-4 w-4" />
                          Supervisor Roll-Call Talking Points
                        </h3>
                        <ul className="space-y-2.5">
                          {activeBriefing.talkingPoints.map((point, i) => (
                            <li
                              key={i}
                              className="flex items-start gap-3 text-sm text-slate-200 leading-relaxed"
                            >
                              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 border border-indigo-500/30 text-[11px] font-bold text-indigo-300">
                                {i + 1}
                              </span>
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Statutory & Case-Law Citations */}
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-2.5 flex items-center gap-1.5">
                          <Scale className="h-4 w-4" />
                          Statutory &amp; Policy Authority
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {activeBriefing.statutoryCitations.map((citation, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-xs font-medium text-slate-200"
                            >
                              <Gavel className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                              {citation}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* 60-Second Roll-Call Discussion Prompt */}
                      <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-4">
                        <p className="text-xs font-bold uppercase tracking-wider text-indigo-300 mb-1">
                          Supervisor 60-Second Roll-Call Scenario Prompt
                        </p>
                        <p className="text-sm text-slate-100 leading-relaxed">
                          {activeBriefing.supervisorPrompt}
                        </p>
                      </div>

                      {/* Field Takeaway */}
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 px-4 py-3 flex items-start gap-3">
                        <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                            Shift Directive / Field Takeaway
                          </p>
                          <p className="text-sm font-semibold text-white">
                            {activeBriefing.fieldTakeaway}
                          </p>
                        </div>
                      </div>

                      {/* Print-only sign-off lines for physical clipboard use */}
                      <div className="hidden print-only pt-4 border-t border-slate-300">
                        <h3 className="text-xs font-bold uppercase mb-2">
                          Printable Roll-Call Shift Attendance Roster ({activeBriefing.code})
                        </h3>
                        <table className="w-full text-xs border-collapse border border-slate-400">
                          <thead>
                            <tr>
                              <th className="border border-slate-400 p-1.5 text-left">Badge #</th>
                              <th className="border border-slate-400 p-1.5 text-left">
                                Officer Name
                              </th>
                              <th className="border border-slate-400 p-1.5 text-left">Shift</th>
                              <th className="border border-slate-400 p-1.5 text-left">
                                Quiz Score
                              </th>
                              <th className="border border-slate-400 p-1.5 text-left">
                                Initials / Receipt
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeBriefingAttendance.map((r) => (
                              <tr key={r.id}>
                                <td className="border border-slate-400 p-1.5">#{r.badgeNumber}</td>
                                <td className="border border-slate-400 p-1.5">{r.officerName}</td>
                                <td className="border border-slate-400 p-1.5">{r.shiftName}</td>
                                <td className="border border-slate-400 p-1.5">
                                  {r.quizScore}/{r.quizTotal} ({r.passed ? "PASS" : "REM"})
                                </td>
                                <td className="border border-slate-400 p-1.5 font-mono">
                                  {r.receiptId}
                                </td>
                              </tr>
                            ))}
                            {[1, 2, 3].map((row) => (
                              <tr key={`blank-${row}`}>
                                <td className="border border-slate-400 p-3">&nbsp;</td>
                                <td className="border border-slate-400 p-3">&nbsp;</td>
                                <td className="border border-slate-400 p-3">&nbsp;</td>
                                <td className="border border-slate-400 p-3">___ / 3</td>
                                <td className="border border-slate-400 p-3">&nbsp;</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </article>

                  {/* Interactive 3-Question Shift Sign-Off Form */}
                  <div className="no-print rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-white flex items-center gap-2">
                          <ClipboardCheck className="h-5 w-5 text-indigo-400" />
                          Officer Shift Sign-Off &amp; 3-Question Check
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Log attendance + comprehension credit for{" "}
                          <span className="text-slate-200 font-semibold">
                            {activeBriefing.code}
                          </span>{" "}
                          (2/3 passing threshold).
                        </p>
                      </div>
                      {activeBriefing.status === "pending_approval" && (
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-xs font-semibold text-amber-300">
                          <Lock className="h-3.5 w-3.5" />
                          Draft Preview — Approve before shift rollout
                        </span>
                      )}
                    </div>

                    <form onSubmit={handleSignOffSubmit} className="space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            Badge #
                          </label>
                          <input
                            type="text"
                            value={badgeNumber}
                            onChange={(e) => setBadgeNumber(e.target.value)}
                            placeholder="e.g. 4615"
                            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            Officer Name
                          </label>
                          <input
                            type="text"
                            value={officerName}
                            onChange={(e) => setOfficerName(e.target.value)}
                            placeholder="Ofc. Taylor Morgan"
                            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            Shift
                          </label>
                          <select
                            value={shiftName}
                            onChange={(e) => setShiftName(e.target.value)}
                            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                          >
                            {SHIFTS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            Squad / Sector
                          </label>
                          <input
                            type="text"
                            value={squad}
                            onChange={(e) => setSquad(e.target.value)}
                            placeholder="Sector 2 Patrol"
                            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* 3 Quiz Questions */}
                      <div className="space-y-4">
                        {activeBriefing.quiz.map((question, qIndex) => (
                          <div
                            key={question.id}
                            className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2.5"
                          >
                            <p className="text-sm font-semibold text-white">
                              <span className="text-indigo-400 mr-1.5">Q{qIndex + 1}.</span>
                              {question.prompt}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {question.options.map((option, optIdx) => {
                                const selected = quizAnswers[qIndex] === optIdx;
                                return (
                                  <button
                                    key={optIdx}
                                    type="button"
                                    onClick={() => {
                                      const next: [number | null, number | null, number | null] = [
                                        ...quizAnswers,
                                      ];
                                      next[qIndex] = optIdx;
                                      setQuizAnswers(next);
                                    }}
                                    className={`text-left rounded-lg border px-3 py-2 text-xs transition flex items-start gap-2 ${
                                      selected
                                        ? "border-indigo-500 bg-indigo-500/20 text-white font-semibold"
                                        : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white"
                                    }`}
                                  >
                                    <span
                                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                                        selected
                                          ? "border-indigo-400 bg-indigo-500 text-white"
                                          : "border-slate-600 text-slate-400"
                                      }`}
                                    >
                                      {String.fromCharCode(65 + optIdx)}
                                    </span>
                                    <span>{option}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>

                      {signOffError && (
                        <p className="text-xs font-medium text-rose-400 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                          {signOffError}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-slate-400">
                          Submitting writes an immutable shift attendance receipt and updates the
                          downloadable TCOLE roster.
                        </p>
                        <button
                          type="submit"
                          disabled={signOffSubmitting}
                          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 shadow-lg shadow-emerald-600/20 transition disabled:opacity-50"
                        >
                          <UserCheck className="h-4 w-4" />
                          {signOffSubmitting ? "Recording Sign-Off..." : "Record Officer Sign-Off"}
                        </button>
                      </div>
                    </form>

                    {/* Graded Quiz Feedback */}
                    {lastSignOffResult &&
                      lastSignOffResult.record.briefingId === activeBriefing.id && (
                        <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-bold text-white">
                              Sign-Off Verified: {lastSignOffResult.record.officerName} (#
                              {lastSignOffResult.record.badgeNumber}) —{" "}
                              <span
                                className={
                                  lastSignOffResult.record.passed
                                    ? "text-emerald-400"
                                    : "text-amber-400"
                                }
                              >
                                {lastSignOffResult.record.quizScore}/
                                {lastSignOffResult.record.quizTotal}{" "}
                                {lastSignOffResult.record.passed ? "PASSED" : "NEEDS REMEDIATION"}
                              </span>
                            </p>
                            <span className="font-mono text-[11px] text-indigo-300">
                              Receipt: {lastSignOffResult.receiptId}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {lastSignOffResult.questionResults.map((qr, idx) => (
                              <div
                                key={qr.questionId}
                                className="text-xs text-slate-300 flex items-start gap-2"
                              >
                                {qr.correct ? (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                                ) : (
                                  <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                                )}
                                <span>
                                  <strong className="text-slate-100">Q{idx + 1}:</strong>{" "}
                                  {qr.rationale}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>

                  {/* Downloadable Attendance Roster */}
                  <div className="no-print rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-white flex items-center gap-2">
                          <Users className="h-5 w-5 text-cyan-400" />
                          Shift Attendance Roster ({activeBriefing.code})
                        </h3>
                        <p className="text-xs text-slate-400">
                          {activeBriefingAttendance.length} officer(s) signed off for this
                          5-minute briefing
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`/api/briefings/attendance?briefingId=${encodeURIComponent(
                            activeBriefing.id
                          )}&format=csv`}
                          download
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                          Export CSV
                        </a>
                        <a
                          href={`/api/briefings/attendance?briefingId=${encodeURIComponent(
                            activeBriefing.id
                          )}&format=markdown`}
                          download
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
                        >
                          <FileText className="h-3.5 w-3.5 text-indigo-400" />
                          Export Markdown
                        </a>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
                        >
                          <Download className="h-3.5 w-3.5 text-cyan-400" />
                          Print Roster
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-950/90 text-slate-400 uppercase text-[11px]">
                          <tr>
                            <th className="px-3.5 py-2.5">Badge #</th>
                            <th className="px-3.5 py-2.5">Officer</th>
                            <th className="px-3.5 py-2.5">Shift / Squad</th>
                            <th className="px-3.5 py-2.5">Quiz</th>
                            <th className="px-3.5 py-2.5">Signed At</th>
                            <th className="px-3.5 py-2.5">Receipt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {activeBriefingAttendance.map((record) => (
                            <tr key={record.id} className="hover:bg-slate-800/30">
                              <td className="px-3.5 py-2.5 font-mono font-semibold text-indigo-300">
                                #{record.badgeNumber}
                              </td>
                              <td className="px-3.5 py-2.5 font-medium text-white">
                                {record.officerName}
                              </td>
                              <td className="px-3.5 py-2.5 text-slate-300">
                                <div>{record.shiftName}</div>
                                <div className="text-[11px] text-slate-500">{record.squad}</div>
                              </td>
                              <td className="px-3.5 py-2.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    record.passed
                                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                      : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                  }`}
                                >
                                  {record.quizScore}/{record.quizTotal}{" "}
                                  {record.passed ? "PASS" : "REM"}
                                </span>
                              </td>
                              <td className="px-3.5 py-2.5 text-slate-400 whitespace-nowrap">
                                {formatTimestamp(record.signedAt)}
                              </td>
                              <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-400">
                                {record.receiptId}
                              </td>
                            </tr>
                          ))}
                          {activeBriefingAttendance.length === 0 && (
                            <tr>
                              <td
                                colSpan={6}
                                className="px-4 py-6 text-center text-slate-500"
                              >
                                No officers signed off for {activeBriefing.code} yet. Use the
                                3-question check form above to log your first shift completion.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        ) : (
          /* Supervisor Approval Queue & AMOS Receipt Log View */
          <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 cols: Pending Supervisor Approval Queue */}
            <section className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-amber-400" />
                    Supervisor Approval Queue
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    AMOS Governance Rail: AI &amp; MCP-generated roll-call briefings remain parked
                    in <code className="text-amber-300">pending_approval</code> until a Sergeant or
                    Training Coordinator verifies statutory accuracy.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGenerator(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 transition"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Draft Briefing
                </button>
              </div>

              {pendingBriefings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-8 text-center space-y-2">
                  <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
                  <p className="text-sm font-semibold text-white">Approval Queue Clear</p>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    All generated briefings have been reviewed by a Sergeant or Training
                    Coordinator. Generate a new 5-minute briefing to test the approval gate.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {pendingBriefings.map((briefing) => {
                    const meta = TOPIC_META[briefing.topic];
                    const isEditing = editingDraftId === briefing.id;
                    const editForm = inlineEdits[briefing.id];
                    return (
                      <div
                        key={briefing.id}
                        className="rounded-xl border border-amber-500/30 bg-slate-950/70 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-amber-300">
                              {briefing.code}
                            </span>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {briefing.tcoleCourseCode} · Source: {briefing.source}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            Drafted {formatTimestamp(briefing.createdAt)}
                          </span>
                        </div>

                        {isEditing && editForm ? (
                          <div className="rounded-xl border border-indigo-500/40 bg-slate-900/90 p-3.5 space-y-3">
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                                Edit Before Approve · Preserves (initial_draft, final_output) Pair
                              </p>
                              <button
                                type="button"
                                onClick={() => setEditingDraftId(null)}
                                className="text-xs text-slate-400 hover:text-slate-200"
                              >
                                Cancel Edit
                              </button>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                Briefing Title
                              </label>
                              <input
                                type="text"
                                value={editForm.title}
                                onChange={(e) =>
                                  setInlineEdits((prev) => ({
                                    ...prev,
                                    [briefing.id]: { ...editForm, title: e.target.value },
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                Summary
                              </label>
                              <textarea
                                rows={2}
                                value={editForm.summary}
                                onChange={(e) =>
                                  setInlineEdits((prev) => ({
                                    ...prev,
                                    [briefing.id]: { ...editForm, summary: e.target.value },
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                Talking Points (one per line)
                              </label>
                              <textarea
                                rows={4}
                                value={editForm.talkingPointsText}
                                onChange={(e) =>
                                  setInlineEdits((prev) => ({
                                    ...prev,
                                    [briefing.id]: {
                                      ...editForm,
                                      talkingPointsText: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                60-Second Supervisor Discussion Prompt
                              </label>
                              <textarea
                                rows={2}
                                value={editForm.supervisorPrompt}
                                onChange={(e) =>
                                  setInlineEdits((prev) => ({
                                    ...prev,
                                    [briefing.id]: {
                                      ...editForm,
                                      supervisorPrompt: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                Field Takeaway &amp; Optional Approval Rationale
                              </label>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={editForm.fieldTakeaway}
                                  onChange={(e) =>
                                    setInlineEdits((prev) => ({
                                      ...prev,
                                      [briefing.id]: {
                                        ...editForm,
                                        fieldTakeaway: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="Field directive..."
                                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                                />
                                <input
                                  type="text"
                                  value={editForm.rationale}
                                  onChange={(e) =>
                                    setInlineEdits((prev) => ({
                                      ...prev,
                                      [briefing.id]: { ...editForm, rationale: e.target.value },
                                    }))
                                  }
                                  placeholder="Supervisor rationale note..."
                                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                                />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div>
                              <h3 className="text-base font-bold text-white">{briefing.title}</h3>
                              <p className="text-xs text-slate-300 mt-1">{briefing.summary}</p>
                            </div>

                            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 space-y-1.5">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Preview Talking Points ({briefing.talkingPoints.length}) &amp; Citations
                              </p>
                              <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                                {briefing.talkingPoints.slice(0, 2).map((pt, i) => (
                                  <li key={i}>{pt}</li>
                                ))}
                              </ul>
                              <p className="text-[11px] text-amber-300/90 pt-1">
                                Citations: {briefing.statutoryCitations.join(" · ")}
                              </p>
                            </div>
                          </>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleSelectBriefing(briefing.id)}
                            className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
                          >
                            Inspect Full 5-Min Card &amp; Quiz →
                          </button>

                          <div className="flex flex-wrap items-center gap-2">
                            {!isEditing && (
                              <button
                                type="button"
                                onClick={() => openInlineEditor(briefing)}
                                className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/20 transition"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit Before Approve
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={reviewingId === briefing.id}
                              onClick={() => handleReviewBriefing(briefing.id, "reject", isEditing)}
                              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 transition disabled:opacity-50"
                            >
                              Archive Draft
                            </button>
                            <button
                              type="button"
                              disabled={reviewingId === briefing.id}
                              onClick={() => handleReviewBriefing(briefing.id, "approve", isEditing)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 transition disabled:opacity-50"
                            >
                              <ShieldCheck className="h-4 w-4" />
                              {isEditing ? "Save Edits & Approve" : "Approve for Roll Call"}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right 5 cols: Immutable AMOS Audit Receipt Log */}
            <section className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <FileText className="h-5 w-5 text-indigo-400" />
                  Audit Receipt Log
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Every generated briefing, sergeant approval, officer sign-off, and MCP tool
                  invocation emits an immutable receipt.
                </p>
              </div>

              <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-0.5">
                {receipts.map((receipt) => (
                  <div
                    key={receipt.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-indigo-300">
                        {receipt.id}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                          receipt.governanceStatus === "human_approved"
                            ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                            : receipt.governanceStatus === "pending_human_review"
                              ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                              : "bg-slate-800 border-slate-700 text-slate-300"
                        }`}
                      >
                        {receipt.governanceStatus === "human_approved"
                          ? "Human Approved"
                          : receipt.governanceStatus === "pending_human_review"
                            ? "Pending Review"
                            : "Auto Logged"}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-white">{receipt.targetLabel}</p>
                    <p className="text-xs text-slate-400 leading-relaxed">{receipt.summary}</p>
                    {receipt.receiptHash && (
                      <p className="font-mono text-[10px] text-slate-500">
                        sha256:{receipt.receiptHash.slice(0, 16)}…
                        {receipt.wasEdited ? " · Preference Pair (Edited)" : ""}
                      </p>
                    )}
                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                      <span>Actor: {receipt.actor}</span>
                      <span>{formatTimestamp(receipt.timestamp)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Generate New Briefing Modal */}
      {showGenerator && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">
                    Generate 5-Minute Roll-Call Briefing
                  </h2>
                  <p className="text-xs text-slate-400">
                    Drafts talking points, citations, scenario &amp; 3-question quiz into Approval
                    Queue
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGenerator(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleGenerateBriefing} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  TCOLE / Shift Topic Category
                </label>
                <select
                  value={genTopic}
                  onChange={(e) => setGenTopic(e.target.value as BriefingTopic)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  {(Object.keys(TOPIC_META) as BriefingTopic[]).map((t) => (
                    <option key={t} value={t}>
                      {TOPIC_META[t].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Operational Focus Area *
                </label>
                <input
                  type="text"
                  value={genFocusArea}
                  onChange={(e) => setGenFocusArea(e.target.value)}
                  placeholder="e.g. Texas HB 2187 Temporary Tags & Traffic Stop Verification"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Custom Card Title (optional)
                </label>
                <input
                  type="text"
                  value={genTitle}
                  onChange={(e) => setGenTitle(e.target.value)}
                  placeholder="Leave blank to auto-format from topic & focus"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Jurisdiction / POST Standard
                  </label>
                  <input
                    type="text"
                    value={genJurisdiction}
                    onChange={(e) => setGenJurisdiction(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Primary Statute / General Order
                  </label>
                  <input
                    type="text"
                    value={genStatutoryFocus}
                    onChange={(e) => setGenStatutoryFocus(e.target.value)}
                    placeholder="e.g. Tex. Transp. Code § 503.063"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {genError && (
                <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                  {genError}
                </p>
              )}

              <div className="rounded-xl border border-amber-500/25 bg-amber-950/25 p-3 text-xs text-amber-200/90 flex items-start gap-2">
                <Lock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Governance rule: generated briefings are parked in{" "}
                  <strong>pending_approval</strong> until a Patrol Sergeant or Training Coordinator
                  clicks <strong>Approve for Roll Call</strong>.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowGenerator(false)}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={genSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  {genSubmitting ? "Generating Card..." : "Generate Briefing Draft"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="no-print border-t border-slate-800/80 bg-slate-900/40 mt-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-200">nuvola-roll-call</span>
            <span>·</span>
            <span>Nuvola Academy Add-on (hosted on AMOS ECS)</span>
            <span>·</span>
            <span>$29/mo supervisor · $79/mo department</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center gap-1"
            >
              Nuvola Add-ons
              <ExternalLink className="h-3 w-3" />
            </a>
            <a href="/.well-known/agent.json" className="hover:text-slate-200 transition">
              /.well-known/agent.json
            </a>
            <a href="/llms.txt" className="hover:text-slate-200 transition">
              /llms.txt
            </a>
            <a href="/agent-context.md" className="hover:text-slate-200 transition">
              /agent-context.md
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
