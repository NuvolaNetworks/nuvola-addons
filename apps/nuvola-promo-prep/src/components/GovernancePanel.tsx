"use client";

import { useState } from "react";
import {
  CheckCircle2,
  FileCheck2,
  Loader2,
  Plus,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { ApprovalQueueItem, AuditReceipt } from "@/lib/promo/store";

interface GovernancePanelProps {
  approvals: ApprovalQueueItem[];
  receipts: AuditReceipt[];
  academyName: string;
  onUpdated: (next: { approvals: ApprovalQueueItem[]; receipts: AuditReceipt[] }) => void;
}

export function GovernancePanel({
  approvals,
  receipts,
  academyName,
  onUpdated,
}: GovernancePanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const pendingCount = approvals.filter((a) => a.status === "pending").length;

  async function handleResolve(id: string, decision: "approved" | "rejected") {
    setBusyId(id);
    try {
      const res = await fetch("/api/governance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "resolve", id, decision }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.governance) {
        onUpdated(data.governance);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleQueueDigest() {
    setCreating(true);
    try {
      const res = await fetch("/api/governance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "create",
          actionType: "agency_readiness_digest",
          title: `Dispatch Promotional Readiness Brief — ${academyName}`,
          summary:
            "AI Coach drafted a 5-domain statutory readiness digest with weakest-citation heat map for the agency Training Sergeant. Requires human approval prior to external email/Nuvola dispatch.",
          targetAgency: academyName,
          riskLevel: "medium",
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.governance) {
        onUpdated(data.governance);
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Human Approval Queue */}
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-white">
                AMOS Human Approval Queue
              </h2>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                {pendingCount} Pending
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Consequential agency actions (cohort digests, remediation assignments, roster exports) require explicit human sign-off.
            </p>
          </div>
          <button
            type="button"
            disabled={creating}
            onClick={handleQueueDigest}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
          >
            {creating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Queue Agency Readiness Brief
          </button>
        </div>

        <div className="space-y-3">
          {approvals.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                      item.status === "pending"
                        ? "bg-amber-500/15 text-amber-300"
                        : item.status === "approved"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {item.status}
                  </span>
                  <span className="font-mono text-xs text-slate-500">{item.id}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                    {item.riskLevel} risk
                  </span>
                </div>
                <span className="text-xs text-slate-500">{item.targetAgency}</span>
              </div>

              <h3 className="mt-2 text-sm font-semibold text-white">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{item.summary}</p>

              {item.status === "pending" ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleResolve(item.id, "approved")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {busyId === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Approve &amp; Issue Receipt
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleResolve(item.id, "rejected")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2 text-[11px] text-slate-400">
                  <span>Reviewed by {item.resolvedBy}</span>
                  {item.receiptHash && (
                    <span className="font-mono text-indigo-300">
                      sha256:{item.receiptHash}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Immutable Audit Receipt Log */}
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-6 lg:col-span-5">
        <div className="border-b border-slate-800 pb-4">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <FileCheck2 className="h-5 w-5 text-emerald-400" />
            Immutable Receipt Log
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Cryptographic SHA-256 receipts for exam attempts, MCP tool writes, and governance decisions.
          </p>
        </div>

        <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
          {receipts.map((rcpt) => (
            <div
              key={rcpt.id}
              className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-emerald-300">
                  {rcpt.action}
                </span>
                <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                  #{rcpt.hash}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-300">{rcpt.details}</p>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                <span>{rcpt.actor}</span>
                <span>{new Date(rcpt.timestamp).toLocaleString()}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
