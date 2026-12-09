import { createHash } from "node:crypto";
import { buildFilingPacketDraft, evaluateReciprocity } from "./engine.ts";
import type {
  ApprovalQueueItem,
  ApprovalRouteId,
  CompletedCertificate,
  FilingPacket,
  ImmutableReceipt,
  TargetStateCode,
} from "./types.ts";

export interface DemoOfficerProfile {
  memberId: string;
  officerName: string;
  memberEmail: string;
  badgeNumber: string;
  tcolePid: string;
  homeState: string;
  originatingAgency: string;
  academyName: string;
  academySlug: string;
}

export const DEMO_OFFICER_PROFILE: DemoOfficerProfile = {
  memberId: "mem_vance_482910",
  officerName: "Sgt. Marcus Vance",
  memberEmail: "m.vance@classen.nuvolaacademy.com",
  badgeNumber: "TX-482910",
  tcolePid: "482910",
  homeState: "TX",
  originatingAgency: "Travis County Constable Precinct 2 (TX)",
  academyName: "Classen-Buck Law Enforcement Training",
  academySlug: "classen",
};

interface PassportStoreState {
  certificates: CompletedCertificate[];
  packets: FilingPacket[];
  approvals: ApprovalQueueItem[];
  receipts: ImmutableReceipt[];
  seq: number;
}

function makeReceiptHash(seed: string): string {
  const digest = createHash("sha256").update(seed).digest("hex").slice(0, 24);
  return `rcpt_${digest}`;
}

function createSeededState(): PassportStoreState {
  const certificates: CompletedCertificate[] = [
    {
      id: "cert-tcole-1849",
      courseCode: "TCOLE #1849",
      title: "Crisis Intervention & Tactical De-Escalation",
      provider: "Classen-Buck Law Enforcement Training (Nuvola Academy)",
      originState: "TX",
      completedAt: "2026-08-14",
      hours: 8,
      iadlestNcp: true,
      iadlestId: "NCP-2026-TX-8841",
      certificateNumber: "CB-2026-1849-482910",
      topicTags: ["crisis-intervention", "mental-health", "de-escalation"],
      syllabusSummary:
        "8-hour behavioral health crisis response, verbal de-escalation, suicide intervention, and legal detention protocols.",
      instructorCredentials: "Sgt. Elena Morales, Master Peace Officer & IADLEST Certified Instructor",
    },
    {
      id: "cert-tcole-2107",
      courseCode: "TCOLE #2107",
      title: "Constitutional Law, Search & Seizure & Use-of-Force Update",
      provider: "Classen-Buck Law Enforcement Training (Nuvola Academy)",
      originState: "TX",
      completedAt: "2026-09-02",
      hours: 6,
      iadlestNcp: true,
      iadlestId: "NCP-2026-TX-9012",
      certificateNumber: "CB-2026-2107-482910",
      topicTags: ["legal", "constitutional-law", "search-seizure", "use-of-force"],
      syllabusSummary:
        "6-hour 4th/5th Amendment case law update, Graham v. Connor reasonableness analysis, and warrant exceptions.",
      instructorCredentials: "Lt. David Harlan, JD · Police Legal Advisor",
    },
    {
      id: "cert-tcole-3939",
      courseCode: "TCOLE #3939",
      title: "Cultural Diversity, Implicit Bias & Fair Policing",
      provider: "Classen-Buck Law Enforcement Training (Nuvola Academy)",
      originState: "TX",
      completedAt: "2026-09-19",
      hours: 4,
      iadlestNcp: true,
      iadlestId: "NCP-2026-TX-9155",
      certificateNumber: "CB-2026-3939-482910",
      topicTags: ["cultural-diversity", "bias", "racial-profiling"],
      syllabusSummary:
        "4-hour bias-free policing, procedural justice, traffic stop equity, and community trust strategies.",
      instructorCredentials: "Capt. Raymond Ortiz, TCOLE Master Instructor",
    },
    {
      id: "cert-tcole-3270",
      courseCode: "TCOLE #3270",
      title: "Human Trafficking Advanced Interdiction & Victim Identification",
      provider: "Classen-Buck Law Enforcement Training (Nuvola Academy)",
      originState: "TX",
      completedAt: "2026-10-05",
      hours: 4,
      iadlestNcp: false,
      certificateNumber: "CB-2026-3270-482910",
      topicTags: ["human-trafficking", "investigations", "child-safety"],
      syllabusSummary:
        "4-hour highway & hotel interdiction indicators, trauma-informed victim interviews, and multi-jurisdiction task force referrals.",
      instructorCredentials: "Det. Sarah Kim, Texas Human Trafficking Task Force",
    },
    {
      id: "cert-tcole-3722",
      courseCode: "TCOLE #3722",
      title: "Officer Wellness, Resilience & Peer Support",
      provider: "Classen-Buck Law Enforcement Training (Nuvola Academy)",
      originState: "TX",
      completedAt: "2026-10-21",
      hours: 4,
      iadlestNcp: true,
      iadlestId: "NCP-2026-TX-9440",
      certificateNumber: "CB-2026-3722-482910",
      topicTags: ["wellness", "interpersonal", "mental-health"],
      syllabusSummary:
        "4-hour cumulative stress management, critical incident debriefing, sleep hygiene, and peer intervention.",
      instructorCredentials: "Dr. Jordan Brooks, Law Enforcement Psychologist",
    },
    {
      id: "cert-tcole-4064",
      courseCode: "TCOLE #4064",
      title: "Civilian Interaction, Ethics & Duty to Intervene",
      provider: "Classen-Buck Law Enforcement Training (Nuvola Academy)",
      originState: "TX",
      completedAt: "2026-11-04",
      hours: 2,
      iadlestNcp: false,
      certificateNumber: "CB-2026-4064-482910",
      topicTags: ["duty-to-intervene", "ethics", "interpersonal"],
      syllabusSummary:
        "2-hour peer intervention drills, constitutional duty to intervene, and supervisory accountability.",
      instructorCredentials: "Sgt. Elena Morales, Master Peace Officer",
    },
    {
      id: "cert-tcole-3188",
      courseCode: "TCOLE #3188",
      title: "Texas 89th Legislative State & Federal Law Update",
      provider: "Classen-Buck Law Enforcement Training (Nuvola Academy)",
      originState: "TX",
      completedAt: "2026-11-12",
      hours: 4,
      iadlestNcp: false,
      certificateNumber: "CB-2026-3188-482910",
      topicTags: ["texas-statute", "legislative-update"],
      txStateSpecificOnly: true,
      syllabusSummary:
        "Texas Penal Code & Code of Criminal Procedure legislative amendments specific to Texas peace officers.",
      instructorCredentials: "Lt. David Harlan, JD · Police Legal Advisor",
    },
  ];

  // Seed 2 realistic packets: MO (queued awaiting officer approval) and OK (already officer-approved & submitted)
  const moAnalysis = evaluateReciprocity(certificates, "MO");
  const moPacket = buildFilingPacketDraft({
    id: "pkt-mo-2026-001",
    approvalQueueId: "apr-mo-001",
    nowIso: "2026-12-08T16:10:00Z",
    memberId: DEMO_OFFICER_PROFILE.memberId,
    officerName: DEMO_OFFICER_PROFILE.officerName,
    badgeNumber: DEMO_OFFICER_PROFILE.badgeNumber,
    tcolePid: DEMO_OFFICER_PROFILE.tcolePid,
    homeState: DEMO_OFFICER_PROFILE.homeState,
    originatingAgency: DEMO_OFFICER_PROFILE.originatingAgency,
    targetAgency: "Springfield Police Department (MO) — Lateral Transfer",
    targetState: "MO",
    pricingTier: "$9/mo member",
    analysis: moAnalysis,
  });

  const okAnalysis = evaluateReciprocity(certificates, "OK");
  const okReceiptId = "rcpt-seed-ok-002";
  const okReceiptHash = makeReceiptHash(
    "pkt-ok-2026-002|OK|officer_approved_filing|2026-12-04T19:42:00Z"
  );
  const okPacket: FilingPacket = {
    ...buildFilingPacketDraft({
      id: "pkt-ok-2026-002",
      approvalQueueId: "apr-ok-002",
      nowIso: "2026-12-04T18:15:00Z",
      memberId: DEMO_OFFICER_PROFILE.memberId,
      officerName: DEMO_OFFICER_PROFILE.officerName,
      badgeNumber: DEMO_OFFICER_PROFILE.badgeNumber,
      tcolePid: DEMO_OFFICER_PROFILE.tcolePid,
      homeState: DEMO_OFFICER_PROFILE.homeState,
      originatingAgency: DEMO_OFFICER_PROFILE.originatingAgency,
      targetAgency: "Tulsa Police Department (OK) — Dual-State Commission",
      targetState: "OK",
      pricingTier: "$29 one-time filing packet",
      analysis: okAnalysis,
    }),
    status: "submitted",
    updatedAt: "2026-12-04T19:42:00Z",
    receiptId: okReceiptId,
  };

  const approvals: ApprovalQueueItem[] = [
    {
      id: "apr-mo-001",
      packetId: moPacket.id,
      targetState: "MO",
      postAuthority: moPacket.postAuthority,
      officerName: moPacket.officerName,
      summary: `Submit ${moPacket.transferableHours + moPacket.conditionalHours}h CLEE reciprocity packet (${moPacket.approvalRouteLabel}) to Missouri POST.`,
      destination: moPacket.submissionEmail,
      hoursClaimed: moPacket.transferableHours + moPacket.conditionalHours,
      status: "pending_officer_signoff",
      createdAt: moPacket.createdAt,
    },
    {
      id: "apr-ok-002",
      packetId: okPacket.id,
      targetState: "OK",
      postAuthority: okPacket.postAuthority,
      officerName: okPacket.officerName,
      summary: `Submit ${okPacket.transferableHours + okPacket.conditionalHours}h CLEET out-of-state CE packet to Oklahoma CLEET.`,
      destination: okPacket.submissionEmail,
      hoursClaimed: okPacket.transferableHours + okPacket.conditionalHours,
      status: "approved_submitted",
      createdAt: okPacket.createdAt,
      decidedAt: "2026-12-04T19:42:00Z",
      decidedBy: "Sgt. Marcus Vance (Badge TX-482910)",
      officerNote: "Verified syllabus & Chief signature attached. Cleared for CLEET submission.",
      receiptHash: okReceiptHash,
    },
  ];

  const receipts: ImmutableReceipt[] = [
    {
      id: "rcpt-seed-mo-001",
      timestamp: "2026-12-08T16:10:00Z",
      eventType: "packet_assembled",
      actor: "Nuvola CE Passport Engine",
      targetState: "MO",
      packetId: moPacket.id,
      summary: `Assembled MO POST reciprocity packet (${moPacket.transferableHours + moPacket.conditionalHours}h) and parked in Officer Approval Queue.`,
      receiptHash: makeReceiptHash("pkt-mo-2026-001|MO|packet_assembled|2026-12-08T16:10:00Z"),
    },
    {
      id: okReceiptId,
      timestamp: "2026-12-04T19:42:00Z",
      eventType: "officer_approved_filing",
      actor: "Sgt. Marcus Vance (Badge TX-482910)",
      targetState: "OK",
      packetId: okPacket.id,
      summary: `Officer signed & approved OK CLEET filing packet (${okPacket.transferableHours + okPacket.conditionalHours}h) for dispatch to ${okPacket.submissionEmail}.`,
      receiptHash: okReceiptHash,
    },
  ];

  return {
    certificates,
    packets: [moPacket, okPacket],
    approvals,
    receipts,
    seq: 3,
  };
}

const globalStoreKey = "__NUVOLA_CE_PASSPORT_STORE__";

function getState(): PassportStoreState {
  const g = globalThis as Record<string, unknown>;
  if (!g[globalStoreKey]) {
    g[globalStoreKey] = createSeededState();
  }
  return g[globalStoreKey] as PassportStoreState;
}

export function resetPassportStore(): void {
  const g = globalThis as Record<string, unknown>;
  g[globalStoreKey] = createSeededState();
}

export function listCertificates(): CompletedCertificate[] {
  return [...getState().certificates];
}

export function listPackets(filters?: {
  targetState?: string;
  status?: string;
  memberId?: string;
}): FilingPacket[] {
  let result = [...getState().packets];
  if (filters?.targetState) {
    const code = filters.targetState.toUpperCase();
    result = result.filter((p) => p.targetState === code);
  }
  if (filters?.status) {
    result = result.filter((p) => p.status === filters.status);
  }
  if (filters?.memberId) {
    result = result.filter((p) => p.memberId === filters.memberId);
  }
  return result;
}

export function listApprovals(): ApprovalQueueItem[] {
  return [...getState().approvals];
}

export function listReceipts(): ImmutableReceipt[] {
  return [...getState().receipts];
}

export function addCertificate(input: {
  courseCode: string;
  title: string;
  provider?: string;
  originState?: string;
  completedAt?: string;
  hours: number;
  iadlestNcp?: boolean;
  iadlestId?: string;
  certificateNumber?: string;
  topicTags?: string[];
  txStateSpecificOnly?: boolean;
  syllabusSummary?: string;
  instructorCredentials?: string;
  actor?: string;
}): { certificate: CompletedCertificate; receipt: ImmutableReceipt } {
  const state = getState();
  state.seq += 1;
  const nowIso = new Date().toISOString();
  const id = `cert-custom-${String(state.seq).padStart(3, "0")}`;

  const certificate: CompletedCertificate = {
    id,
    courseCode: input.courseCode.trim(),
    title: input.title.trim(),
    provider:
      input.provider?.trim() ||
      "Classen-Buck Law Enforcement Training (Nuvola Academy)",
    originState: (input.originState?.trim() || "TX").toUpperCase(),
    completedAt: input.completedAt?.trim() || nowIso.slice(0, 10),
    hours: Number(input.hours),
    iadlestNcp: Boolean(input.iadlestNcp),
    iadlestId: input.iadlestNcp
      ? input.iadlestId?.trim() || `NCP-2026-TX-${9500 + state.seq}`
      : undefined,
    certificateNumber:
      input.certificateNumber?.trim() ||
      `CB-2026-${input.courseCode.replace(/[^A-Za-z0-9]/g, "")}-${state.seq}`,
    topicTags:
      input.topicTags && input.topicTags.length > 0
        ? input.topicTags.map((t) => t.trim().toLowerCase()).filter(Boolean)
        : ["general-ce"],
    txStateSpecificOnly: Boolean(input.txStateSpecificOnly),
    syllabusSummary:
      input.syllabusSummary?.trim() ||
      `${input.hours}-hour accredited continuing education course completed through Nuvola Academy.`,
    instructorCredentials:
      input.instructorCredentials?.trim() ||
      "Nuvola Academy Certified Law Enforcement Instructor",
  };

  state.certificates.unshift(certificate);

  const receipt: ImmutableReceipt = {
    id: `rcpt-${String(state.seq).padStart(4, "0")}`,
    timestamp: nowIso,
    eventType: "certificate_logged",
    actor: input.actor || DEMO_OFFICER_PROFILE.officerName,
    summary: `Added certificate ${certificate.courseCode} (${certificate.title}, ${certificate.hours}h${certificate.iadlestNcp ? ", IADLEST NCP" : ""}).`,
    receiptHash: makeReceiptHash(`${id}|${certificate.certificateNumber}|${nowIso}`),
  };

  state.receipts.unshift(receipt);
  return { certificate, receipt };
}

export function assembleAndQueuePacket(input: {
  targetState: TargetStateCode;
  memberId?: string;
  officerName?: string;
  badgeNumber?: string;
  tcolePid?: string;
  homeState?: string;
  originatingAgency?: string;
  targetAgency?: string;
  approvalRoute?: ApprovalRouteId;
  pricingTier?: "$9/mo member" | "$29 one-time filing packet";
  actor?: string;
}): {
  packet: FilingPacket;
  approval: ApprovalQueueItem;
  receipt: ImmutableReceipt;
  analysis: ReturnType<typeof evaluateReciprocity>;
} {
  const state = getState();
  state.seq += 1;
  const nowIso = new Date().toISOString();

  const analysis = evaluateReciprocity(state.certificates, input.targetState);
  const packetId = `pkt-${input.targetState.toLowerCase()}-2026-${String(state.seq).padStart(3, "0")}`;
  const approvalId = `apr-${input.targetState.toLowerCase()}-${String(state.seq).padStart(3, "0")}`;

  const officerName = input.officerName?.trim() || DEMO_OFFICER_PROFILE.officerName;
  const targetAgency =
    input.targetAgency?.trim() ||
    `${analysis.targetState.name} Receiving Law Enforcement Agency`;

  const packet = buildFilingPacketDraft({
    id: packetId,
    approvalQueueId: approvalId,
    nowIso,
    memberId: input.memberId?.trim() || DEMO_OFFICER_PROFILE.memberId,
    officerName,
    badgeNumber: input.badgeNumber?.trim() || DEMO_OFFICER_PROFILE.badgeNumber,
    tcolePid: input.tcolePid?.trim() || DEMO_OFFICER_PROFILE.tcolePid,
    homeState: input.homeState?.trim() || DEMO_OFFICER_PROFILE.homeState,
    originatingAgency:
      input.originatingAgency?.trim() || DEMO_OFFICER_PROFILE.originatingAgency,
    targetAgency,
    targetState: input.targetState,
    approvalRoute: input.approvalRoute,
    pricingTier: input.pricingTier,
    analysis,
  });

  const hoursClaimed = packet.transferableHours + packet.conditionalHours;

  const approval: ApprovalQueueItem = {
    id: approvalId,
    packetId: packet.id,
    targetState: packet.targetState,
    postAuthority: packet.postAuthority,
    officerName: packet.officerName,
    summary: `Submit ${hoursClaimed}h ${packet.targetState} POST reciprocity packet (${packet.approvalRouteLabel}) to ${packet.postAuthority}.`,
    destination: packet.submissionEmail,
    hoursClaimed,
    status: "pending_officer_signoff",
    createdAt: nowIso,
  };

  const receipt: ImmutableReceipt = {
    id: `rcpt-${String(state.seq).padStart(4, "0")}`,
    timestamp: nowIso,
    eventType: "packet_assembled",
    actor: input.actor || "Nuvola CE Passport Engine",
    targetState: packet.targetState,
    packetId: packet.id,
    summary: `Assembled ${packet.targetState} POST filing packet (${hoursClaimed}h) and parked in Officer Approval Queue (no auto-filing).`,
    receiptHash: makeReceiptHash(`${packet.id}|${approval.id}|${nowIso}`),
  };

  state.packets.unshift(packet);
  state.approvals.unshift(approval);
  state.receipts.unshift(receipt);

  return { packet, approval, receipt, analysis };
}

export function decideApproval(input: {
  approvalId: string;
  action: "approve" | "reject";
  decidedBy?: string;
  officerNote?: string;
}): {
  approval: ApprovalQueueItem;
  packet: FilingPacket;
  receipt: ImmutableReceipt;
} {
  const state = getState();
  const approval = state.approvals.find((a) => a.id === input.approvalId);
  if (!approval) {
    throw new Error(`Approval queue item "${input.approvalId}" not found.`);
  }
  const packet = state.packets.find((p) => p.id === approval.packetId);
  if (!packet) {
    throw new Error(`Associated filing packet "${approval.packetId}" not found.`);
  }

  state.seq += 1;
  const nowIso = new Date().toISOString();
  const actor =
    input.decidedBy?.trim() ||
    `${DEMO_OFFICER_PROFILE.officerName} (Badge ${DEMO_OFFICER_PROFILE.badgeNumber})`;

  const receiptHash = makeReceiptHash(
    `${approval.id}|${packet.id}|${input.action}|${actor}|${nowIso}`
  );

  approval.decidedAt = nowIso;
  approval.decidedBy = actor;
  approval.officerNote =
    input.officerNote?.trim() ||
    (input.action === "approve"
      ? "Officer reviewed course crosswalk, verified syllabus attachments, and authorized POST submission."
      : "Officer requested packet revision prior to POST submission.");
  approval.receiptHash = receiptHash;
  approval.status =
    input.action === "approve" ? "approved_submitted" : "rejected_revision";

  packet.status =
    input.action === "approve" ? "submitted" : "revision_requested";
  packet.updatedAt = nowIso;

  const receiptId = `rcpt-${String(state.seq).padStart(4, "0")}`;
  packet.receiptId = receiptId;

  const receipt: ImmutableReceipt = {
    id: receiptId,
    timestamp: nowIso,
    eventType:
      input.action === "approve"
        ? "officer_approved_filing"
        : "officer_requested_revision",
    actor,
    targetState: packet.targetState,
    packetId: packet.id,
    summary:
      input.action === "approve"
        ? `Officer approved & signed ${packet.targetState} POST filing packet (${approval.hoursClaimed}h) for dispatch to ${packet.submissionEmail}.`
        : `Officer placed ${packet.targetState} POST packet (${packet.id}) on hold for revision.`,
    receiptHash,
  };

  state.receipts.unshift(receipt);

  return { approval, packet, receipt };
}
