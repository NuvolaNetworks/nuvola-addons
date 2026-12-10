"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Globe2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import type {
  ApprovalQueueItem,
  ApprovalRouteId,
  FilingPacket,
  ImmutableReceipt,
  ReciprocityAnalysis,
  TargetStateCode,
} from "../lib/reciprocity/types.ts";

interface OfficerSessionView {
  memberId: string;
  officerName: string;
  memberEmail: string;
  badgeNumber: string;
  tcolePid: string;
  agencyName: string;
  homeState: string;
  academyName: string;
  academySlug: string;
  scopes: string[];
  returnUrl: string;
}

interface StateOverviewItem {
  code: TargetStateCode;
  name: string;
  postAuthority: string;
  requiredHours: number;
  cycleLabel: string;
  acceptedRoutes: ApprovalRouteId[];
  preferredRoute: ApprovalRouteId;
  preferredRouteLabel: string;
  projectedAcceptedHours: number;
  readinessPercent: number;
  missingTopicCount: number;
  status: ReciprocityAnalysis["status"];
}

interface PassportWorkspaceProps {
  initialSessionMode: "authenticated" | "sandbox";
  initialSession: OfficerSessionView;
  initialState: TargetStateCode;
  initialAnalysis: ReciprocityAnalysis;
  initialStatesOverview: StateOverviewItem[];
  initialRouteLabels: Record<ApprovalRouteId, string>;
  initialPackets: FilingPacket[];
  initialApprovals: ApprovalQueueItem[];
  initialReceipts: ImmutableReceipt[];
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function PassportWorkspace({
  initialSessionMode,
  initialSession,
  initialState,
  initialAnalysis,
  initialStatesOverview,
  initialRouteLabels,
  initialPackets,
  initialApprovals,
  initialReceipts,
}: PassportWorkspaceProps) {
  const [sessionMode, setSessionMode] = useState(initialSessionMode);
  const [session, setSession] = useState(initialSession);
  const [selectedState, setSelectedState] = useState<TargetStateCode>(initialState);
  const [analysis, setAnalysis] = useState<ReciprocityAnalysis>(initialAnalysis);
  const [statesOverview, setStatesOverview] = useState<StateOverviewItem[]>(
    initialStatesOverview
  );
  const [packets, setPackets] = useState<FilingPacket[]>(initialPackets);
  const [approvals, setApprovals] = useState<ApprovalQueueItem[]>(initialApprovals);
  const [receipts, setReceipts] = useState<ImmutableReceipt[]>(initialReceipts);

  const [loadingState, setLoadingState] = useState(false);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null
  );

  // Add Certificate form state
  const [showAddCert, setShowAddCert] = useState(false);
  const [certCode, setCertCode] = useState("");
  const [certTitle, setCertTitle] = useState("");
  const [certHours, setCertHours] = useState("4");
  const [certProvider, setCertProvider] = useState(
    "Classen-Buck Law Enforcement Training (Nuvola Academy)"
  );
  const [certTags, setCertTags] = useState("legal, de-escalation");
  const [certIadlest, setCertIadlest] = useState(true);
  const [certTxOnly, setCertTxOnly] = useState(false);

  // Packet generator state
  const [targetAgency, setTargetAgency] = useState("");
  const [preferredRoute, setPreferredRoute] = useState<ApprovalRouteId | "">("");
  const [pricingTier, setPricingTier] = useState<
    "$9/mo member" | "$29 one-time filing packet"
  >("$9/mo member");
  const [activePacketId, setActivePacketId] = useState<string | null>(
    initialPackets[0]?.id ?? null
  );
  const [packetTab, setPacketTab] = useState<"summary" | "markdown" | "json">(
    "summary"
  );

  // Officer approval notes keyed by approvalId
  const [officerNotes, setOfficerNotes] = useState<Record<string, string>>({});
  const [editingApprovalId, setEditingApprovalId] = useState<string | null>(null);
  const [editSummary, setEditSummary] = useState("");
  const [editTargetAgency, setEditTargetAgency] = useState("");
  const [editCoverSummary, setEditCoverSummary] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function hydrateSandboxOrSession() {
      try {
        const res = await fetch("/api/session", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        if (data.mode === "authenticated" || data.mode === "sandbox") {
          setSessionMode(data.mode);
        }
        if (data.session) {
          setSession(data.session);
        }
      } catch {
        // Keep initial SSR snapshot if offline
      }
    }
    void hydrateSandboxOrSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const activePacket =
    packets.find((p) => p.id === activePacketId) ?? packets[0] ?? null;

  const pendingApprovalsCount = approvals.filter(
    (a) => a.status === "pending_officer_signoff"
  ).length;

  function showToast(kind: "ok" | "error", text: string) {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  }

  async function refreshAll(targetStateCode: TargetStateCode) {
    const [recRes, pktRes] = await Promise.all([
      fetch(`/api/reciprocity?state=${targetStateCode}`, { cache: "no-store" }),
      fetch("/api/packets", { cache: "no-store" }),
    ]);

    if (recRes.ok) {
      const recData = await recRes.json();
      setAnalysis(recData.analysis);
      setStatesOverview(recData.statesOverview);
    }
    if (pktRes.ok) {
      const pktData = await pktRes.json();
      setPackets(pktData.packets);
      setApprovals(pktData.approvals);
      setReceipts(pktData.receipts);
    }
  }

  async function handleSelectState(code: TargetStateCode) {
    setSelectedState(code);
    setPreferredRoute("");
    setLoadingState(true);
    try {
      const res = await fetch(`/api/reciprocity?state=${code}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Could not load state reciprocity rules.");
      const data = await res.json();
      setAnalysis(data.analysis);
      setStatesOverview(data.statesOverview);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Failed to switch target state."
      );
    } finally {
      setLoadingState(false);
    }
  }

  async function handleAddCertificate(e: React.FormEvent) {
    e.preventDefault();
    setBusyMessage("Adding completed certificate & recalculating 10-state crosswalk…");
    try {
      const res = await fetch("/api/packets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_certificate",
          courseCode: certCode,
          title: certTitle,
          hours: Number(certHours),
          provider: certProvider,
          topicTags: certTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          iadlestNcp: certIadlest,
          txStateSpecificOnly: certTxOnly,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to add certificate.");

      await refreshAll(selectedState);
      setCertCode("");
      setCertTitle("");
      setCertHours("4");
      setShowAddCert(false);
      showToast(
        "ok",
        `Added ${data.certificate.courseCode} (${data.certificate.hours}h) and updated ${selectedState} POST crosswalk.`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Failed to add certificate."
      );
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleAssemblePacket() {
    setBusyMessage(
      `Assembling ${selectedState} POST reciprocity packet & parking in Officer Approval Queue…`
    );
    try {
      const res = await fetch("/api/packets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assemble_packet",
          targetState: selectedState,
          officerName: session.officerName,
          badgeNumber: session.badgeNumber,
          tcolePid: session.tcolePid,
          homeState: session.homeState,
          originatingAgency: session.agencyName,
          targetAgency:
            targetAgency.trim() ||
            `${analysis.targetState.name} Receiving Law Enforcement Agency`,
          approvalRoute: preferredRoute || undefined,
          pricingTier,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not assemble packet.");

      await refreshAll(selectedState);
      setActivePacketId(data.packet.id);
      setPacketTab("summary");
      setTargetAgency("");
      showToast(
        "ok",
        `Packet ${data.packet.id} assembled & parked in Officer Approval Queue (never auto-filed).`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Packet assembly failed."
      );
    } finally {
      setBusyMessage(null);
    }
  }

  function beginEditApproval(item: ApprovalQueueItem) {
    setEditingApprovalId(item.id);
    setEditSummary(item.summary);
    setEditTargetAgency(item.targetAgency);
    setEditCoverSummary(item.coverSummary);
  }

  async function handleApprovalDecision(
    approvalId: string,
    action: "approve" | "reject",
    editedPayload?: Record<string, unknown>
  ) {
    setBusyMessage(
      action === "approve"
        ? "Recording officer sign-off & emitting immutable SHA-256 receipt…"
        : "Marking packet for revision & logging receipt…"
    );
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approvalId,
          action,
          decidedBy: `${session.officerName} (Badge ${session.badgeNumber})`,
          officerNote: officerNotes[approvalId] || undefined,
          ...(editedPayload ? { editedPayload } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not record decision.");

      if (editingApprovalId === approvalId) {
        setEditingApprovalId(null);
      }
      await refreshAll(selectedState);
      showToast(
        "ok",
        action === "approve"
          ? `Signed & approved! Immutable receipt ${data.receipt.receiptHash.slice(0, 24)} recorded.`
          : `Revision requested. Receipt ${data.receipt.receiptHash.slice(0, 24)} recorded.`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Approval decision failed."
      );
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleSignOutSso() {
    await fetch("/api/nuvola/launch", { method: "DELETE" });
    const res = await fetch("/api/session", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setSessionMode(data.mode);
      setSession(data.session);
      await refreshAll(selectedState);
      showToast("ok", "Returned to Live Sandbox · Isolated Session.");
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* Top Nuvola SSO / Live Sandbox Banner */}
      {sessionMode === "authenticated" ? (
        <div className="border-b border-emerald-500/30 bg-emerald-950/40 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 font-semibold text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                Nuvola SSO · Verified
              </span>
              <span className="text-slate-200 font-medium">
                {session.officerName}
              </span>
              <span className="text-slate-400">
                Badge {session.badgeNumber} · {session.academyName}
              </span>
              <span className="hidden md:inline-flex items-center gap-1 text-emerald-300/90">
                Scopes: {session.scopes.join(", ") || "default"}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <a
                href={session.returnUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-emerald-200 hover:text-white font-medium"
              >
                Nuvola Academy /addons
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={handleSignOutSso}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/70 hover:bg-slate-800 px-2.5 py-1 text-slate-300 transition cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                Sandbox Mode
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="border-b border-indigo-500/30 bg-indigo-950/50 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 border border-indigo-400/40 px-2.5 py-0.5 font-semibold text-indigo-200">
                <Sparkles className="h-3.5 w-3.5" />
                Live Sandbox · Isolated Session
              </span>
              <span className="text-slate-200">
                Exploring in an isolated per-session sandbox as <strong>{session.officerName}</strong> (TCOLE PID #
                {session.tcolePid} · {session.academyName})
              </span>
            </div>
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600/90 hover:bg-indigo-500 px-3 py-1 font-semibold text-white transition"
            >
              Launch via Nuvola Academy /addons
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 flex items-center justify-center shadow-lg shadow-indigo-950/60">
              <Globe2 className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                  Multi-State Lateral &amp; Out-of-State CE Passport
                </h1>
                <span className="rounded-md bg-slate-800 border border-slate-700 px-2 py-0.5 text-[11px] font-mono text-indigo-300">
                  nuvola-ce-passport
                </span>
                {sessionMode === "sandbox" ? (
                  <span className="rounded-full bg-amber-500/15 border border-amber-400/35 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                    Live Sandbox · Isolated Session
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    Nuvola SSO · Verified
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-400">
                Nuvola Academy Add-on · 10-State POST Reciprocity Crosswalk &amp;
                Officer-Approved Filing Packets
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300">
              <Award className="h-3.5 w-3.5 text-sky-400" />
              $9/mo member · $29 one-time filing packet
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-emerald-300">
              <Lock className="h-3.5 w-3.5" />
              Zero Auto-Filing · Officer Sign-Off Required
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {toast ? (
          <div
            className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
              toast.kind === "ok"
                ? "border-emerald-500/40 bg-emerald-950/60 text-emerald-100"
                : "border-rose-500/40 bg-rose-950/60 text-rose-100"
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.kind === "ok" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs opacity-75 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {busyMessage ? (
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/50 px-4 py-2.5 text-xs text-indigo-200 flex items-center gap-2">
            <Clock className="h-4 w-4 animate-spin text-indigo-400" />
            {busyMessage}
          </div>
        ) : null}

        {/* KPI Overview Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
              <span>{analysis.targetState.code} POST Readiness</span>
              <Globe2 className="h-4 w-4 text-indigo-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-white">
                {analysis.readinessPercent}%
              </span>
              <span className="text-xs text-slate-400">
                ({analysis.projectedAcceptedHours}h / {analysis.requiredHours}h)
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 transition-all"
                style={{ width: `${analysis.readinessPercent}%` }}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
              <span>Transferable Credit Hours</span>
              <Award className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-emerald-300">
                {analysis.transferableHours}h
              </span>
              <span className="text-xs text-amber-300">
                +{analysis.conditionalHours}h agency sign-off
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              {analysis.ineligibleHours}h non-transferable TX-only statutory
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
              <span>Officer Approval Queue</span>
              <Shield className="h-4 w-4 text-amber-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-amber-300">
                {pendingApprovalsCount}
              </span>
              <span className="text-xs text-slate-400">
                awaiting explicit sign-off
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              {packets.filter((p) => p.status === "submitted").length} packet(s)
              signed &amp; dispatched
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
              <span>Immutable Audit Receipts</span>
              <ClipboardCheck className="h-4 w-4 text-sky-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-sky-300">
                {receipts.length}
              </span>
              <span className="text-xs text-slate-400">SHA-256 logged</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400 truncate">
              Latest: {receipts[0]?.receiptHash ?? "—"}
            </p>
          </div>
        </section>

        {/* Target State Selector & Reciprocity Explorer */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Globe2 className="h-5 w-5 text-indigo-400" />
                Target State Selector &amp; POST Reciprocity Explorer
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Select your lateral transfer or secondary license state to inspect
                POST hours, accepted approval routes, and topic gaps.
              </p>
            </div>
            <span className="text-xs text-slate-400">
              {loadingState ? "Updating state rules…" : "10 active POST jurisdictions"}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
            {statesOverview.map((st) => {
              const active = st.code === selectedState;
              return (
                <button
                  key={st.code}
                  type="button"
                  onClick={() => handleSelectState(st.code)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                    active
                      ? "border-indigo-400 bg-indigo-500/20 shadow-md shadow-indigo-950/60"
                      : "border-slate-800 bg-slate-950/70 hover:border-slate-700 hover:bg-slate-900"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-sm font-bold ${
                        active ? "text-white" : "text-slate-200"
                      }`}
                    >
                      {st.code}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        st.missingTopicCount === 0 && st.readinessPercent >= 100
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {st.readinessPercent}%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate mt-1">
                    {st.name}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {st.requiredHours}h req
                  </p>
                </button>
              );
            })}
          </div>

          {/* Selected State Detail */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
            <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-semibold text-white">
                      {analysis.targetState.name} ({analysis.targetState.code}) —{" "}
                      {analysis.targetState.postAuthority}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Cycle: <strong className="text-slate-200">{analysis.targetState.cycleLabel}</strong> ·
                    Turnaround: <strong className="text-slate-200">{analysis.targetState.turnaroundDays}</strong>
                  </p>
                </div>
                <a
                  href={analysis.targetState.portalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"
                >
                  POST Portal
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                {analysis.targetState.lateralNote}
              </p>

              <div className="space-y-1.5">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Accepted Approval Routes
                </p>
                <div className="flex flex-wrap gap-2">
                  {analysis.targetState.acceptedRoutes.map((routeId) => {
                    const isRecommended = routeId === analysis.recommendedRoute;
                    return (
                      <span
                        key={routeId}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                          isRecommended
                            ? "border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
                            : "border-slate-700 bg-slate-900 text-slate-300"
                        }`}
                      >
                        {isRecommended ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-indigo-300" />
                        ) : null}
                        {initialRouteLabels[routeId]}
                        {isRecommended ? " (Recommended)" : ""}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-400">
                <span>
                  Filing Email:{" "}
                  <code className="text-sky-300">
                    {analysis.targetState.submissionEmail}
                  </code>
                </span>
                <span>
                  Chief / Training Officer Signature:{" "}
                  <strong className="text-slate-200">
                    {analysis.targetState.requiresAgencyChiefSignature
                      ? "Required"
                      : "Optional"}
                  </strong>
                </span>
                <span>
                  IADLEST NCP Fast-Track:{" "}
                  <strong
                    className={
                      analysis.targetState.acceptsIadlestNcp
                        ? "text-emerald-300"
                        : "text-amber-300"
                    }
                  >
                    {analysis.targetState.acceptsIadlestNcp ? "Accepted" : "Manual Syllabus Review"}
                  </strong>
                </span>
              </div>
            </div>

            {/* Mandatory Topics / Gap Warnings */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                {analysis.missingTopics.length > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                )}
                Mandatory Topic Audit ({analysis.targetState.code})
              </h3>

              {analysis.missingTopics.length === 0 ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 space-y-1">
                  <p className="font-semibold">All mandatory topics covered!</p>
                  <p className="text-emerald-200/80">
                    Your completed Nuvola / TCOLE certificates satisfy every
                    mandated topic category for {analysis.targetState.name} POST.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {analysis.missingTopics.map((gap) => (
                    <div
                      key={gap.topicId}
                      className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold text-amber-200">
                        <span>{gap.label}</span>
                        <span className="shrink-0 text-amber-300">
                          -{gap.missingHours}h
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300">
                        Recommended Nuvola course:{" "}
                        <span className="text-indigo-300">
                          {gap.recommendedNuvolaCourse}
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {analysis.remainingHoursNeeded > 0 ? (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                  <strong>{analysis.remainingHoursNeeded}h additional CE</strong>{" "}
                  needed to reach {analysis.targetState.name}&apos;s{" "}
                  {analysis.requiredHours}-hour cycle minimum.
                </div>
              ) : null}
            </div>
          </div>
        </section>

        {/* Completed Certificates -> Target State Crosswalk Table */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <FileText className="h-5 w-5 text-sky-400" />
                Completed Certificates → {analysis.targetState.code} POST Crosswalk
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Maps each completed Classen-Buck / Nuvola Academy &amp; TCOLE
                certificate to {analysis.targetState.postAuthority} credit categories.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddCert((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {showAddCert ? "Close Certificate Form" : "Add Certificate"}
            </button>
          </div>

          {showAddCert ? (
            <form
              onSubmit={handleAddCertificate}
              className="rounded-xl border border-indigo-500/30 bg-slate-950/90 p-4 grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs"
            >
              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  Course Code *
                </label>
                <input
                  required
                  value={certCode}
                  onChange={(e) => setCertCode(e.target.value)}
                  placeholder="e.g. TCOLE #3277 or NUV-EVOC-204"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-slate-300 font-medium mb-1">
                  Course Title *
                </label>
                <input
                  required
                  value={certTitle}
                  onChange={(e) => setCertTitle(e.target.value)}
                  placeholder="e.g. Domestic Violence & Lethality Assessment"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  Credit Hours *
                </label>
                <input
                  required
                  type="number"
                  min="0.5"
                  step="0.5"
                  value={certHours}
                  onChange={(e) => setCertHours(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  Training Provider
                </label>
                <input
                  value={certProvider}
                  onChange={(e) => setCertProvider(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  Topic Tags (comma-separated)
                </label>
                <input
                  value={certTags}
                  onChange={(e) => setCertTags(e.target.value)}
                  placeholder="domestic-violence, firearms, evoc, legal"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="md:col-span-2 flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={certIadlest}
                    onChange={(e) => setCertIadlest(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-indigo-500"
                  />
                  IADLEST NCP Certified Course
                </label>
                <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={certTxOnly}
                    onChange={(e) => setCertTxOnly(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-amber-500"
                  />
                  Texas-Only Statutory Update (non-transferable)
                </label>
              </div>
              <div className="flex justify-end items-center">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 font-semibold text-white transition cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Save Certificate
                </button>
              </div>
            </form>
          ) : null}

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/90 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Certificate / Course</th>
                  <th className="px-4 py-3">Completed</th>
                  <th className="px-4 py-3 text-right">Hrs</th>
                  <th className="px-4 py-3">{analysis.targetState.code} Mapping</th>
                  <th className="px-4 py-3">Eligibility</th>
                  <th className="px-4 py-3">Reciprocity Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
                {analysis.crosswalk.map((row) => (
                  <tr
                    key={row.certificate.id}
                    className="hover:bg-slate-800/35 transition"
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-indigo-300">
                          {row.certificate.courseCode}
                        </span>
                        {row.certificate.iadlestNcp ? (
                          <span className="rounded bg-sky-500/15 border border-sky-400/30 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                            IADLEST NCP
                          </span>
                        ) : null}
                      </div>
                      <p className="font-medium text-slate-100 mt-0.5">
                        {row.certificate.title}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Cert #{row.certificate.certificateNumber}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top text-slate-300 whitespace-nowrap">
                      {row.certificate.completedAt}
                    </td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      <span className="font-semibold text-white">
                        {row.mappedCreditHours}h
                      </span>
                      <span className="text-slate-500">
                        {" "}
                        / {row.certificate.hours}h
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="text-slate-200 font-medium">
                        {row.targetCategory}
                      </p>
                      {row.matchedMandatoryTopics.length > 0 ? (
                        <p className="text-[11px] text-emerald-300/90 mt-0.5">
                          Covers: {row.matchedMandatoryTopics.join(", ")}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      {row.eligibility === "eligible" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Transferable
                        </span>
                      ) : row.eligibility === "conditional" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/35 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                          <AlertTriangle className="h-3 w-3" />
                          Agency Sign-Off
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-400/35 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
                          <XCircle className="h-3 w-3" />
                          TX-Only
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-slate-400 max-w-xs">
                      {row.rationale}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Packet Generator + Live Packet Inspector */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: 1-Click Generator */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Send className="h-5 w-5 text-indigo-400" />
                  1-Click POST Filing Packet Generator
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Compiles your cover sheet, syllabus crosswalk, agency signature
                  blocks, and checklist for {analysis.targetState.name} POST.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Receiving / Target Agency ({analysis.targetState.code})
                  </label>
                  <input
                    value={targetAgency}
                    onChange={(e) => setTargetAgency(e.target.value)}
                    placeholder={`e.g. ${analysis.targetState.name} Municipal Police Department`}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Filing Route
                  </label>
                  <select
                    value={preferredRoute}
                    onChange={(e) =>
                      setPreferredRoute(e.target.value as ApprovalRouteId | "")
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">
                      Recommended: {analysis.recommendedRouteLabel}
                    </option>
                    {analysis.targetState.acceptedRoutes.map((routeId) => (
                      <option key={routeId} value={routeId}>
                        {initialRouteLabels[routeId]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Nuvola Billing Tier
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      ["$9/mo member", "$29 one-time filing packet"] as const
                    ).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setPricingTier(tier)}
                        className={`rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                          pricingTier === tier
                            ? "border-indigo-400 bg-indigo-500/20 text-white font-semibold"
                            : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                        }`}
                      >
                        {tier}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  <strong>Officer Governance Rail:</strong> Generating a packet
                  parks it in the <em>Officer Approval Queue</em>. Nothing is
                  emailed or submitted to {analysis.targetState.postAuthority}{" "}
                  until you explicitly review and sign off.
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAssemblePacket}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 transition cursor-pointer"
            >
              <FileText className="h-4 w-4" />
              Assemble {analysis.targetState.code} POST Filing Packet (
              {analysis.projectedAcceptedHours}h)
            </button>
          </div>

          {/* Right: Packet Preview & Download */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Packet Inspector &amp; Export
                </h2>
                <p className="text-xs text-slate-400">
                  Switch between saved packets and export print-ready Markdown or
                  structured JSON.
                </p>
              </div>
              {activePacket ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `${activePacket.id}.md`,
                        activePacket.markdown,
                        "text/markdown;charset=utf-8"
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 transition cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    .md
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `${activePacket.id}.json`,
                        JSON.stringify(activePacket, null, 2),
                        "application/json;charset=utf-8"
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 transition cursor-pointer"
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    .json
                  </button>
                </div>
              ) : null}
            </div>

            {/* Saved Packet Selector Pills */}
            <div className="flex flex-wrap gap-2">
              {packets.map((pkt) => (
                <button
                  key={pkt.id}
                  type="button"
                  onClick={() => setActivePacketId(pkt.id)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs transition cursor-pointer flex items-center gap-2 ${
                    activePacket?.id === pkt.id
                      ? "border-indigo-400 bg-indigo-500/20 text-white"
                      : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  <span className="font-mono font-semibold">{pkt.targetState}</span>
                  <span>{pkt.id}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      pkt.status === "submitted"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : pkt.status === "revision_requested"
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-amber-500/20 text-amber-300"
                    }`}
                  >
                    {pkt.status === "submitted"
                      ? "Signed & Filed"
                      : pkt.status === "revision_requested"
                        ? "Revision"
                        : "Awaiting Sign-Off"}
                  </span>
                </button>
              ))}
            </div>

            {activePacket ? (
              <div className="space-y-3">
                <div className="flex items-center gap-1 border-b border-slate-800 pb-2 text-xs">
                  {(
                    [
                      ["summary", "Cover Sheet & Checklist"],
                      ["markdown", "Printable Markdown"],
                      ["json", "Machine JSON"],
                    ] as const
                  ).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => setPacketTab(tabId)}
                      className={`rounded-lg px-3 py-1.5 font-medium transition cursor-pointer ${
                        packetTab === tabId
                          ? "bg-slate-800 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {packetTab === "summary" ? (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                      <div>
                        <p className="text-slate-400">Officer &amp; Badge</p>
                        <p className="text-slate-100 font-semibold mt-0.5">
                          {activePacket.officerName} ({activePacket.badgeNumber})
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Target POST Board</p>
                        <p className="text-slate-100 font-semibold mt-0.5">
                          {activePacket.postAuthority}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Receiving Agency</p>
                        <p className="text-slate-100 font-medium mt-0.5">
                          {activePacket.targetAgency}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Destination &amp; Route</p>
                        <p className="text-sky-300 font-mono mt-0.5">
                          {activePacket.submissionEmail}
                        </p>
                        <p className="text-slate-400">
                          {activePacket.approvalRouteLabel}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                        <p className="font-semibold text-slate-200 mb-2">
                          Required Signatures
                        </p>
                        <ul className="space-y-1.5 text-slate-300">
                          {activePacket.requiredSignatures.map((sig) => (
                            <li key={sig} className="flex items-start gap-2">
                              <CheckCircle2 className="h-3.5 w-3.5 text-indigo-400 shrink-0 mt-0.5" />
                              <span>{sig}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                        <p className="font-semibold text-slate-200 mb-2">
                          Submission Checklist
                        </p>
                        <ul className="space-y-1.5 text-slate-300">
                          {activePacket.submissionChecklist.map((item) => (
                            <li key={item} className="flex items-start gap-2">
                              <span className="text-sky-400">•</span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                ) : packetTab === "markdown" ? (
                  <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-[11px] leading-relaxed text-slate-200 font-mono whitespace-pre-wrap">
                    {activePacket.markdown}
                  </pre>
                ) : (
                  <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-[11px] leading-relaxed text-sky-200 font-mono">
                    {JSON.stringify(activePacket, null, 2)}
                  </pre>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                No filing packets assembled yet. Generate one on the left.
              </p>
            )}
          </div>
        </section>

        {/* Officer Approval Queue & Immutable Receipt Log */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Approval Queue */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Shield className="h-5 w-5 text-amber-400" />
                  Officer Approval Queue
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Every external POST submission is held here for explicit officer
                  attestation and sign-off.
                </p>
              </div>
              <span className="rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                {pendingApprovalsCount} pending
              </span>
            </div>

            <div className="space-y-3">
              {approvals.map((item) => {
                const isPending = item.status === "pending_officer_signoff";
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-4 space-y-3 ${
                      isPending
                        ? "border-amber-500/35 bg-slate-950/90"
                        : "border-slate-800 bg-slate-950/50"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-indigo-500/20 border border-indigo-400/30 px-2 py-0.5 text-[11px] font-mono font-bold text-indigo-200">
                            {item.targetState} POST
                          </span>
                          <span className="text-xs font-mono text-slate-400">
                            {item.packetId}
                          </span>
                          {item.wasEdited ? (
                            <span className="rounded bg-indigo-500/20 border border-indigo-400/30 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200">
                              Officer Edited
                            </span>
                          ) : null}
                        </div>
                        <p className="text-sm font-medium text-white mt-1.5">
                          {item.summary}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Destination:{" "}
                          <code className="text-sky-300">{item.destination}</code> ·{" "}
                          {item.hoursClaimed}h claimed
                        </p>
                      </div>

                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.status === "approved_submitted"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                            : item.status === "rejected_revision"
                              ? "bg-rose-500/15 text-rose-300 border border-rose-400/30"
                              : "bg-amber-500/15 text-amber-300 border border-amber-400/30"
                        }`}
                      >
                        {item.status === "approved_submitted"
                          ? "Officer Approved & Filed"
                          : item.status === "rejected_revision"
                            ? "Revision Requested"
                            : "Pending Officer Sign-Off"}
                      </span>
                    </div>

                    {isPending && editingApprovalId === item.id ? (
                      <div className="space-y-2.5 rounded-xl border border-indigo-500/30 bg-slate-900/90 p-3 text-xs">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                            Edit Filing Summary
                          </label>
                          <input
                            value={editSummary}
                            onChange={(e) => setEditSummary(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                            Edit Receiving Target Agency
                          </label>
                          <input
                            value={editTargetAgency}
                            onChange={(e) => setEditTargetAgency(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                            Edit Executive Cover Summary
                          </label>
                          <textarea
                            rows={3}
                            value={editCoverSummary}
                            onChange={(e) => setEditCoverSummary(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                        <input
                          value={officerNotes[item.id] ?? ""}
                          onChange={(e) =>
                            setOfficerNotes((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional officer attestation rationale"
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                        />
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleApprovalDecision(item.id, "approve", {
                                summary: editSummary,
                                targetAgency: editTargetAgency,
                                coverSummary: editCoverSummary,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Save Edits &amp; Approve Filing
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingApprovalId(null)}
                            className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : isPending ? (
                      <div className="space-y-2.5 pt-1">
                        <input
                          value={officerNotes[item.id] ?? ""}
                          onChange={(e) =>
                            setOfficerNotes((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional officer attestation note (e.g. Chief signature attached, syllabus verified)"
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleApprovalDecision(item.id, "approve")
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Sign &amp; Approve Filing
                          </button>
                          <button
                            type="button"
                            onClick={() => beginEditApproval(item)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit before Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleApprovalDecision(item.id, "reject")
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Request Revision
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-xs text-slate-300 space-y-1">
                        <p>
                          <strong>Signed by:</strong> {item.decidedBy}
                        </p>
                        {item.officerNote ? (
                          <p className="text-slate-400">{item.officerNote}</p>
                        ) : null}
                        {item.receiptHash ? (
                          <p className="font-mono text-[11px] text-emerald-300">
                            Receipt: {item.receiptHash}
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Immutable Receipt Log */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-sky-400" />
                Immutable Receipt Log
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Every certificate addition, packet assembly, and officer sign-off
                emits a verifiable SHA-256 audit receipt.
              </p>
            </div>

            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {receipts.map((rcpt) => (
                <div
                  key={rcpt.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-sky-300">
                      {rcpt.receiptHash}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {new Date(rcpt.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-slate-200 leading-relaxed">
                    {rcpt.summary}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Actor: {rcpt.actor}</span>
                    {rcpt.targetState ? (
                      <span className="font-mono text-indigo-300">
                        {rcpt.targetState}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-950 px-4 sm:px-6 py-5 mt-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <div>
            <span className="font-semibold text-slate-200">
              Multi-State Lateral &amp; Out-of-State CE Passport
            </span>{" "}
            · Hosted on AMOS ECS · Nuvola Academy Ecosystem (80/20 Payout Ledger)
          </div>
          <nav className="flex flex-wrap items-center gap-4">
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="hover:text-indigo-300 transition inline-flex items-center gap-1"
            >
              Nuvola Academy /addons
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="/.well-known/agent.json"
              className="hover:text-indigo-300 transition font-mono"
            >
              /.well-known/agent.json
            </a>
            <a
              href="/llms.txt"
              className="hover:text-indigo-300 transition font-mono"
            >
              /llms.txt
            </a>
            <a
              href="/agent-context.md"
              className="hover:text-indigo-300 transition font-mono"
            >
              /agent-context.md
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
