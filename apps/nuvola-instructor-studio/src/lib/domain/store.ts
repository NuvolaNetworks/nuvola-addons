import { createHash, randomUUID } from "node:crypto";
import { evaluateTcoleCompliance, scaffoldTcoleCourse, slugifyTitle } from "./tcole.ts";
import type {
  CourseDraft,
  CourseModule,
  DemandGap,
  ExamQuestion,
  SubmissionReceipt,
} from "./types.ts";

interface StudioStoreState {
  demandGaps: DemandGap[];
  drafts: CourseDraft[];
  receipts: SubmissionReceipt[];
}

function buildSeedDemandGaps(): DemandGap[] {
  return [
    {
      id: "dem-tx-leg-2027",
      slug: "texas-legislative-update-2027",
      title: "Texas Legislative Update 2027",
      tcoleSubjectArea: "State & Federal Legislative Updates",
      tcoleCourseCodeHint: "TCOLE #3189 (2027 Cycle)",
      demandScore: 98,
      learnerRequests: 412,
      agencyRequests: 29,
      targetCeHours: 4,
      estimatedMonthlyPoolUsd: 1420,
      reviewBountyUsd: 350,
      urgency: "critical",
      targetAudience: "All Texas Peace Officers, Telecommunicators & Patrol Supervisors",
      statutoryHooks: [
        "Tex. Occ. Code § 1701.253 (Mandatory Legislative Update Mandate)",
        "Tex. Code Crim. Proc. Art. 2A.001 & Art. 14.03 (Arrest Authority Updates)",
        "Tex. Penal Code Ch. 38 & Ch. 46 (2025–2027 Amendments)",
        "37 TAC § 218.3 (4-Hour Biennial Legislative Requirement)",
      ],
      learnerPainPoints: [
        "Agencies need clear side-by-side 'old law vs. new law' patrol examples",
        "High failure rate on misdemeanor vs. state jail felony threshold shifts",
        "Supervisors want ready-to-use roll-call cheat sheets with effective dates",
      ],
      suggestedObjectives: [
        "Identify major Texas Penal Code and Code of Criminal Procedure amendments taking effect in the 2025–2027 legislative cycle.",
        "Differentiate updated warrantless arrest thresholds and magistrate admonishment procedures on routine patrol calls.",
        "Apply revised statutory definitions to high-frequency traffic, family violence, and weapons scenarios.",
        "Document newly mandated statutory elements cleanly in RMS narratives and probable cause affidavits.",
      ],
      updatedAt: "2026-12-09T14:00:00Z",
    },
    {
      id: "dem-alzheimers-dementia",
      slug: "alzheimers-dementia-patrol-response",
      title: "Alzheimer's & Dementia Patrol Response",
      tcoleSubjectArea: "Crisis Intervention & Special Populations",
      tcoleCourseCodeHint: "TCOLE #3844 (Special Populations)",
      demandScore: 94,
      learnerRequests: 338,
      agencyRequests: 24,
      targetCeHours: 2,
      estimatedMonthlyPoolUsd: 960,
      reviewBountyUsd: 250,
      urgency: "critical",
      targetAudience: "Patrol Officers, Crisis Intervention Teams & Community Policing Units",
      statutoryHooks: [
        "Tex. Occ. Code § 1701.253(q) (Alzheimer's & Dementia Response Training)",
        "Tex. Gov't Code Ch. 411, Subch. M (Texas Silver Alert Network Criteria)",
        "Tex. Health & Safety Code Ch. 573 (Emergency Detention vs. Safe Return)",
        "37 TAC § 218.3 (TCOLE Continuing Education Documentation)",
      ],
      learnerPainPoints: [
        "Officers confuse sundowning/disorientation with intoxication or noncompliance",
        "Silver Alert activation criteria and missing-adult timelines are frequently missed",
        "Caregiver handoff documentation and APS referral workflows need step-by-step drills",
      ],
      suggestedObjectives: [
        "Identify behavioral and cognitive indicators of Alzheimer's disease and related dementias during patrol contacts.",
        "Apply low-stimulation verbal de-escalation techniques to reduce agitation without unnecessary force.",
        "Execute Texas Silver Alert activation criteria and structured missing-person search priorities.",
        "Document caregiver verification, medical-alert identifiers, and Adult Protective Services referrals accurately.",
      ],
      updatedAt: "2026-12-09T13:30:00Z",
    },
    {
      id: "dem-digital-evidence",
      slug: "advanced-digital-evidence-preservation",
      title: "Advanced Digital Evidence Preservation",
      tcoleSubjectArea: "Digital Evidence & Cyber Investigations",
      tcoleCourseCodeHint: "TCOLE #3279 (Digital Forensics)",
      demandScore: 91,
      learnerRequests: 289,
      agencyRequests: 19,
      targetCeHours: 4,
      estimatedMonthlyPoolUsd: 1280,
      reviewBountyUsd: 350,
      urgency: "high",
      targetAudience: "Detectives, Patrol Investigators, Digital Forensics Liaisons",
      statutoryHooks: [
        "Tex. Code Crim. Proc. Art. 18.0215 & Art. 18B (Cellular & Cloud Warrants)",
        "18 U.S.C. § 2703(f) (Stored Communications Act Preservation Letters)",
        "Tex. Rules of Evidence Rule 901 & Rule 902(13)–(14) (Hash Authentication)",
        "37 TAC § 218.3 (Continuing Education Standards)",
      ],
      learnerPainPoints: [
        "Remote device wipes occur before Faraday isolation or preservation letters are issued",
        "Prosecutors reject screenshots lacking SHA-256 hashes and metadata logs",
        "Warrant particularity mistakes trigger Fourth Amendment suppression motions",
      ],
      suggestedObjectives: [
        "Preserve volatile mobile, IoT, and vehicle infotainment evidence on scene to prevent remote wipe or spoliation.",
        "Construct 18 U.S.C. § 2703(f) preservation requests and particularized Art. 18.0215 search warrant affidavits.",
        "Verify SHA-256 cryptographic hashing and TRE Rule 902(13)–(14) certification workflows for courtroom admissibility.",
        "Evaluate chain-of-custody logs and body-worn camera seizure documentation against suppression challenges.",
      ],
      updatedAt: "2026-12-09T12:15:00Z",
    },
    {
      id: "dem-courtroom-testimony",
      slug: "courtroom-testimony-patrol-officers",
      title: "Courtroom Testimony for Patrol Officers",
      tcoleSubjectArea: "Criminal Procedure & Courtroom Testimony",
      tcoleCourseCodeHint: "TCOLE #2107 (Courtroom Credibility)",
      demandScore: 88,
      learnerRequests: 246,
      agencyRequests: 17,
      targetCeHours: 2,
      estimatedMonthlyPoolUsd: 810,
      reviewBountyUsd: 200,
      urgency: "high",
      targetAudience: "Patrol Officers, DWI Enforcement Units & Rookie FTO Graduates",
      statutoryHooks: [
        "Tex. Code Crim. Proc. Art. 39.14 (Michael Morton Act Discovery)",
        "Tex. Rules of Evidence Rule 612 (Refreshing Memory from Field Reports)",
        "Brady v. Maryland, 373 U.S. 83 / Giglio v. United States, 405 U.S. 150",
        "Tex. Occ. Code § 1701.253 (TCOLE Professional Standards)",
      ],
      learnerPainPoints: [
        "Officers get flustered during BWC frame-by-frame defense cross-examination",
        "Uncertainty around refreshing recollection vs. reading verbatim from reports",
        "Need realistic DWI & suppression-hearing mock cross-examination drills",
      ],
      suggestedObjectives: [
        "Prepare pretrial testimony packets by reconciling RMS reports, BWC timestamps, and Art. 39.14 disclosures.",
        "Demonstrate composed, objective direct and cross-examination responses without defensive jargon or speculation.",
        "Apply Texas Rule of Evidence 612 properly when refreshing recollection on the witness stand.",
        "Identify Brady/Giglio credibility obligations and report-writing habits that eliminate impeachment vulnerabilities.",
      ],
      updatedAt: "2026-12-09T11:40:00Z",
    },
    {
      id: "dem-peer-support-mhfa",
      slug: "peer-support-mental-health-first-aid",
      title: "Peer Support & Mental Health First Aid",
      tcoleSubjectArea: "Officer Wellness & Peer Support",
      tcoleCourseCodeHint: "TCOLE #4068 (Officer Wellness)",
      demandScore: 86,
      learnerRequests: 219,
      agencyRequests: 21,
      targetCeHours: 3,
      estimatedMonthlyPoolUsd: 940,
      reviewBountyUsd: 250,
      urgency: "high",
      targetAudience: "Peer Support Coordinators, Sergeants, Patrol Officers & Dispatchers",
      statutoryHooks: [
        "Tex. Gov't Code Ch. 614, Subch. K (Peer Support Communication Privilege)",
        "Tex. Occ. Code § 1701.253(j) (Officer Wellness & Crisis Response)",
        "Texas Law Enforcement Peer Network (TLEPN) Operational Protocol",
        "37 TAC § 218.3 (TCOLE Continuing Education Standards)",
      ],
      learnerPainPoints: [
        "Officers hesitate to engage peer support due to unclear confidentiality exceptions",
        "Supervisors need actionable post-critical-incident check-in protocols",
        "Agencies request practical suicide-prevention warning signs and warm-handoff scripts",
      ],
      suggestedObjectives: [
        "Explain statutory confidentiality protections and mandatory reporting exceptions under Tex. Gov't Code Ch. 614, Subch. K.",
        "Recognize cumulative trauma, burnout, and acute suicide risk indicators among sworn and civilian personnel.",
        "Demonstrate structured Mental Health First Aid listening and warm-handoff referrals to TLEPN and vetted clinicians.",
        "Implement post-critical-incident peer debrief protocols that protect operational readiness and dignity.",
      ],
      updatedAt: "2026-12-09T10:50:00Z",
    },
    {
      id: "dem-cmv-trafficking",
      slug: "cmv-human-trafficking-interdiction",
      title: "Commercial Motor Vehicle Human Trafficking Interdiction",
      tcoleSubjectArea: "Human Trafficking & Interdiction",
      tcoleCourseCodeHint: "TCOLE #3270 (Trafficking Interdiction)",
      demandScore: 82,
      learnerRequests: 174,
      agencyRequests: 14,
      targetCeHours: 2,
      estimatedMonthlyPoolUsd: 680,
      reviewBountyUsd: 200,
      urgency: "rising",
      targetAudience: "Highway Interdiction, Commercial Vehicle Enforcement & Rural Deputies",
      statutoryHooks: [
        "Tex. Penal Code Ch. 20A (Trafficking of Persons & Continuous Trafficking)",
        "Tex. Occ. Code § 1701.258 (Human Trafficking Mandatory Training)",
        "Tex. Transp. Code Ch. 644 (Commercial Motor Vehicle Enforcement)",
        "37 TAC § 218.3 (TCOLE Continuing Education Standards)",
      ],
      learnerPainPoints: [
        "Distinguishing voluntary smuggling from coerced labor/sex trafficking during brief roadside stops",
        "Victim-centered roadside interviews that avoid re-traumatization",
        "Coordinating DPS, Homeland Security, and victim advocates cleanly",
      ],
      suggestedObjectives: [
        "Identify behavioral, logistical, and documentation indicators of human trafficking during commercial corridor stops.",
        "Differentiate smuggling offenses from trafficking elements under Texas Penal Code Chapter 20A.",
        "Apply trauma-informed roadside separation and interview protocols to safeguard potential victims.",
        "Execute interagency escalation and evidence preservation handoffs to regional anti-trafficking task forces.",
      ],
      updatedAt: "2026-12-09T09:20:00Z",
    },
  ];
}

function makeReceiptHash(payload: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 24);
}

function buildSeedState(): StudioStoreState {
  const demandGaps = buildSeedDemandGaps();

  // Seed 1: Pending Instructor Approval (ready to sign off right in the Approval Queue!)
  const draft1Base = scaffoldTcoleCourse({
    title: "Alzheimer's & Dementia Patrol Response",
    targetCeHours: 2,
    sourceDemand: demandGaps[1],
    outlineNotes:
      "Focus on patrol silver-alert triggers, low-stimulus communication, and distinguishing medical disorientation from DWI.",
    academyId: "classen-academy",
    instructorName: "Sgt. Jordan Ramirez (TCOLE Master Peace Officer)",
    instructorEmail: "j.ramirez@nuvolaacademy.com",
  });
  const draft1: CourseDraft = {
    ...draft1Base,
    id: "draft-alzheimers-2026",
    status: "pending_approval",
    createdAt: "2026-12-07T16:20:00Z",
    updatedAt: "2026-12-09T11:10:00Z",
    parkedAt: "2026-12-09T11:10:00Z",
    parkedBy: "Nuvola Course Studio MCP Agent",
    reviewNotes:
      "Passed 100/100 TCOLE compliance audit. Parked in Instructor Approval Queue awaiting explicit SME sign-off before submitting to Nuvola Academy.",
  };

  // Seed 2: Active Draft in Studio (instructor still iterating on a 4-hour course)
  const draft2Base = scaffoldTcoleCourse({
    title: "Advanced Digital Evidence Preservation",
    targetCeHours: 4,
    sourceDemand: demandGaps[2],
    outlineNotes:
      "Include Faraday bagging checklist, 18 U.S.C. 2703(f) cloud preservation letter templates, and mobile Cellebrite handoff protocol.",
    academyId: "classen-academy",
    instructorName: "Det. Elena Vance (Digital Forensics SME)",
    instructorEmail: "e.vance@nuvolaacademy.com",
  });
  const draft2: CourseDraft = {
    ...draft2Base,
    id: "draft-digital-evidence-2026",
    status: "draft",
    createdAt: "2026-12-08T09:15:00Z",
    updatedAt: "2026-12-09T10:05:00Z",
  };

  // Seed 3: Already Approved & Queued for Nuvola Review with an immutable receipt
  const draft3Base = scaffoldTcoleCourse({
    title: "Courtroom Testimony for Patrol Officers",
    targetCeHours: 2,
    sourceDemand: demandGaps[3],
    outlineNotes:
      "Mock DWI suppression cross-examination, TRE Rule 612 recollection drills, and Michael Morton discovery alignment.",
    academyId: "classen-academy",
    instructorName: "Lt. Marcus Chen (TCOLE Instructor #88412)",
    instructorEmail: "m.chen@nuvolaacademy.com",
  });
  const receiptId = "rcpt-nuv-20261208-001";
  const nuvolaQueueRef = "NUV-REV-2026-8841";
  const draft3: CourseDraft = {
    ...draft3Base,
    id: "draft-courtroom-testimony-2026",
    status: "queued_for_nuvola_review",
    createdAt: "2026-12-05T14:00:00Z",
    updatedAt: "2026-12-08T18:45:00Z",
    parkedAt: "2026-12-08T17:10:00Z",
    parkedBy: "Lt. Marcus Chen",
    queuedAt: "2026-12-08T18:45:00Z",
    approvedBy: "Lt. Marcus Chen (TCOLE Instructor #88412)",
    approvalReceiptId: receiptId,
    reviewNotes: "Verified statutory citations and DWI cross-exam scenarios. Approved for Nuvola SME Review Queue.",
  };

  const receipt1: SubmissionReceipt = {
    id: receiptId,
    receiptHash: makeReceiptHash({
      receiptId,
      draftId: draft3.id,
      nuvolaQueueRef,
      approvedBy: draft3.approvedBy,
      complianceScore: draft3.compliance.overallScore,
      createdAt: "2026-12-08T18:45:00Z",
    }),
    draftId: draft3.id,
    draftTitle: draft3.title,
    tcoleSubjectArea: draft3.tcoleSubjectArea,
    academyId: draft3.academyId,
    instructorName: draft3.instructorName,
    approvedBy: draft3.approvedBy ?? draft3.instructorName,
    targetCeHours: draft3.targetCeHours,
    complianceScore: draft3.compliance.overallScore,
    nuvolaQueueRef,
    action: "approve_and_queue",
    status: "queued_for_nuvola_review",
    notes: draft3.reviewNotes ?? "",
    createdAt: "2026-12-08T18:45:00Z",
    packageSummary: {
      moduleCount: draft3.modules.length,
      totalMinutes: draft3.compliance.totalModuleMinutes,
      objectiveCount: draft3.learningObjectives.length,
      examQuestionCount: draft3.examBank.length,
      statutoryCitationCount: draft3.statutoryReferences.length,
    },
  };

  return {
    demandGaps,
    drafts: [draft1, draft2, draft3],
    receipts: [receipt1],
  };
}

const globalForStudio = globalThis as unknown as {
  __nuvolaInstructorStudioStore?: StudioStoreState;
};

function getStore(): StudioStoreState {
  if (!globalForStudio.__nuvolaInstructorStudioStore) {
    globalForStudio.__nuvolaInstructorStudioStore = buildSeedState();
  }
  return globalForStudio.__nuvolaInstructorStudioStore;
}

export function resetStore(): void {
  globalForStudio.__nuvolaInstructorStudioStore = buildSeedState();
}

export function listDemandRadar(filters?: {
  subjectArea?: string;
  urgency?: string;
  minDemandScore?: number;
  limit?: number;
}): DemandGap[] {
  let items = [...getStore().demandGaps];
  if (filters?.subjectArea && filters.subjectArea !== "All") {
    const target = filters.subjectArea.toLowerCase();
    items = items.filter((item) => item.tcoleSubjectArea.toLowerCase().includes(target));
  }
  if (filters?.urgency && filters.urgency !== "all") {
    items = items.filter((item) => item.urgency === filters.urgency);
  }
  if (typeof filters?.minDemandScore === "number" && Number.isFinite(filters.minDemandScore)) {
    items = items.filter((item) => item.demandScore >= filters.minDemandScore!);
  }
  items.sort((a, b) => b.demandScore - a.demandScore);
  if (typeof filters?.limit === "number" && filters.limit > 0) {
    items = items.slice(0, filters.limit);
  }
  return items;
}

export function getDemandById(id: string): DemandGap | undefined {
  return getStore().demandGaps.find((item) => item.id === id || item.slug === id);
}

export function listDrafts(): CourseDraft[] {
  return [...getStore().drafts].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function getDraftById(id: string): CourseDraft | undefined {
  return getStore().drafts.find((item) => item.id === id);
}

export function listReceipts(): SubmissionReceipt[] {
  return [...getStore().receipts].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function createDraftFromInput(input: {
  demandId?: string;
  title?: string;
  tcoleSubjectArea?: string;
  targetCeHours?: number;
  outlineNotes?: string;
  targetAudience?: string;
  statutoryReferences?: string[];
  learningObjectives?: string[];
  academyId?: string;
  instructorName?: string;
  instructorEmail?: string;
}): CourseDraft {
  const sourceDemand = input.demandId ? getDemandById(input.demandId) : undefined;
  const title = input.title?.trim() || sourceDemand?.title || "Untitled TCOLE Continuing Education Course";
  const targetCeHours = Number(input.targetCeHours ?? sourceDemand?.targetCeHours ?? 2);

  const scaffolded = scaffoldTcoleCourse({
    title,
    tcoleSubjectArea: input.tcoleSubjectArea || sourceDemand?.tcoleSubjectArea,
    targetCeHours,
    outlineNotes: input.outlineNotes,
    targetAudience: input.targetAudience || sourceDemand?.targetAudience,
    statutoryReferences: input.statutoryReferences,
    learningObjectives: input.learningObjectives,
    sourceDemand,
    academyId: input.academyId,
    instructorName: input.instructorName,
    instructorEmail: input.instructorEmail,
  });

  const nowIso = new Date().toISOString();
  const draft: CourseDraft = {
    ...scaffolded,
    id: `draft-${randomUUID().slice(0, 8)}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  getStore().drafts.unshift(draft);
  return draft;
}

export interface UpdateDraftPatch {
  title?: string;
  tcoleSubjectArea?: string;
  targetCeHours?: number;
  targetAudience?: string;
  outlineNotes?: string;
  statutoryReferences?: string[];
  learningObjectives?: string[];
  modules?: CourseModule[];
  examBank?: ExamQuestion[];
  reviewNotes?: string;
}

export function updateDraftContent(id: string, patch: UpdateDraftPatch): CourseDraft | null {
  const store = getStore();
  const idx = store.drafts.findIndex((d) => d.id === id);
  if (idx === -1) return null;

  const existing = store.drafts[idx];
  const nextTitle = patch.title !== undefined ? patch.title.trim() || existing.title : existing.title;
  const nextCeHours =
    patch.targetCeHours !== undefined
      ? Math.max(1, Math.min(8, Number(patch.targetCeHours) || existing.targetCeHours))
      : existing.targetCeHours;
  const nextObjectives = patch.learningObjectives ?? existing.learningObjectives;
  const nextModules = patch.modules ?? existing.modules;
  const nextExamBank = patch.examBank ?? existing.examBank;
  const nextStatutes = patch.statutoryReferences ?? existing.statutoryReferences;

  const compliance = evaluateTcoleCompliance({
    targetCeHours: nextCeHours,
    learningObjectives: nextObjectives,
    modules: nextModules,
    examBank: nextExamBank,
    statutoryReferences: nextStatutes,
  });

  const updated: CourseDraft = {
    ...existing,
    title: nextTitle,
    slug: slugifyTitle(nextTitle),
    tcoleSubjectArea: patch.tcoleSubjectArea ?? existing.tcoleSubjectArea,
    targetCeHours: nextCeHours,
    targetAudience: patch.targetAudience ?? existing.targetAudience,
    outlineNotes: patch.outlineNotes ?? existing.outlineNotes,
    statutoryReferences: nextStatutes,
    learningObjectives: nextObjectives,
    modules: nextModules,
    examBank: nextExamBank,
    reviewNotes: patch.reviewNotes ?? existing.reviewNotes,
    compliance,
    status: existing.status === "changes_requested" ? "draft" : existing.status,
    updatedAt: new Date().toISOString(),
  };

  store.drafts[idx] = updated;
  return updated;
}

export function parkDraftInApprovalQueue(
  id: string,
  options: { requestedBy: string; notes?: string }
): { ok: true; draft: CourseDraft } | { ok: false; error: string; status: number; draft?: CourseDraft } {
  const store = getStore();
  const idx = store.drafts.findIndex((d) => d.id === id);
  if (idx === -1) {
    return { ok: false, error: `Course draft '${id}' not found.`, status: 404 };
  }

  const draft = store.drafts[idx];
  const compliance = evaluateTcoleCompliance({
    targetCeHours: draft.targetCeHours,
    learningObjectives: draft.learningObjectives,
    modules: draft.modules,
    examBank: draft.examBank,
    statutoryReferences: draft.statutoryReferences,
  });

  if (!compliance.readyForSubmission) {
    const failedLabels = compliance.checks.filter((c) => !c.passed).map((c) => c.label);
    return {
      ok: false,
      error: `TCOLE compliance check incomplete (${compliance.overallScore}/100). Fix before queuing: ${failedLabels.join(", ")}.`,
      status: 422,
      draft: { ...draft, compliance },
    };
  }

  const nowIso = new Date().toISOString();
  const updated: CourseDraft = {
    ...draft,
    compliance,
    status: "pending_approval",
    parkedAt: nowIso,
    parkedBy: options.requestedBy,
    reviewNotes:
      options.notes?.trim() ||
      `Validated ${compliance.overallScore}/100 against TCOLE checklist. Parked for explicit instructor sign-off (never auto-published).`,
    updatedAt: nowIso,
  };

  store.drafts[idx] = updated;
  return { ok: true, draft: updated };
}

export function decideApprovalQueueItem(
  id: string,
  options: {
    action: "approve_and_queue" | "request_changes";
    actorName: string;
    notes?: string;
  }
):
  | { ok: true; draft: CourseDraft; receipt: SubmissionReceipt }
  | { ok: false; error: string; status: number } {
  const store = getStore();
  const idx = store.drafts.findIndex((d) => d.id === id);
  if (idx === -1) {
    return { ok: false, error: `Course draft '${id}' not found.`, status: 404 };
  }

  const draft = store.drafts[idx];
  const compliance = evaluateTcoleCompliance({
    targetCeHours: draft.targetCeHours,
    learningObjectives: draft.learningObjectives,
    modules: draft.modules,
    examBank: draft.examBank,
    statutoryReferences: draft.statutoryReferences,
  });

  if (options.action === "approve_and_queue" && !compliance.readyForSubmission) {
    return {
      ok: false,
      error: `Cannot approve & queue: TCOLE compliance score is ${compliance.overallScore}/100. All 4 checklist gates must pass.`,
      status: 422,
    };
  }

  const nowIso = new Date().toISOString();
  const receiptId = `rcpt-nuv-${randomUUID().slice(0, 8)}`;
  const nuvolaQueueRef =
    options.action === "approve_and_queue"
      ? `NUV-REV-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
      : `NUV-CHG-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  const nextStatus =
    options.action === "approve_and_queue" ? "queued_for_nuvola_review" : "changes_requested";

  const receiptNotes =
    options.notes?.trim() ||
    (options.action === "approve_and_queue"
      ? "Explicit SME sign-off recorded. Course package queued for Nuvola Academy curriculum & TCOLE review."
      : "Returned to Course Studio for instructor revisions before Nuvola review submission.");

  const receipt: SubmissionReceipt = {
    id: receiptId,
    receiptHash: makeReceiptHash({
      receiptId,
      draftId: draft.id,
      nuvolaQueueRef,
      actorName: options.actorName,
      action: options.action,
      complianceScore: compliance.overallScore,
      createdAt: nowIso,
    }),
    draftId: draft.id,
    draftTitle: draft.title,
    tcoleSubjectArea: draft.tcoleSubjectArea,
    academyId: draft.academyId,
    instructorName: draft.instructorName,
    approvedBy: options.actorName,
    targetCeHours: draft.targetCeHours,
    complianceScore: compliance.overallScore,
    nuvolaQueueRef,
    action: options.action,
    status: nextStatus,
    notes: receiptNotes,
    createdAt: nowIso,
    packageSummary: {
      moduleCount: draft.modules.length,
      totalMinutes: compliance.totalModuleMinutes,
      objectiveCount: draft.learningObjectives.length,
      examQuestionCount: draft.examBank.length,
      statutoryCitationCount: draft.statutoryReferences.length,
    },
  };

  const updated: CourseDraft = {
    ...draft,
    compliance,
    status: nextStatus,
    queuedAt: options.action === "approve_and_queue" ? nowIso : draft.queuedAt,
    approvedBy: options.action === "approve_and_queue" ? options.actorName : draft.approvedBy,
    approvalReceiptId: receipt.id,
    reviewNotes: receiptNotes,
    updatedAt: nowIso,
  };

  store.drafts[idx] = updated;
  store.receipts.unshift(receipt);

  return { ok: true, draft: updated, receipt };
}

export function getStudioSummary() {
  const store = getStore();
  const totalDemandRequests = store.demandGaps.reduce((s, d) => s + d.learnerRequests, 0);
  const pendingApprovalCount = store.drafts.filter((d) => d.status === "pending_approval").length;
  const queuedCount = store.drafts.filter((d) => d.status === "queued_for_nuvola_review").length;
  const estimatedMonthlyPoolUsd = store.drafts.reduce((s, d) => s + d.estimatedMonthlyPoolUsd, 0);
  const avgComplianceScore =
    store.drafts.length > 0
      ? Math.round(
          store.drafts.reduce((s, d) => s + d.compliance.overallScore, 0) / store.drafts.length
        )
      : 0;

  return {
    demandGapCount: store.demandGaps.length,
    totalDemandRequests,
    draftCount: store.drafts.length,
    pendingApprovalCount,
    queuedForReviewCount: queuedCount,
    receiptCount: store.receipts.length,
    estimatedMonthlyPoolUsd,
    avgComplianceScore,
  };
}
