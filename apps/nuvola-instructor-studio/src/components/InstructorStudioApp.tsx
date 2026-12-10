"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  DollarSign,
  Download,
  Edit3,
  ExternalLink,
  FileCode2,
  FileText,
  Flame,
  Layers,
  Lock,
  Plus,
  Radar,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import {
  TCOLE_SUBJECT_AREAS,
  evaluateTcoleCompliance,
  exportDraftAsMarkdown,
} from "../lib/domain/tcole.ts";
import type {
  CourseDraft,
  CourseModule,
  DemandGap,
  ModuleDeliveryMethod,
  StudioSessionView,
  SubmissionReceipt,
} from "../lib/domain/types.ts";

interface Props {
  initialSession: StudioSessionView;
  initialDemandGaps: DemandGap[];
  initialDrafts: CourseDraft[];
  initialReceipts: SubmissionReceipt[];
}

type StudioTab = "radar" | "studio" | "approvals";

const DELIVERY_LABELS: Record<ModuleDeliveryMethod, string> = {
  video_lecture: "Video Lecture",
  statutory_walkthrough: "Statutory Walkthrough",
  case_study: "Case Study",
  scenario_drill: "Scenario Drill",
};

function statusBadge(status: CourseDraft["status"]) {
  switch (status) {
    case "queued_for_nuvola_review":
      return {
        label: "Queued for Nuvola Review",
        className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      };
    case "pending_approval":
      return {
        label: "Awaiting Instructor Sign-Off",
        className: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      };
    case "changes_requested":
      return {
        label: "Revisions Requested",
        className: "bg-rose-500/15 text-rose-300 border-rose-500/30",
      };
    default:
      return {
        label: "Drafting in Studio",
        className: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
      };
  }
}

function urgencyBadge(urgency: DemandGap["urgency"]) {
  switch (urgency) {
    case "critical":
      return "bg-rose-500/15 text-rose-300 border-rose-500/30";
    case "high":
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    default:
      return "bg-sky-500/15 text-sky-300 border-sky-500/30";
  }
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export default function InstructorStudioApp({
  initialSession,
  initialDemandGaps,
  initialDrafts,
  initialReceipts,
}: Props) {
  const [activeTab, setActiveTab] = useState<StudioTab>("radar");
  const [demandGaps] = useState<DemandGap[]>(initialDemandGaps);
  const [drafts, setDrafts] = useState<CourseDraft[]>(initialDrafts);
  const [receipts, setReceipts] = useState<SubmissionReceipt[]>(initialReceipts);

  const [selectedDraftId, setSelectedDraftId] = useState<string>(initialDrafts[0]?.id ?? "");
  const [urgencyFilter, setUrgencyFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [busyDemandId, setBusyDemandId] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState<boolean>(false);
  const [parkingDraft, setParkingDraft] = useState<boolean>(false);
  const [decidingDraftId, setDecidingDraftId] = useState<string | null>(null);

  const [toast, setToast] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [showAnswerKey, setShowAnswerKey] = useState<boolean>(true);

  // Custom new course form
  const [showCustomForm, setShowCustomForm] = useState<boolean>(false);
  const [customTitle, setCustomTitle] = useState<string>("");
  const [customSubject, setCustomSubject] = useState<string>(TCOLE_SUBJECT_AREAS[0]);
  const [customHours, setCustomHours] = useState<number>(2);
  const [customOutline, setCustomOutline] = useState<string>("");
  const [creatingCustom, setCreatingCustom] = useState<boolean>(false);

  // Editor state for adding new items
  const [newCitation, setNewCitation] = useState<string>("");
  const [newObjective, setNewObjective] = useState<string>("");
  const [approvalNotesById, setApprovalNotesById] = useState<Record<string, string>>({});
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [inlineApprovalEdits, setInlineApprovalEdits] = useState<
    Record<
      string,
      {
        title: string;
        outlineNotes: string;
        objectivesText: string;
        modules: CourseModule[];
      }
    >
  >({});

  useEffect(() => {
    if (initialSession.mode === "sandbox") {
      void fetch("/api/nuvola/session", { cache: "no-store" }).catch(() => undefined);
    }
  }, [initialSession.mode]);

  function openInlineApprovalEditor(draft: CourseDraft) {
    setInlineApprovalEdits((prev) => ({
      ...prev,
      [draft.id]: prev[draft.id] ?? {
        title: draft.title,
        outlineNotes: draft.outlineNotes,
        objectivesText: draft.learningObjectives.join("\n"),
        modules: draft.modules.map((m) => ({ ...m })),
      },
    }));
    setInlineEditingId(draft.id);
  }

  function notify(kind: "success" | "error", message: string) {
    setToast({ kind, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }

  const selectedDraft = useMemo(
    () => drafts.find((d) => d.id === selectedDraftId) ?? drafts[0] ?? null,
    [drafts, selectedDraftId]
  );

  const liveCompliance = useMemo(() => {
    if (!selectedDraft) return null;
    return evaluateTcoleCompliance({
      targetCeHours: selectedDraft.targetCeHours,
      learningObjectives: selectedDraft.learningObjectives,
      modules: selectedDraft.modules,
      examBank: selectedDraft.examBank,
      statutoryReferences: selectedDraft.statutoryReferences,
    });
  }, [selectedDraft]);

  const filteredDemand = useMemo(() => {
    return demandGaps.filter((gap) => {
      if (urgencyFilter !== "all" && gap.urgency !== urgencyFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          gap.title.toLowerCase().includes(q) ||
          gap.tcoleSubjectArea.toLowerCase().includes(q) ||
          gap.statutoryHooks.some((h) => h.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [demandGaps, urgencyFilter, searchQuery]);

  const pendingApprovals = useMemo(
    () => drafts.filter((d) => d.status === "pending_approval"),
    [drafts]
  );

  const kpis = useMemo(() => {
    const totalRequests = demandGaps.reduce((s, d) => s + d.learnerRequests, 0);
    const estMonthlyPool = drafts.reduce((s, d) => s + d.estimatedMonthlyPoolUsd, 0);
    const avgCompliance =
      drafts.length > 0
        ? Math.round(drafts.reduce((s, d) => s + d.compliance.overallScore, 0) / drafts.length)
        : 0;
    return {
      gapsCount: demandGaps.length,
      totalRequests,
      draftsCount: drafts.length,
      pendingCount: pendingApprovals.length,
      estMonthlyPool,
      avgCompliance,
    };
  }, [demandGaps, drafts, pendingApprovals.length]);

  function mutateSelectedDraft(updater: (draft: CourseDraft) => CourseDraft) {
    if (!selectedDraft) return;
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== selectedDraft.id) return d;
        const next = updater(d);
        return {
          ...next,
          compliance: evaluateTcoleCompliance({
            targetCeHours: next.targetCeHours,
            learningObjectives: next.learningObjectives,
            modules: next.modules,
            examBank: next.examBank,
            statutoryReferences: next.statutoryReferences,
          }),
        };
      })
    );
  }

  async function handleBuildFromDemand(gap: DemandGap) {
    setBusyDemandId(gap.id);
    try {
      const res = await fetch("/api/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          demandId: gap.id,
          title: gap.title,
          tcoleSubjectArea: gap.tcoleSubjectArea,
          targetCeHours: gap.targetCeHours,
          outlineNotes: gap.learnerPainPoints.join(" · "),
        }),
      });
      const data = (await res.json()) as { ok: boolean; draft?: CourseDraft; error?: string };
      if (!res.ok || !data.ok || !data.draft) {
        notify("error", data.error ?? "Failed to scaffold course from demand.");
        return;
      }
      setDrafts((prev) => [data.draft!, ...prev]);
      setSelectedDraftId(data.draft.id);
      setActiveTab("studio");
      notify(
        "success",
        `Scaffolded "${data.draft.title}" (${data.draft.targetCeHours} CE hrs, 10-question exam bank, ${data.draft.compliance.overallScore}% TCOLE ready).`
      );
    } catch {
      notify("error", "Network error while scaffolding TCOLE syllabus.");
    } finally {
      setBusyDemandId(null);
    }
  }

  async function handleCreateCustomCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!customTitle.trim()) {
      notify("error", "Enter a course title to scaffold a TCOLE syllabus.");
      return;
    }
    setCreatingCustom(true);
    try {
      const res = await fetch("/api/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: customTitle.trim(),
          tcoleSubjectArea: customSubject,
          targetCeHours: customHours,
          outlineNotes: customOutline.trim(),
        }),
      });
      const data = (await res.json()) as { ok: boolean; draft?: CourseDraft; error?: string };
      if (!res.ok || !data.ok || !data.draft) {
        notify("error", data.error ?? "Could not create course draft.");
        return;
      }
      setDrafts((prev) => [data.draft!, ...prev]);
      setSelectedDraftId(data.draft.id);
      setCustomTitle("");
      setCustomOutline("");
      setShowCustomForm(false);
      notify("success", `Scaffolded custom course "${data.draft.title}" with 10-question exam bank.`);
    } catch {
      notify("error", "Network error while creating custom course.");
    } finally {
      setCreatingCustom(false);
    }
  }

  async function handleSaveDraft() {
    if (!selectedDraft) return;
    setSavingDraft(true);
    try {
      const res = await fetch("/api/drafts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedDraft.id,
          action: "update",
          title: selectedDraft.title,
          tcoleSubjectArea: selectedDraft.tcoleSubjectArea,
          targetCeHours: selectedDraft.targetCeHours,
          targetAudience: selectedDraft.targetAudience,
          outlineNotes: selectedDraft.outlineNotes,
          statutoryReferences: selectedDraft.statutoryReferences,
          learningObjectives: selectedDraft.learningObjectives,
          modules: selectedDraft.modules,
          examBank: selectedDraft.examBank,
        }),
      });
      const data = (await res.json()) as { ok: boolean; draft?: CourseDraft; error?: string };
      if (!res.ok || !data.ok || !data.draft) {
        notify("error", data.error ?? "Failed to save draft.");
        return;
      }
      setDrafts((prev) => prev.map((d) => (d.id === data.draft!.id ? data.draft! : d)));
      notify(
        "success",
        `Saved "${data.draft.title}" · TCOLE Compliance ${data.draft.compliance.overallScore}/100.`
      );
    } catch {
      notify("error", "Network error while saving course draft.");
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleParkForApproval() {
    if (!selectedDraft) return;
    setParkingDraft(true);
    try {
      // Persist latest edits first, then park in approval queue
      await fetch("/api/drafts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedDraft.id,
          action: "update",
          title: selectedDraft.title,
          tcoleSubjectArea: selectedDraft.tcoleSubjectArea,
          targetCeHours: selectedDraft.targetCeHours,
          statutoryReferences: selectedDraft.statutoryReferences,
          learningObjectives: selectedDraft.learningObjectives,
          modules: selectedDraft.modules,
          examBank: selectedDraft.examBank,
        }),
      });

      const res = await fetch("/api/drafts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedDraft.id,
          action: "park_for_approval",
          actorName: initialSession.instructorName,
          notes: "Validated in Course Studio. Parked for explicit SME sign-off.",
        }),
      });
      const data = (await res.json()) as { ok: boolean; draft?: CourseDraft; error?: string };
      if (!res.ok || !data.ok || !data.draft) {
        notify("error", data.error ?? "Draft did not pass TCOLE checklist gates.");
        return;
      }
      setDrafts((prev) => prev.map((d) => (d.id === data.draft!.id ? data.draft! : d)));
      setActiveTab("approvals");
      notify(
        "success",
        `"${data.draft.title}" parked in Approval Queue. Explicit instructor sign-off required before Nuvola submission.`
      );
    } catch {
      notify("error", "Network error while parking course in Approval Queue.");
    } finally {
      setParkingDraft(false);
    }
  }

  async function handleApprovalDecision(
    draft: CourseDraft,
    action: "approve_and_queue" | "request_changes",
    useInlineEdits = false
  ) {
    setDecidingDraftId(draft.id);
    try {
      const editState = useInlineEdits ? inlineApprovalEdits[draft.id] : undefined;
      const requestBody: Record<string, unknown> = {
        id: draft.id,
        action,
        actorName: initialSession.instructorName,
        notes: approvalNotesById[draft.id] ?? "",
      };
      if (editState) {
        const parsedObjectives = editState.objectivesText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        requestBody.editedPayload = {
          title: editState.title.trim(),
          outlineNotes: editState.outlineNotes.trim(),
          learningObjectives: parsedObjectives,
          modules: editState.modules,
        };
      }

      const res = await fetch("/api/drafts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      const data = (await res.json()) as {
        ok: boolean;
        draft?: CourseDraft;
        receipt?: SubmissionReceipt;
        wasEdited?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.draft || !data.receipt) {
        notify("error", data.error ?? "Approval action failed.");
        return;
      }
      setDrafts((prev) => prev.map((d) => (d.id === data.draft!.id ? data.draft! : d)));
      setReceipts((prev) => [data.receipt!, ...prev]);
      setInlineEditingId((prev) => (prev === draft.id ? null : prev));
      notify(
        "success",
        action === "approve_and_queue"
          ? `Approved${data.wasEdited ? " (with SME edits · preference pair logged)" : ""} & queued "${data.draft.title}" for Nuvola Review (${data.receipt.nuvolaQueueRef}).`
          : `Returned "${data.draft.title}" to Course Studio for revisions.`
      );
    } catch {
      notify("error", "Network error while processing instructor approval.");
    } finally {
      setDecidingDraftId(null);
    }
  }

  function handleDownloadMarkdown(draft: CourseDraft) {
    const md = exportDraftAsMarkdown(draft);
    triggerDownload(`${draft.slug || draft.id}-tcole-package.md`, md, "text/markdown;charset=utf-8");
  }

  function handleDownloadJson(draft: CourseDraft) {
    const payload = JSON.stringify(
      {
        schema: "nuvola.tcole.course-package.v1",
        exportedAt: new Date().toISOString(),
        draft,
      },
      null,
      2
    );
    triggerDownload(
      `${draft.slug || draft.id}-tcole-package.json`,
      payload,
      "application/json;charset=utf-8"
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* Top Nuvola SSO / Preview Banner */}
      {initialSession.authenticated ? (
        <div className="border-b border-emerald-500/25 bg-emerald-950/35 px-4 py-2.5 text-xs">
          <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-200">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <span className="font-semibold">Verified Nuvola SSO Session</span>
              <span className="text-emerald-300/70">·</span>
              <span>{initialSession.academyName}</span>
              <span className="text-emerald-300/70">·</span>
              <span>{initialSession.instructorName}</span>
              {initialSession.poolStatus === "active_pool_sme" && (
                <span className="ml-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                  Active Nuvola Pool SME (Subscription Waived)
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-emerald-300/80">
              <span>Scopes: {initialSession.scopes.join(", ") || "standard"}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="border-b border-indigo-500/25 bg-indigo-950/40 px-4 py-2.5 text-xs">
          <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-indigo-100">
              <Sparkles className="h-4 w-4 text-indigo-400 shrink-0" />
              <span className="font-semibold">Preview / Demo Instructor Mode</span>
              <span className="text-indigo-300/70">·</span>
              <span className="text-indigo-200/90">
                $19/mo instructor · Free for active Nuvola Instructor Pool SMEs (15% rev-share + review bounties)
              </span>
            </div>
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600/90 hover:bg-indigo-500 px-3 py-1 font-medium text-white transition"
            >
              Launch via Nuvola Academy /addons
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      )}

      {/* Header & Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/20">
              <Scale className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  Instructor Course Studio &amp; Demand Radar
                </h1>
                <span className="hidden sm:inline-flex items-center rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
                  TCOLE / POST Ready
                </span>
                {initialSession.mode === "authenticated" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Nuvola SSO · Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    Live Sandbox · Isolated Session
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Nuvola Academy Add-on · Turn live patrol training demand into compliant CE courses &amp; 15% Pool revenue
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("radar")}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition cursor-pointer ${
                activeTab === "radar"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Radar className="h-4 w-4" />
              Demand Radar
              <span className="rounded-full bg-slate-950/50 px-1.5 py-0.5 text-[11px]">
                {demandGaps.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("studio")}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition cursor-pointer ${
                activeTab === "studio"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <BookOpen className="h-4 w-4" />
              Course Studio
              <span className="rounded-full bg-slate-950/50 px-1.5 py-0.5 text-[11px]">
                {drafts.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("approvals")}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition cursor-pointer ${
                activeTab === "approvals"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <ClipboardCheck className="h-4 w-4" />
              Approval Queue
              {pendingApprovals.length > 0 && (
                <span className="rounded-full bg-amber-500/25 border border-amber-400/40 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200">
                  {pendingApprovals.length}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 pt-4">
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              toast.kind === "success"
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/35 bg-rose-500/10 text-rose-200"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toast.kind === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs opacity-75 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 space-y-6">
        {/* KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Catalog Demand Gaps</span>
              <Flame className="h-4 w-4 text-rose-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{kpis.gapsCount}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {kpis.totalRequests.toLocaleString()} officer requests logged
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Est. Portfolio Pool Share</span>
              <DollarSign className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-300">
              ${kpis.estMonthlyPool.toLocaleString()}
              <span className="text-xs font-normal text-slate-400">/mo</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">15% Nuvola Pool + SME bounties</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Studio Course Drafts</span>
              <Layers className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{kpis.draftsCount}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Syllabi &amp; 10-item exam banks</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Avg TCOLE Readiness</span>
              <Award className="h-4 w-4 text-sky-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-sky-300">{kpis.avgCompliance}%</p>
            <p className="text-[11px] text-slate-400 mt-0.5">4-gate statutory audit score</p>
          </div>

          <div className="col-span-2 lg:col-span-1 rounded-xl border border-amber-500/25 bg-amber-950/20 p-4">
            <div className="flex items-center justify-between text-xs text-amber-200/90">
              <span>Awaiting Sign-Off</span>
              <Lock className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-300">{kpis.pendingCount}</p>
            <p className="text-[11px] text-amber-200/70 mt-0.5">
              Zero auto-publish · human gated
            </p>
          </div>
        </section>

        {/* TAB 1: LIVE COURSE DEMAND RADAR */}
        {activeTab === "radar" && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Radar className="h-4 w-4 text-indigo-400" />
                  Live TCOLE &amp; POST Course Demand Radar
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  High-demand training topics requested by Texas agencies and patrol learners that are not yet covered in the Nuvola catalog.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter topic or statute..."
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                {(["all", "critical", "high", "rising"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setUrgencyFilter(lvl)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition cursor-pointer ${
                      urgencyFilter === lvl
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredDemand.map((gap, index) => (
                <article
                  key={gap.id}
                  className="group rounded-2xl border border-slate-800 bg-slate-900/75 p-5 flex flex-col justify-between gap-4 hover:border-indigo-500/45 transition"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono text-slate-500">#{index + 1}</span>
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${urgencyBadge(
                              gap.urgency
                            )}`}
                          >
                            {gap.urgency} demand
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {gap.tcoleCourseCodeHint}
                          </span>
                        </div>
                        <h3 className="text-lg font-semibold text-white group-hover:text-indigo-200 transition">
                          {gap.title}
                        </h3>
                        <p className="text-xs text-indigo-300/90">{gap.tcoleSubjectArea}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-2xl font-bold text-white">{gap.demandScore}</div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">
                          Demand Score
                        </div>
                      </div>
                    </div>

                    {/* Demand Meter */}
                    <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-400"
                        style={{ width: `${gap.demandScore}%` }}
                      />
                    </div>

                    {/* Metrics Row */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-xs">
                      <div>
                        <div className="flex items-center gap-1 text-slate-400">
                          <Users className="h-3.5 w-3.5 text-sky-400" />
                          <span>Requests</span>
                        </div>
                        <p className="mt-1 font-semibold text-white">
                          {gap.learnerRequests} officers
                        </p>
                        <p className="text-[11px] text-slate-500">{gap.agencyRequests} agencies</p>
                      </div>
                      <div>
                        <div className="flex items-center gap-1 text-slate-400">
                          <Clock className="h-3.5 w-3.5 text-indigo-400" />
                          <span>Target CE</span>
                        </div>
                        <p className="mt-1 font-semibold text-white">{gap.targetCeHours}.0 hrs</p>
                        <p className="text-[11px] text-slate-500">
                          {gap.targetCeHours * 55} min target
                        </p>
                      </div>
                      <div>
                        <div className="flex items-center gap-1 text-slate-400">
                          <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Est. Pool Share</span>
                        </div>
                        <p className="mt-1 font-semibold text-emerald-300">
                          ${gap.estimatedMonthlyPoolUsd.toLocaleString()}/mo
                        </p>
                        <p className="text-[11px] text-slate-500">+${gap.reviewBountyUsd} bounty</p>
                      </div>
                    </div>

                    {/* Pain points & statutory hooks */}
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Top Learner &amp; Agency Pain Points
                      </p>
                      <ul className="space-y-1 text-xs text-slate-300">
                        {gap.learnerPainPoints.map((pt) => (
                          <li key={pt} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-indigo-400 shrink-0" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {gap.statutoryHooks.slice(0, 3).map((hook) => (
                        <span
                          key={hook}
                          className="rounded-md border border-slate-700/80 bg-slate-800/70 px-2 py-0.5 text-[11px] text-slate-300"
                        >
                          {hook.split("(")[0].trim()}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-slate-400">
                      Audience: {gap.targetAudience}
                    </span>
                    <button
                      type="button"
                      disabled={busyDemandId === gap.id}
                      onClick={() => handleBuildFromDemand(gap)}
                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white shrink-0 transition cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {busyDemandId === gap.id ? "Scaffolding..." : "Build Course From Demand"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* TAB 2: TCOLE COURSE & EXAM BANK STUDIO */}
        {activeTab === "studio" && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Sidebar: Drafts List + New Custom Course */}
            <aside className="lg:col-span-3 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Course Drafts</h2>
                <button
                  type="button"
                  onClick={() => setShowCustomForm((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1.5 text-xs font-medium text-white transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Course
                </button>
              </div>

              {showCustomForm && (
                <form
                  onSubmit={handleCreateCustomCourse}
                  className="rounded-xl border border-indigo-500/35 bg-slate-900 p-3.5 space-y-3"
                >
                  <p className="text-xs font-semibold text-indigo-300">
                    Scaffold Custom TCOLE Course
                  </p>
                  <input
                    type="text"
                    required
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="e.g., DWI Blood Warrant Execution"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                  <select
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  >
                    {TCOLE_SUBJECT_AREAS.map((area) => (
                      <option key={area} value={area}>
                        {area}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-slate-400">CE Hours:</label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={customHours}
                      onChange={(e) => setCustomHours(Number(e.target.value) || 2)}
                      className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={customOutline}
                    onChange={(e) => setCustomOutline(e.target.value)}
                    placeholder="Key statutory focus or patrol scenarios..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={creatingCustom}
                      className="flex-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      {creatingCustom ? "Scaffolding..." : "Scaffold Syllabus"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCustomForm(false)}
                      className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2">
                {drafts.map((draft) => {
                  const badge = statusBadge(draft.status);
                  const active = selectedDraft?.id === draft.id;
                  return (
                    <button
                      key={draft.id}
                      type="button"
                      onClick={() => setSelectedDraftId(draft.id)}
                      className={`w-full text-left rounded-xl border p-3 transition cursor-pointer ${
                        active
                          ? "border-indigo-500 bg-indigo-500/10"
                          : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {draft.targetCeHours} CE
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-white line-clamp-2">
                        {draft.title}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                        <span>Score: {draft.compliance.overallScore}%</span>
                        <span className="text-emerald-300">
                          ${draft.estimatedMonthlyPoolUsd}/mo
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Center Editor */}
            {selectedDraft && liveCompliance ? (
              <>
                <div className="lg:col-span-6 space-y-5">
                  {/* Course Metadata Card */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono text-slate-400">
                          {selectedDraft.id} · {selectedDraft.tcoleCourseCodeHint ?? "TCOLE CE"}
                        </span>
                        <h2 className="text-base font-semibold text-white">
                          Syllabus Metadata &amp; Statutory Anchors
                        </h2>
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                          statusBadge(selectedDraft.status).className
                        }`}
                      >
                        {statusBadge(selectedDraft.status).label}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs text-slate-400 mb-1">Course Title</label>
                        <input
                          type="text"
                          value={selectedDraft.title}
                          onChange={(e) =>
                            mutateSelectedDraft((d) => ({ ...d, title: e.target.value }))
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Target CE Hours</label>
                        <select
                          value={selectedDraft.targetCeHours}
                          onChange={(e) =>
                            mutateSelectedDraft((d) => ({
                              ...d,
                              targetCeHours: Number(e.target.value),
                            }))
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                        >
                          {[1, 2, 3, 4, 6, 8].map((hr) => (
                            <option key={hr} value={hr}>
                              {hr}.0 CE Hours
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">
                          TCOLE Subject Area
                        </label>
                        <select
                          value={selectedDraft.tcoleSubjectArea}
                          onChange={(e) =>
                            mutateSelectedDraft((d) => ({
                              ...d,
                              tcoleSubjectArea: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                        >
                          {TCOLE_SUBJECT_AREAS.map((area) => (
                            <option key={area} value={area}>
                              {area}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Target Audience</label>
                        <input
                          type="text"
                          value={selectedDraft.targetAudience}
                          onChange={(e) =>
                            mutateSelectedDraft((d) => ({ ...d, targetAudience: e.target.value }))
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Statutory Citations */}
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-slate-300">
                        Texas / Federal Statutory &amp; TCOLE Citations
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedDraft.statutoryReferences.map((ref, idx) => (
                          <span
                            key={`${ref}-${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs text-slate-200"
                          >
                            <span>{ref}</span>
                            <button
                              type="button"
                              onClick={() =>
                                mutateSelectedDraft((d) => ({
                                  ...d,
                                  statutoryReferences: d.statutoryReferences.filter(
                                    (_, i) => i !== idx
                                  ),
                                }))
                              }
                              className="text-slate-400 hover:text-rose-400 cursor-pointer"
                              aria-label="Remove statutory citation"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newCitation}
                          onChange={(e) => setNewCitation(e.target.value)}
                          placeholder="Add citation (e.g., Tex. Code Crim. Proc. Art. 14.03)"
                          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newCitation.trim()) return;
                            mutateSelectedDraft((d) => ({
                              ...d,
                              statutoryReferences: [...d.statutoryReferences, newCitation.trim()],
                            }));
                            setNewCitation("");
                          }}
                          className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Learning Objectives Editor */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">
                        Measurable Learning Objectives ({selectedDraft.learningObjectives.length})
                      </h3>
                      <span className="text-[11px] text-slate-400">
                        Use Bloom&apos;s verbs (Identify, Analyze, Apply, Document)
                      </span>
                    </div>
                    <div className="space-y-2">
                      {selectedDraft.learningObjectives.map((obj, idx) => (
                        <div key={idx} className="flex items-start gap-2">
                          <span className="mt-2 text-xs font-mono text-indigo-400 w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          <input
                            type="text"
                            value={obj}
                            onChange={(e) =>
                              mutateSelectedDraft((d) => ({
                                ...d,
                                learningObjectives: d.learningObjectives.map((item, i) =>
                                  i === idx ? e.target.value : item
                                ),
                              }))
                            }
                            className="flex-1 rounded-lg border border-slate-700/90 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              mutateSelectedDraft((d) => ({
                                ...d,
                                learningObjectives: d.learningObjectives.filter(
                                  (_, i) => i !== idx
                                ),
                              }))
                            }
                            className="mt-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                            aria-label="Delete objective"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={newObjective}
                        onChange={(e) => setNewObjective(e.target.value)}
                        placeholder="Add measurable objective starting with an action verb..."
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newObjective.trim()) return;
                          mutateSelectedDraft((d) => ({
                            ...d,
                            learningObjectives: [...d.learningObjectives, newObjective.trim()],
                          }));
                          setNewObjective("");
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  {/* Timed Modules Editor */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-white">
                          Timed Module Breakdown ({selectedDraft.modules.length} modules ·{" "}
                          {liveCompliance.totalModuleMinutes} min)
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          TCOLE minimum for {selectedDraft.targetCeHours} CE hrs:{" "}
                          {liveCompliance.requiredMinMinutes} instructional minutes
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          mutateSelectedDraft((d) => {
                            const nextOrder = d.modules.length + 1;
                            const newMod: CourseModule = {
                              id: `mod-${nextOrder}-${Date.now().toString(36).slice(-3)}`,
                              order: nextOrder,
                              title: `Module ${nextOrder}: Applied Patrol Drill & Debrief`,
                              durationMinutes: 25,
                              deliveryMethod: "scenario_drill",
                              summary:
                                "Hands-on scenario walkthrough applying statutory requirements to field documentation.",
                              keyTakeaways: [
                                "Apply statutory framework to live call decision tree",
                              ],
                              statutoryCitations: d.statutoryReferences.slice(0, 1),
                            };
                            return { ...d, modules: [...d.modules, newMod] };
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Module
                      </button>
                    </div>

                    <div className="space-y-3">
                      {selectedDraft.modules.map((mod, idx) => (
                        <div
                          key={mod.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-[11px] font-mono text-indigo-300">
                              M{idx + 1}
                            </span>
                            <input
                              type="text"
                              value={mod.title}
                              onChange={(e) =>
                                mutateSelectedDraft((d) => ({
                                  ...d,
                                  modules: d.modules.map((m) =>
                                    m.id === mod.id ? { ...m, title: e.target.value } : m
                                  ),
                                }))
                              }
                              className="flex-1 min-w-[200px] rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium text-white focus:border-indigo-500 focus:outline-none"
                            />
                            <select
                              value={mod.deliveryMethod}
                              onChange={(e) =>
                                mutateSelectedDraft((d) => ({
                                  ...d,
                                  modules: d.modules.map((m) =>
                                    m.id === mod.id
                                      ? {
                                          ...m,
                                          deliveryMethod: e.target.value as ModuleDeliveryMethod,
                                        }
                                      : m
                                  ),
                                }))
                              }
                              className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
                            >
                              {Object.entries(DELIVERY_LABELS).map(([k, label]) => (
                                <option key={k} value={k}>
                                  {label}
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={5}
                                max={120}
                                value={mod.durationMinutes}
                                onChange={(e) =>
                                  mutateSelectedDraft((d) => ({
                                    ...d,
                                    modules: d.modules.map((m) =>
                                      m.id === mod.id
                                        ? {
                                            ...m,
                                            durationMinutes: Math.max(
                                              5,
                                              Number(e.target.value) || 15
                                            ),
                                          }
                                        : m
                                    ),
                                  }))
                                }
                                className="w-16 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-center text-white"
                              />
                              <span className="text-[11px] text-slate-400">min</span>
                            </div>
                            {selectedDraft.modules.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  mutateSelectedDraft((d) => ({
                                    ...d,
                                    modules: d.modules
                                      .filter((m) => m.id !== mod.id)
                                      .map((m, i) => ({ ...m, order: i + 1 })),
                                  }))
                                }
                                className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                aria-label="Remove module"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={2}
                            value={mod.summary}
                            onChange={(e) =>
                              mutateSelectedDraft((d) => ({
                                ...d,
                                modules: d.modules.map((m) =>
                                  m.id === mod.id ? { ...m, summary: e.target.value } : m
                                ),
                              }))
                            }
                            className="w-full rounded-lg border border-slate-800/80 bg-slate-900/60 px-2.5 py-1.5 text-xs text-slate-300 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Auto-Generated Exam Bank Preview */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-white">
                          Auto-Generated TCOLE Exam Bank ({selectedDraft.examBank.length} Questions)
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          4-option multiple-choice items mapped to modules with statutory rationales
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAnswerKey((prev) => !prev)}
                        className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
                      >
                        {showAnswerKey ? "Hide Answer Key" : "Show Answer Key"}
                      </button>
                    </div>

                    <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                      {selectedDraft.examBank.map((q) => (
                        <div
                          key={q.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-medium text-white">
                              <span className="font-mono text-indigo-400 mr-1.5">Q{q.number}.</span>
                              {q.stem}
                            </p>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 shrink-0">
                              {q.moduleId}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 pl-4">
                            {q.options.map((opt, idx) => {
                              const isCorrect = idx === q.correctIndex;
                              const letter = ["A", "B", "C", "D"][idx];
                              return (
                                <div
                                  key={idx}
                                  className={`rounded-lg px-2.5 py-1.5 text-xs border ${
                                    showAnswerKey && isCorrect
                                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 font-medium"
                                      : "border-slate-800/80 bg-slate-900/40 text-slate-300"
                                  }`}
                                >
                                  <span className="font-mono mr-2 text-slate-400">{letter}.</span>
                                  {opt}
                                </div>
                              );
                            })}
                          </div>
                          {showAnswerKey && (
                            <p className="text-[11px] text-slate-400 pl-4 pt-1">
                              <span className="text-indigo-300 font-medium">
                                Rationale ({q.statutoryRef}):
                              </span>{" "}
                              {q.rationale}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Sticky Rail: Live TCOLE Compliance Checklist Meter */}
                <aside className="lg:col-span-3 space-y-4">
                  <div className="sticky top-24 rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">
                        TCOLE Compliance Meter
                      </h3>
                      <span
                        className={`text-lg font-bold ${
                          liveCompliance.readyForSubmission ? "text-emerald-400" : "text-amber-400"
                        }`}
                      >
                        {liveCompliance.overallScore}%
                      </span>
                    </div>

                    <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          liveCompliance.readyForSubmission
                            ? "bg-gradient-to-r from-emerald-500 to-teal-400"
                            : "bg-gradient-to-r from-amber-500 to-orange-400"
                        }`}
                        style={{ width: `${liveCompliance.overallScore}%` }}
                      />
                    </div>

                    <div
                      className={`rounded-xl border px-3 py-2 text-xs flex items-center gap-2 ${
                        liveCompliance.readyForSubmission
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                          : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                      }`}
                    >
                      {liveCompliance.readyForSubmission ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                          <span>Passes all 4 TCOLE submission gates.</span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
                          <span>Complete failing checks before queuing.</span>
                        </>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {liveCompliance.checks.map((check) => (
                        <div
                          key={check.key}
                          className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-white flex items-center gap-1.5">
                              {check.passed ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                              ) : (
                                <AlertCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                              )}
                              {check.label}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {check.score}/{check.maxScore}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed">
                            {check.detail}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-slate-800 space-y-2">
                      <button
                        type="button"
                        disabled={savingDraft}
                        onClick={handleSaveDraft}
                        className="w-full rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 py-2 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        {savingDraft ? "Saving..." : "Save Studio Changes"}
                      </button>

                      <button
                        type="button"
                        disabled={
                          parkingDraft ||
                          !liveCompliance.readyForSubmission ||
                          selectedDraft.status === "queued_for_nuvola_review"
                        }
                        onClick={handleParkForApproval}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 py-2.5 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {parkingDraft
                          ? "Validating..."
                          : selectedDraft.status === "pending_approval"
                            ? "Re-Verify & Open Approval Queue"
                            : "Park in Approval Queue"}
                      </button>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleDownloadMarkdown(selectedDraft)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 hover:bg-slate-800 py-1.5 text-[11px] font-medium text-slate-300 cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5 text-indigo-400" />
                          Markdown
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadJson(selectedDraft)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 hover:bg-slate-800 py-1.5 text-[11px] font-medium text-slate-300 cursor-pointer"
                        >
                          <FileCode2 className="h-3.5 w-3.5 text-emerald-400" />
                          JSON Pack
                        </button>
                      </div>
                    </div>
                  </div>
                </aside>
              </>
            ) : (
              <div className="lg:col-span-9 rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-slate-400">
                Select a course draft or build one from the Demand Radar.
              </div>
            )}
          </section>
        )}

        {/* TAB 3: SUBMISSION APPROVAL QUEUE & RECEIPT LOG */}
        {activeTab === "approvals" && (
          <section className="space-y-6">
            {/* Human Governance Banner */}
            <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Lock className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-amber-100">
                    AMOS / Nuvola Human Approval Gate (Zero Auto-Publish)
                  </h2>
                  <p className="text-xs text-amber-200/80 mt-0.5">
                    AI assistants and MCP tools can scaffold syllabi and park validated courses here,
                    but every submission to Nuvola Academy&apos;s curriculum review queue requires
                    explicit instructor SME sign-off and emits a cryptographic receipt.
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-200">
                {pendingApprovals.length} pending sign-off
              </span>
            </div>

            {/* Pending Approval Queue */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-white">
                Pending Instructor Sign-Off Queue
              </h3>
              {pendingApprovals.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-2">
                  <CheckCircle2 className="h-7 w-7 text-emerald-400 mx-auto" />
                  <p className="text-sm font-medium text-white">
                    No courses waiting for approval right now.
                  </p>
                  <p className="text-xs text-slate-400">
                    Open Course Studio and click &ldquo;Park in Approval Queue&rdquo; on any
                    TCOLE-ready draft.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {pendingApprovals.map((draft) => {
                    const isInlineEditing = inlineEditingId === draft.id;
                    const editState = inlineApprovalEdits[draft.id];
                    return (
                      <div
                        key={draft.id}
                        className="rounded-2xl border border-amber-500/30 bg-slate-900/80 p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                                Awaiting Explicit Instructor Sign-Off
                              </span>
                              <span className="text-xs font-mono text-slate-400">{draft.id}</span>
                            </div>
                            <h4 className="mt-1.5 text-lg font-semibold text-white">
                              {draft.title}
                            </h4>
                            <p className="text-xs text-slate-400">
                              {draft.tcoleSubjectArea} · {draft.targetCeHours} CE Hours (
                              {draft.compliance.totalModuleMinutes} mins) ·{" "}
                              {draft.examBank.length} Exam Items · Parked by{" "}
                              <span className="text-slate-200">
                                {draft.parkedBy ?? draft.instructorName}
                              </span>
                            </p>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <p className="text-xl font-bold text-emerald-400">
                                {draft.compliance.overallScore}/100
                              </p>
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                TCOLE Score
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-base font-bold text-white">
                                ${draft.estimatedMonthlyPoolUsd}/mo
                              </p>
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Est. Pool Share
                              </p>
                            </div>
                          </div>
                        </div>

                        {isInlineEditing && editState && (
                          <div className="rounded-xl border border-indigo-500/40 bg-slate-950/90 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                                Inline SME Edit Before Approve · Preserves (initial_draft, final_output) Pair
                              </p>
                              <button
                                type="button"
                                onClick={() => setInlineEditingId(null)}
                                className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                              >
                                Cancel Edit
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] text-slate-300 mb-1">
                                  Course Title
                                </label>
                                <input
                                  type="text"
                                  value={editState.title}
                                  onChange={(e) =>
                                    setInlineApprovalEdits((prev) => ({
                                      ...prev,
                                      [draft.id]: { ...editState, title: e.target.value },
                                    }))
                                  }
                                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-300 mb-1">
                                  Syllabus Outline Notes
                                </label>
                                <input
                                  type="text"
                                  value={editState.outlineNotes}
                                  onChange={(e) =>
                                    setInlineApprovalEdits((prev) => ({
                                      ...prev,
                                      [draft.id]: { ...editState, outlineNotes: e.target.value },
                                    }))
                                  }
                                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] text-slate-300 mb-1">
                                Measurable Learning Objectives (one per line, minimum 4 with Bloom action verbs)
                              </label>
                              <textarea
                                rows={4}
                                value={editState.objectivesText}
                                onChange={(e) =>
                                  setInlineApprovalEdits((prev) => ({
                                    ...prev,
                                    [draft.id]: {
                                      ...editState,
                                      objectivesText: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                              />
                            </div>

                            <div className="space-y-2">
                              <p className="text-[11px] text-slate-300">Timed Module Titles</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {editState.modules.map((mod, mIdx) => (
                                  <input
                                    key={mod.id}
                                    type="text"
                                    value={mod.title}
                                    onChange={(e) =>
                                      setInlineApprovalEdits((prev) => ({
                                        ...prev,
                                        [draft.id]: {
                                          ...editState,
                                          modules: editState.modules.map((m, idx) =>
                                            idx === mIdx ? { ...m, title: e.target.value } : m
                                          ),
                                        },
                                      }))
                                    }
                                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {draft.compliance.checks.map((c) => (
                            <div
                              key={c.key}
                              className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs flex items-center gap-2"
                            >
                              <CheckCircle2
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  c.passed ? "text-emerald-400" : "text-rose-400"
                                }`}
                              />
                              <span className="truncate text-slate-200">{c.label}</span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                          <input
                            type="text"
                            value={approvalNotesById[draft.id] ?? ""}
                            onChange={(e) =>
                              setApprovalNotesById((prev) => ({
                                ...prev,
                                [draft.id]: e.target.value,
                              }))
                            }
                            placeholder="Optional SME attestation note for Nuvola curriculum reviewers..."
                            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            {!isInlineEditing && (
                              <button
                                type="button"
                                onClick={() => openInlineApprovalEditor(draft)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 px-3 py-2 text-xs font-semibold text-indigo-300 transition cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit Before Approve
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={decidingDraftId === draft.id}
                              onClick={() =>
                                handleApprovalDecision(
                                  draft,
                                  "approve_and_queue",
                                  isInlineEditing
                                )
                              }
                              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              {decidingDraftId === draft.id
                                ? "Signing..."
                                : isInlineEditing
                                  ? "Save Edits & Approve for Nuvola Review"
                                  : "Approve & Queue for Nuvola Review"}
                            </button>
                            <button
                              type="button"
                              disabled={decidingDraftId === draft.id}
                              onClick={() =>
                                handleApprovalDecision(draft, "request_changes", isInlineEditing)
                              }
                              className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition cursor-pointer"
                            >
                              Request Revisions
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Immutable Submission Receipt Log */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">
                  Immutable Submission Receipt Log ({receipts.length})
                </h3>
                <span className="text-xs text-slate-400">
                  SHA-256 attested receipts &amp; exportable TCOLE packages
                </span>
              </div>

              <div className="space-y-3">
                {receipts.map((receipt) => {
                  const linkedDraft = drafts.find((d) => d.id === receipt.draftId);
                  return (
                    <div
                      key={receipt.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              receipt.status === "queued_for_nuvola_review"
                                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                                : "border-rose-500/30 bg-rose-500/15 text-rose-300"
                            }`}
                          >
                            {receipt.status === "queued_for_nuvola_review"
                              ? "Queued for Nuvola Review"
                              : "Revisions Requested"}
                          </span>
                          <span className="font-mono text-xs font-semibold text-indigo-300">
                            {receipt.nuvolaQueueRef}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            sha256:{receipt.receiptHash.slice(0, 16)}…
                          </span>
                          {receipt.wasEdited && (
                            <span className="rounded-full border border-indigo-500/35 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                              SME Edited · Preference Pair
                            </span>
                          )}
                        </div>

                        <h4 className="text-sm font-semibold text-white">{receipt.draftTitle}</h4>
                        <p className="text-xs text-slate-400">
                          Signed off by{" "}
                          <span className="text-slate-200">{receipt.approvedBy}</span> ·{" "}
                          {receipt.targetCeHours} CE hrs · {receipt.complianceScore}% TCOLE score ·{" "}
                          {receipt.packageSummary.moduleCount} modules /{" "}
                          {receipt.packageSummary.examQuestionCount} exam items
                        </p>
                        {receipt.notes && (
                          <p className="text-xs text-slate-300/90 italic">
                            &ldquo;{receipt.notes}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {linkedDraft && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDownloadMarkdown(linkedDraft)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5 text-indigo-400" />
                              Markdown
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadJson(linkedDraft)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 cursor-pointer"
                            >
                              <FileCode2 className="h-3.5 w-3.5 text-emerald-400" />
                              JSON Package
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-950/90 py-5 px-4 sm:px-6 text-xs text-slate-400">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-200">nuvola-instructor-studio</span>
            <span>·</span>
            <span>Nuvola Academy Add-on · Hosted on AMOS Labs ECS</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="hover:text-indigo-300 transition inline-flex items-center gap-1"
            >
              Nuvola Academy /addons
              <ExternalLink className="h-3 w-3" />
            </a>
            <a href="/.well-known/agent.json" className="hover:text-indigo-300 transition">
              /.well-known/agent.json
            </a>
            <a href="/llms.txt" className="hover:text-indigo-300 transition">
              /llms.txt
            </a>
            <a href="/agent-context.md" className="hover:text-indigo-300 transition">
              /agent-context.md
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
