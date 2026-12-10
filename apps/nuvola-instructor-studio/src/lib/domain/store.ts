import { randomUUID } from "node:crypto";
import { evaluateTcoleCompliance, scaffoldTcoleCourse, slugifyTitle } from "./tcole.ts";
import {
  BoundedSandboxStore,
  SANDBOX_MAX_SESSIONS,
  SANDBOX_TTL_MS,
  SANDBOX_TTL_SECONDS,
  clearRecentEpisodes,
  deepClone,
  emitOrganismEpisode,
  generateWithAmosQwen,
  sha256Canonical,
  type RuntimeContext,
} from "../nuvola/runtime.ts";
import type {
  CourseDraft,
  CourseDraftPayload,
  CourseModule,
  DemandGap,
  DemandUrgency,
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

export function extractCourseDraftPayload(
  draft: Pick<
    CourseDraft,
    | "title"
    | "tcoleSubjectArea"
    | "targetCeHours"
    | "targetAudience"
    | "outlineNotes"
    | "statutoryReferences"
    | "learningObjectives"
    | "modules"
    | "examBank"
  >
): CourseDraftPayload {
  return {
    title: draft.title,
    tcoleSubjectArea: draft.tcoleSubjectArea,
    targetCeHours: draft.targetCeHours,
    targetAudience: draft.targetAudience,
    outlineNotes: draft.outlineNotes,
    statutoryReferences: [...draft.statutoryReferences],
    learningObjectives: [...draft.learningObjectives],
    modules: deepClone(draft.modules),
    examBank: deepClone(draft.examBank),
  };
}

export function normalizeEditedCoursePayload(
  base: CourseDraftPayload,
  rawEdit: Record<string, unknown>
): CourseDraftPayload {
  const title =
    typeof rawEdit.title === "string" && rawEdit.title.trim() ? rawEdit.title.trim() : base.title;
  const tcoleSubjectArea =
    typeof rawEdit.tcoleSubjectArea === "string" && rawEdit.tcoleSubjectArea.trim()
      ? rawEdit.tcoleSubjectArea.trim()
      : base.tcoleSubjectArea;
  const targetCeHours =
    typeof rawEdit.targetCeHours === "number" && Number.isFinite(rawEdit.targetCeHours)
      ? Math.max(1, Math.min(8, Math.round(rawEdit.targetCeHours)))
      : base.targetCeHours;
  const targetAudience =
    typeof rawEdit.targetAudience === "string" && rawEdit.targetAudience.trim()
      ? rawEdit.targetAudience.trim()
      : base.targetAudience;
  const outlineNotes =
    typeof rawEdit.outlineNotes === "string" ? rawEdit.outlineNotes.trim() : base.outlineNotes;
  const statutoryReferences =
    Array.isArray(rawEdit.statutoryReferences) &&
    rawEdit.statutoryReferences.some((s) => typeof s === "string" && s.trim().length > 0)
      ? rawEdit.statutoryReferences
          .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
          .map((s) => s.trim())
      : [...base.statutoryReferences];
  const learningObjectives =
    Array.isArray(rawEdit.learningObjectives) &&
    rawEdit.learningObjectives.some((s) => typeof s === "string" && s.trim().length > 0)
      ? rawEdit.learningObjectives
          .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
          .map((s) => s.trim())
      : [...base.learningObjectives];
  const modules =
    Array.isArray(rawEdit.modules) && rawEdit.modules.length > 0
      ? deepClone(rawEdit.modules as CourseModule[])
      : deepClone(base.modules);
  const examBank =
    Array.isArray(rawEdit.examBank) && rawEdit.examBank.length > 0
      ? deepClone(rawEdit.examBank as ExamQuestion[])
      : deepClone(base.examBank);

  return {
    title,
    tcoleSubjectArea,
    targetCeHours,
    targetAudience,
    outlineNotes,
    statutoryReferences,
    learningObjectives,
    modules,
    examBank,
  };
}

function hydrateSeedDraft(draft: CourseDraft): CourseDraft {
  const snap = extractCourseDraftPayload(draft);
  const digest = sha256Canonical(snap);
  return {
    ...draft,
    initialDraft: deepClone(snap),
    initialDraftDigest: digest,
    ...(draft.status === "queued_for_nuvola_review"
      ? {
          finalOutput: deepClone(snap),
          finalOutputDigest: digest,
          wasEdited: false,
        }
      : {}),
  };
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
  const draft1: CourseDraft = hydrateSeedDraft({
    ...draft1Base,
    id: "draft-alzheimers-2026",
    status: "pending_approval",
    createdAt: "2026-12-07T16:20:00Z",
    updatedAt: "2026-12-09T11:10:00Z",
    parkedAt: "2026-12-09T11:10:00Z",
    parkedBy: "Nuvola Course Studio MCP Agent",
    reviewNotes:
      "Passed 100/100 TCOLE compliance audit. Parked in Instructor Approval Queue awaiting explicit SME sign-off before submitting to Nuvola Academy.",
  });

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
  const draft2: CourseDraft = hydrateSeedDraft({
    ...draft2Base,
    id: "draft-digital-evidence-2026",
    status: "draft",
    createdAt: "2026-12-08T09:15:00Z",
    updatedAt: "2026-12-09T10:05:00Z",
  });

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
  const draft3: CourseDraft = hydrateSeedDraft({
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
  });

  const receipt1: SubmissionReceipt = {
    id: receiptId,
    receiptHash: sha256Canonical({
      receiptId,
      draftId: draft3.id,
      nuvolaQueueRef,
      approvedBy: draft3.approvedBy,
      initialDraftDigest: draft3.initialDraftDigest,
      finalOutputDigest: draft3.finalOutputDigest,
      wasEdited: false,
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
    initialDraftDigest: draft3.initialDraftDigest,
    finalOutputDigest: draft3.finalOutputDigest,
    wasEdited: false,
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

function buildTenantInitialState(): StudioStoreState {
  // Authenticated tenant starts strictly isolated with zero cross-agency drafts or receipts
  return {
    demandGaps: buildSeedDemandGaps(),
    drafts: [],
    receipts: [],
  };
}

interface PartitionedStudioStores {
  tenants: Map<string, StudioStoreState>;
  sandboxes: BoundedSandboxStore<StudioStoreState>;
}

const globalForStudio = globalThis as unknown as {
  __nuvolaInstructorStudioPartitions?: PartitionedStudioStores;
};

function getPartitions(): PartitionedStudioStores {
  if (!globalForStudio.__nuvolaInstructorStudioPartitions) {
    globalForStudio.__nuvolaInstructorStudioPartitions = {
      tenants: new Map<string, StudioStoreState>(),
      sandboxes: new BoundedSandboxStore<StudioStoreState>(
        SANDBOX_MAX_SESSIONS,
        SANDBOX_TTL_MS
      ),
    };
  }
  return globalForStudio.__nuvolaInstructorStudioPartitions;
}

function getStore(partitionKey: string): StudioStoreState {
  const partitions = getPartitions();
  if (partitionKey.startsWith("tenant:")) {
    let existing = partitions.tenants.get(partitionKey);
    if (!existing) {
      existing = buildTenantInitialState();
      partitions.tenants.set(partitionKey, existing);
    }
    return existing;
  }

  const sandboxKey = partitionKey.startsWith("sandbox:")
    ? partitionKey
    : `sandbox:${partitionKey}`;
  return partitions.sandboxes.getOrCreate(sandboxKey, () => buildSeedState());
}

export function resetStore(): void {
  const partitions = getPartitions();
  partitions.tenants.clear();
  partitions.sandboxes.clear();
  clearRecentEpisodes();
}

export function getPartitionDiagnostics() {
  const partitions = getPartitions();
  return {
    activeTenantCount: partitions.tenants.size,
    activeSandboxSessions: partitions.sandboxes.size,
    maxSandboxSessions: SANDBOX_MAX_SESSIONS,
    sandboxTtlSeconds: SANDBOX_TTL_SECONDS,
  };
}

export function getSandboxSeedPreview() {
  const seed = buildSeedState();
  return {
    demandGaps: seed.demandGaps,
    drafts: seed.drafts,
    receipts: seed.receipts,
  };
}

export function listDemandRadar(
  partitionKey: string,
  filters?: {
    subjectArea?: string;
    urgency?: string;
    minDemandScore?: number;
    limit?: number;
  }
): DemandGap[] {
  let items = [...getStore(partitionKey).demandGaps];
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

export function getDemandById(partitionKey: string, id: string): DemandGap | undefined {
  return getStore(partitionKey).demandGaps.find((item) => item.id === id || item.slug === id);
}

export function createDemandSubmission(
  partitionKey: string,
  input: {
    title: string;
    tcoleSubjectArea?: string;
    targetCeHours?: number;
    urgency?: DemandUrgency;
    targetAudience?: string;
    statutoryHooks?: string[];
    learnerPainPoints?: string[];
  }
): DemandGap {
  const store = getStore(partitionKey);
  const title = input.title.trim();
  const targetCeHours = Math.max(1, Math.min(8, Number(input.targetCeHours) || 2));
  const slug = slugifyTitle(title) || `demand-${randomUUID().slice(0, 6)}`;
  const urgency: DemandUrgency =
    input.urgency === "critical" || input.urgency === "high" || input.urgency === "rising"
      ? input.urgency
      : "high";

  const gap: DemandGap = {
    id: `dem-${randomUUID().slice(0, 8)}`,
    slug,
    title,
    tcoleSubjectArea: input.tcoleSubjectArea?.trim() || "State & Federal Legislative Updates",
    tcoleCourseCodeHint: `TCOLE-REQ-${targetCeHours}00`,
    demandScore: urgency === "critical" ? 95 : urgency === "high" ? 89 : 80,
    learnerRequests: 1,
    agencyRequests: 1,
    targetCeHours,
    estimatedMonthlyPoolUsd: Math.round((380 + targetCeHours * 185) / 10) * 10,
    reviewBountyUsd: targetCeHours >= 4 ? 350 : 200,
    urgency,
    targetAudience:
      input.targetAudience?.trim() ||
      "Texas Peace Officers, Patrol Supervisors & Field Training Officers",
    statutoryHooks:
      input.statutoryHooks && input.statutoryHooks.length > 0
        ? input.statutoryHooks
        : ["Tex. Occ. Code § 1701.253", "37 TAC § 218.3"],
    learnerPainPoints:
      input.learnerPainPoints && input.learnerPainPoints.length > 0
        ? input.learnerPainPoints
        : [`Agency requested structured ${targetCeHours}-hour TCOLE curriculum for ${title}.`],
    suggestedObjectives: [
      `Identify binding Texas statutory mandates governing ${title}.`,
      `Analyze patrol risk factors and evidentiary documentation requirements.`,
      `Apply TCOLE-compliant operational decision trees in realistic field scenarios.`,
      `Document statutory predicates cleanly in RMS narratives and supervisory reviews.`,
    ],
    updatedAt: new Date().toISOString(),
  };

  store.demandGaps.unshift(gap);
  return gap;
}

export function listDrafts(partitionKey: string): CourseDraft[] {
  return [...getStore(partitionKey).drafts].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function getDraftById(partitionKey: string, id: string): CourseDraft | undefined {
  return getStore(partitionKey).drafts.find((item) => item.id === id);
}

export function listReceipts(partitionKey: string): SubmissionReceipt[] {
  return [...getStore(partitionKey).receipts].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function createDraftFromInput(
  partitionKey: string,
  input: {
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
    runtime?: RuntimeContext;
  }
): Promise<CourseDraft> {
  const sourceDemand = input.demandId ? getDemandById(partitionKey, input.demandId) : undefined;
  const title =
    input.title?.trim() || sourceDemand?.title || "Untitled TCOLE Continuing Education Course";
  const targetCeHours = Number(input.targetCeHours ?? sourceDemand?.targetCeHours ?? 2);
  const resolvedAcademyId = input.runtime?.authenticated
    ? input.runtime.tenantKey
    : input.academyId?.trim() || partitionKey;

  const buildDeterministicBase = () =>
    scaffoldTcoleCourse({
      title,
      tcoleSubjectArea: input.tcoleSubjectArea || sourceDemand?.tcoleSubjectArea,
      targetCeHours,
      outlineNotes: input.outlineNotes,
      targetAudience: input.targetAudience || sourceDemand?.targetAudience,
      statutoryReferences: input.statutoryReferences,
      learningObjectives: input.learningObjectives,
      sourceDemand,
      academyId: resolvedAcademyId,
      instructorName: input.instructorName,
      instructorEmail: input.instructorEmail,
    });

  const qwenResult = await generateWithAmosQwen({
    taskFamily: "tcole_syllabus_scaffolding",
    mode: input.runtime?.mode ?? "sandbox",
    forwardAuthHeader: input.runtime?.forwardAuthHeader,
    forwardAmosIdentity: input.runtime?.forwardAmosIdentity,
    systemPrompt:
      "You are a Texas TCOLE Master Peace Officer curriculum designer scaffolding a compliant continuing-education syllabus. Respond ONLY with valid JSON containing optional overrides: outlineNotes (string), statutoryReferences (array of >=2 formal Texas/federal statute citations), learningObjectives (array of >=4 measurable objectives beginning with Bloom verbs like Identify, Analyze, Apply, Document, Evaluate).",
    userPrompt: JSON.stringify({
      title,
      tcoleSubjectArea:
        input.tcoleSubjectArea ||
        sourceDemand?.tcoleSubjectArea ||
        "State & Federal Legislative Updates",
      targetCeHours,
      outlineNotes: input.outlineNotes || "",
      targetAudience: input.targetAudience || sourceDemand?.targetAudience || "",
    }),
    fallback: buildDeterministicBase,
    parseResponse: (rawContent, fallbackDraft) => {
      try {
        const parsed = JSON.parse(rawContent) as Record<string, unknown>;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

        const qwenObjectives = Array.isArray(parsed.learningObjectives)
          ? parsed.learningObjectives
              .filter((o): o is string => typeof o === "string" && o.trim().length >= 12)
              .map((o) => o.trim())
          : [];
        const qwenStatutes = Array.isArray(parsed.statutoryReferences)
          ? parsed.statutoryReferences
              .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
              .map((s) => s.trim())
          : [];
        const qwenOutline =
          typeof parsed.outlineNotes === "string" && parsed.outlineNotes.trim()
            ? parsed.outlineNotes.trim()
            : fallbackDraft.outlineNotes;

        const candidateObjectives =
          input.learningObjectives && input.learningObjectives.length >= 4
            ? fallbackDraft.learningObjectives
            : qwenObjectives.length >= 4
              ? qwenObjectives
              : fallbackDraft.learningObjectives;
        const candidateStatutes =
          input.statutoryReferences && input.statutoryReferences.length >= 2
            ? fallbackDraft.statutoryReferences
            : qwenStatutes.length >= 2
              ? qwenStatutes
              : fallbackDraft.statutoryReferences;

        const candidateCompliance = evaluateTcoleCompliance({
          targetCeHours: fallbackDraft.targetCeHours,
          learningObjectives: candidateObjectives,
          modules: fallbackDraft.modules,
          examBank: fallbackDraft.examBank,
          statutoryReferences: candidateStatutes,
        });

        if (!candidateCompliance.readyForSubmission) {
          return fallbackDraft;
        }

        return {
          ...fallbackDraft,
          outlineNotes: qwenOutline,
          learningObjectives: candidateObjectives,
          statutoryReferences: candidateStatutes,
          compliance: candidateCompliance,
        };
      } catch {
        return null;
      }
    },
  });

  const nowIso = new Date().toISOString();
  const initialDraftPayload = extractCourseDraftPayload(qwenResult.output);
  const initialDraftDigest = sha256Canonical(initialDraftPayload);

  const draft: CourseDraft = {
    ...qwenResult.output,
    academyId: resolvedAcademyId,
    id: `draft-${randomUUID().slice(0, 8)}`,
    createdAt: nowIso,
    updatedAt: nowIso,
    initialDraft: deepClone(initialDraftPayload),
    initialDraftDigest,
    citedProcedures: [...qwenResult.citedProcedures],
    draftingModel: qwenResult.model,
  };

  getStore(partitionKey).drafts.unshift(draft);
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

export function updateDraftContent(
  partitionKey: string,
  id: string,
  patch: UpdateDraftPatch
): CourseDraft | null {
  const store = getStore(partitionKey);
  const idx = store.drafts.findIndex((d) => d.id === id);
  if (idx === -1) return null;

  const existing = store.drafts[idx];
  const preservedInitialDraft =
    existing.initialDraft ?? deepClone(extractCourseDraftPayload(existing));
  const preservedInitialDigest =
    existing.initialDraftDigest ?? sha256Canonical(preservedInitialDraft);

  const nextTitle =
    patch.title !== undefined ? patch.title.trim() || existing.title : existing.title;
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
    initialDraft: preservedInitialDraft,
    initialDraftDigest: preservedInitialDigest,
    status: existing.status === "changes_requested" ? "draft" : existing.status,
    updatedAt: new Date().toISOString(),
  };

  const currentDigest = sha256Canonical(extractCourseDraftPayload(updated));
  updated.wasEdited = currentDigest !== preservedInitialDigest;

  store.drafts[idx] = updated;
  return updated;
}

export function parkDraftInApprovalQueue(
  partitionKey: string,
  id: string,
  options: { requestedBy: string; notes?: string }
): { ok: true; draft: CourseDraft } | { ok: false; error: string; status: number; draft?: CourseDraft } {
  const store = getStore(partitionKey);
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
  partitionKey: string,
  id: string,
  options: {
    action: "approve_and_queue" | "request_changes";
    actorName: string;
    notes?: string;
    editedPayload?: Record<string, unknown> | null;
    runtime?: RuntimeContext;
  }
):
  | {
      ok: true;
      draft: CourseDraft;
      receipt: SubmissionReceipt;
      preferencePair: {
        initialDraft: CourseDraftPayload;
        initialDraftDigest: string;
        finalOutput: CourseDraftPayload;
        finalOutputDigest: string;
        wasEdited: boolean;
      };
    }
  | { ok: false; error: string; status: number } {
  const store = getStore(partitionKey);
  const idx = store.drafts.findIndex((d) => d.id === id);
  if (idx === -1) {
    return { ok: false, error: `Course draft '${id}' not found.`, status: 404 };
  }

  const existing = store.drafts[idx];
  const initialDraft =
    existing.initialDraft != null
      ? deepClone(existing.initialDraft)
      : deepClone(extractCourseDraftPayload(existing));
  const initialDraftDigest = existing.initialDraftDigest ?? sha256Canonical(initialDraft);

  const currentSnap = extractCourseDraftPayload(existing);
  const candidatePayload =
    options.editedPayload != null && typeof options.editedPayload === "object"
      ? normalizeEditedCoursePayload(currentSnap, options.editedPayload)
      : currentSnap;

  const compliance = evaluateTcoleCompliance({
    targetCeHours: candidatePayload.targetCeHours,
    learningObjectives: candidatePayload.learningObjectives,
    modules: candidatePayload.modules,
    examBank: candidatePayload.examBank,
    statutoryReferences: candidatePayload.statutoryReferences,
  });

  if (options.action === "approve_and_queue" && !compliance.readyForSubmission) {
    return {
      ok: false,
      error: `Cannot approve & queue: TCOLE compliance score is ${compliance.overallScore}/100. All 4 checklist gates must pass.`,
      status: 422,
    };
  }

  const finalOutput = deepClone(candidatePayload);
  const finalOutputDigest = sha256Canonical(finalOutput);
  const wasEdited =
    options.editedPayload != null
      ? finalOutputDigest !== initialDraftDigest
      : Boolean(existing.wasEdited) || finalOutputDigest !== initialDraftDigest;

  const nowIso = new Date().toISOString();
  const receiptId = `rcpt-nuv-${randomUUID().slice(0, 8)}`;
  const nuvolaQueueRef =
    options.action === "approve_and_queue"
      ? `NUV-REV-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
      : `NUV-CHG-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  const nextStatus =
    options.action === "approve_and_queue" ? "queued_for_nuvola_review" : "changes_requested";
  const decision: "approved" | "rejected" =
    options.action === "approve_and_queue" ? "approved" : "rejected";

  const receiptNotes =
    options.notes?.trim() ||
    (options.action === "approve_and_queue"
      ? wasEdited
        ? "Explicit SME edits & sign-off recorded. Course package queued for Nuvola Academy curriculum & TCOLE review."
        : "Explicit SME sign-off recorded. Course package queued for Nuvola Academy curriculum & TCOLE review."
      : "Returned to Course Studio for instructor revisions before Nuvola review submission.");

  const receiptHash = sha256Canonical({
    receiptId,
    draftId: existing.id,
    academyId: existing.academyId,
    nuvolaQueueRef,
    actorName: options.actorName,
    action: options.action,
    decision,
    initialDraftDigest,
    finalOutputDigest,
    wasEdited,
    complianceScore: compliance.overallScore,
    createdAt: nowIso,
  });

  const receipt: SubmissionReceipt = {
    id: receiptId,
    receiptHash,
    draftId: existing.id,
    draftTitle: finalOutput.title,
    tcoleSubjectArea: finalOutput.tcoleSubjectArea,
    academyId: existing.academyId,
    instructorName: existing.instructorName,
    approvedBy: options.actorName,
    targetCeHours: finalOutput.targetCeHours,
    complianceScore: compliance.overallScore,
    nuvolaQueueRef,
    action: options.action,
    status: nextStatus,
    notes: receiptNotes,
    createdAt: nowIso,
    initialDraftDigest,
    finalOutputDigest,
    wasEdited,
    packageSummary: {
      moduleCount: finalOutput.modules.length,
      totalMinutes: compliance.totalModuleMinutes,
      objectiveCount: finalOutput.learningObjectives.length,
      examQuestionCount: finalOutput.examBank.length,
      statutoryCitationCount: finalOutput.statutoryReferences.length,
    },
  };

  const updated: CourseDraft = {
    ...existing,
    title: finalOutput.title,
    slug: slugifyTitle(finalOutput.title),
    tcoleSubjectArea: finalOutput.tcoleSubjectArea,
    targetCeHours: finalOutput.targetCeHours,
    targetAudience: finalOutput.targetAudience,
    outlineNotes: finalOutput.outlineNotes,
    statutoryReferences: [...finalOutput.statutoryReferences],
    learningObjectives: [...finalOutput.learningObjectives],
    modules: deepClone(finalOutput.modules),
    examBank: deepClone(finalOutput.examBank),
    compliance,
    initialDraft,
    initialDraftDigest,
    finalOutput,
    finalOutputDigest,
    wasEdited,
    status: nextStatus,
    queuedAt: options.action === "approve_and_queue" ? nowIso : existing.queuedAt,
    approvedBy: options.action === "approve_and_queue" ? options.actorName : existing.approvedBy,
    approvalReceiptId: receipt.id,
    reviewNotes: receiptNotes,
    updatedAt: nowIso,
  };

  store.drafts[idx] = updated;
  store.receipts.unshift(receipt);

  emitOrganismEpisode({
    episodeKey: `${partitionKey}:draft:${existing.id}:${receiptId}`,
    taskFamily: "tcole_syllabus_scaffolding",
    objective: `${initialDraft.tcoleSubjectArea} (${initialDraft.targetCeHours} CE hrs): ${initialDraft.title}`,
    initialDraft,
    finalOutput,
    wasEdited,
    decision,
    rationale: receiptNotes,
    citedProcedures: existing.citedProcedures ?? [],
    receiptHash,
    mode: options.runtime?.mode ?? "sandbox",
    forwardAuthHeader: options.runtime?.forwardAuthHeader,
    forwardAmosIdentity: options.runtime?.forwardAmosIdentity,
  });

  return {
    ok: true,
    draft: updated,
    receipt,
    preferencePair: {
      initialDraft,
      initialDraftDigest,
      finalOutput: deepClone(finalOutput),
      finalOutputDigest,
      wasEdited,
    },
  };
}

export function getStudioSummary(partitionKey: string) {
  const store = getStore(partitionKey);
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
