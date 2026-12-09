"use client";

import { useState } from "react";
import {
  X,
  Printer,
  Download,
  FileText,
  FileJson,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Hash,
} from "lucide-react";
import type { InspectionBinder } from "@/lib/audit/store";

interface InspectionBinderModalProps {
  binder: InspectionBinder;
  onClose: () => void;
}

export function InspectionBinderModal({ binder, onClose }: InspectionBinderModalProps) {
  const [activeTab, setActiveTab] = useState<"report" | "markdown" | "json">("report");

  function downloadFile(content: string, filename: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handleDownloadMarkdown() {
    downloadFile(binder.markdown, `${binder.binderId}.md`, "text/markdown;charset=utf-8");
  }

  function handleDownloadJson() {
    downloadFile(
      JSON.stringify(binder, null, 2),
      `${binder.binderId}.json`,
      "application/json;charset=utf-8"
    );
  }

  function handlePrint() {
    setActiveTab("report");
    setTimeout(() => {
      window.print();
    }, 60);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-6 print:static print:block print:bg-white print:p-0">
      <div className="print-only-binder flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl print:max-h-none print:max-w-none print:rounded-none print:border-0 print:bg-white print:shadow-none">
        {/* Top Modal Controls (hidden on print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/70 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                TCOLE / State POST Inspection Readiness Binder
              </h2>
              <p className="text-xs text-slate-400">
                <span className="font-mono text-indigo-300">{binder.binderId}</span> ·{" "}
                {binder.agency.name} ({binder.agency.tcoleAgencyNumber})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-500"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Binder
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Markdown (.md)
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              <FileJson className="h-3.5 w-3.5" />
              JSON (.json)
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close binder modal"
              className="rounded-lg border border-slate-800 p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tab Bar (hidden on print) */}
        <div className="no-print flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-5 py-2">
          <div className="flex gap-1">
            {(
              [
                { id: "report", label: "Formatted Inspection Binder", icon: FileText },
                { id: "markdown", label: "Markdown Source", icon: FileText },
                { id: "json", label: "Structured JSON", icon: FileJson },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/40"
                      : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="hidden items-center gap-1.5 text-[11px] text-slate-400 sm:flex">
            <Hash className="h-3.5 w-3.5 text-emerald-400" />
            <span className="font-mono">SHA-256: {binder.integritySha256.slice(0, 16)}…</span>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 print:overflow-visible print:p-0">
          {activeTab === "report" && (
            <div className="space-y-6 rounded-xl bg-white p-6 text-slate-900 shadow-inner print:rounded-none print:p-0 print:shadow-none">
              {/* Executive Binder Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
                <div>
                  <p className="text-[11px] font-bold tracking-widest text-indigo-700 uppercase">
                    TCOLE / State POST Inspection Readiness Binder
                  </p>
                  <h3 className="mt-1 text-2xl font-bold text-slate-950">
                    {binder.agency.name}
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Agency ID: <span className="font-mono font-semibold">{binder.agency.tcoleAgencyNumber}</span> ·{" "}
                    {binder.agency.cityState} · {binder.agency.cycleLabel} ({binder.agency.cycleStart} –{" "}
                    {binder.agency.cycleEnd})
                  </p>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <p className="font-mono font-semibold text-slate-900">{binder.binderId}</p>
                  <p>Generated: {new Date(binder.generatedAt).toLocaleString()}</p>
                  <p>Prepared by: {binder.requestedBy}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">
                    SHA-256: {binder.integritySha256.slice(0, 24)}
                  </p>
                </div>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">
                    Roster Compliance
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">
                    {binder.metrics.compliancePct}%
                  </p>
                  <p className="text-xs text-slate-600">
                    {binder.metrics.compliantCount} of {binder.metrics.totalOfficers} sworn officers
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">At Risk</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
                    {binder.metrics.atRiskCount}
                  </p>
                  <p className="text-xs text-slate-600">Approaching cycle gap</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Non-Compliant</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-rose-700">
                    {binder.metrics.nonCompliantCount}
                  </p>
                  <p className="text-xs text-slate-600">Immediate remediation</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">
                    Missing Cycle Hours
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">
                    {binder.metrics.totalMissingHours} hrs
                  </p>
                  <p className="text-xs text-slate-600">Across entire roster</p>
                </div>
              </div>

              {/* Officer PID & Roster Verification Checklist */}
              <div>
                <h4 className="text-sm font-bold tracking-wide text-slate-900 uppercase">
                  1. Officer PID &amp; Roster Verification Checklist
                </h4>
                <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-[11px] font-semibold text-slate-700 uppercase">
                      <tr>
                        <th className="px-3 py-2">TCOLE PID</th>
                        <th className="px-3 py-2">Officer</th>
                        <th className="px-3 py-2">Division</th>
                        <th className="px-3 py-2">Cycle Hrs</th>
                        <th className="px-3 py-2">Mandated</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Outstanding Mandated Courses</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {binder.rosterChecklist.map((row) => (
                        <tr key={row.pid}>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                            {row.pid}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {row.rank} {row.name}
                            <div className="text-[10px] text-slate-500">{row.badgeNumber}</div>
                          </td>
                          <td className="px-3 py-2 text-slate-700">{row.division}</td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-900">
                            {row.cycleHoursCompleted}/{row.cycleHoursRequired}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-700">
                            {row.mandatedCompletedCount}/{row.mandatedTotalCount}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                row.status === "compliant"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : row.status === "at_risk"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-rose-100 text-rose-800"
                              }`}
                            >
                              {row.status.replace("_", " ")}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {row.missingCourses.length > 0 ? row.missingCourses.join("; ") : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Open Remediation Plan */}
              <div>
                <h4 className="text-sm font-bold tracking-wide text-slate-900 uppercase">
                  2. Open Remediation Plan
                </h4>
                {binder.remediationPlan.length === 0 ? (
                  <div className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>All sworn officers on the roster are 100% compliant for this training unit.</span>
                  </div>
                ) : (
                  <div className="mt-2 space-y-2">
                    {binder.remediationPlan.map((item) => (
                      <div
                        key={item.officerPid}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-semibold text-slate-900">
                            <AlertTriangle
                              className={`h-3.5 w-3.5 ${
                                item.priority === "P1-URGENT" ? "text-rose-600" : "text-amber-600"
                              }`}
                            />
                            <span>
                              [{item.priority}] {item.rank} {item.officerName} (PID #{item.officerPid},{" "}
                              {item.division})
                            </span>
                          </div>
                          <span className="font-mono text-[11px] font-semibold text-slate-700">
                            Missing {item.missingHours} hrs · Target: {item.targetCompletionDate}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-700">
                          <strong>Deficits:</strong>{" "}
                          {item.missingCourses.length > 0
                            ? item.missingCourses.join(", ")
                            : "Elective hours deficit"}
                        </p>
                        <p className="mt-0.5 text-slate-600">{item.recommendedAction}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Course Completion Receipts Summary */}
              <div>
                <h4 className="text-sm font-bold tracking-wide text-slate-900 uppercase">
                  3. Verified Mandated Course Completion Receipts ({binder.completionReceipts.length})
                </h4>
                <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-slate-200 print:max-h-none print:overflow-visible">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-[11px] font-semibold text-slate-700 uppercase">
                      <tr>
                        <th className="px-3 py-1.5">PID</th>
                        <th className="px-3 py-1.5">Officer</th>
                        <th className="px-3 py-1.5">Course</th>
                        <th className="px-3 py-1.5">Hrs</th>
                        <th className="px-3 py-1.5">Completed</th>
                        <th className="px-3 py-1.5">Certificate ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {binder.completionReceipts.map((rcpt) => (
                        <tr key={`${rcpt.officerPid}-${rcpt.certificateId}`}>
                          <td className="px-3 py-1.5 font-mono">{rcpt.officerPid}</td>
                          <td className="px-3 py-1.5">{rcpt.officerName}</td>
                          <td className="px-3 py-1.5">
                            {rcpt.courseCode} {rcpt.courseTitle}
                          </td>
                          <td className="px-3 py-1.5 tabular-nums">{rcpt.hours}</td>
                          <td className="px-3 py-1.5 font-mono">{rcpt.completedAt}</td>
                          <td className="px-3 py-1.5 font-mono text-[11px] text-slate-700">
                            {rcpt.certificateId}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Attestation Signature Block */}
              <div className="grid gap-6 border-t border-slate-300 pt-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Agency Head: {binder.agency.chiefOrSheriff}
                  </p>
                  <div className="mt-6 border-b border-slate-400" />
                  <p className="mt-1 text-[11px] text-slate-500">Signature &amp; Date</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Training Coordinator: {binder.agency.trainingCoordinator}
                  </p>
                  <div className="mt-6 border-b border-slate-400" />
                  <p className="mt-1 text-[11px] text-slate-500">Signature &amp; Date</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "markdown" && (
            <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
              {binder.markdown}
            </pre>
          )}

          {activeTab === "json" && (
            <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-200">
              {JSON.stringify(binder, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
