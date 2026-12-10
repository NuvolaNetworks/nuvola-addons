export type TargetStateCode =
  | "MO"
  | "OK"
  | "AR"
  | "LA"
  | "NM"
  | "CO"
  | "FL"
  | "GA"
  | "TN"
  | "AZ";

export type ApprovalRouteId =
  | "out_of_state_filing"
  | "agency_head_approval"
  | "iadlest_ncp"
  | "direct_post_approval";

export type CreditEligibility = "eligible" | "conditional" | "ineligible";

export interface MandatoryTopicRule {
  id: string;
  label: string;
  requiredHours: number;
  acceptedTags: string[];
  recommendedNuvolaCourse: string;
}

export interface StatePostRule {
  code: TargetStateCode;
  name: string;
  postAuthority: string;
  portalUrl: string;
  submissionEmail: string;
  requiredHours: number;
  cycleLabel: string;
  acceptedRoutes: ApprovalRouteId[];
  preferredRoute: ApprovalRouteId;
  acceptsIadlestNcp: boolean;
  requiresAgencyChiefSignature: boolean;
  requiresCourseSyllabus: boolean;
  turnaroundDays: string;
  lateralNote: string;
  mandatoryTopics: MandatoryTopicRule[];
}

export interface CompletedCertificate {
  id: string;
  courseCode: string;
  title: string;
  provider: string;
  originState: string;
  completedAt: string;
  hours: number;
  iadlestNcp: boolean;
  iadlestId?: string;
  certificateNumber: string;
  topicTags: string[];
  txStateSpecificOnly?: boolean;
  syllabusSummary: string;
  instructorCredentials: string;
}

export interface CrosswalkRow {
  certificate: CompletedCertificate;
  eligibility: CreditEligibility;
  mappedCreditHours: number;
  targetCategory: string;
  recommendedRoute: ApprovalRouteId;
  rationale: string;
  matchedMandatoryTopics: string[];
}

export interface MissingTopicWarning {
  topicId: string;
  label: string;
  requiredHours: number;
  coveredHours: number;
  missingHours: number;
  recommendedNuvolaCourse: string;
}

export interface ReciprocityAnalysis {
  targetState: StatePostRule;
  totalCompletedHours: number;
  transferableHours: number;
  conditionalHours: number;
  ineligibleHours: number;
  projectedAcceptedHours: number;
  requiredHours: number;
  remainingHoursNeeded: number;
  readinessPercent: number;
  recommendedRoute: ApprovalRouteId;
  recommendedRouteLabel: string;
  crosswalk: CrosswalkRow[];
  missingTopics: MissingTopicWarning[];
  status: "ready_to_file" | "needs_agency_signoff" | "hours_or_topics_missing";
}

export type PacketStatus =
  | "awaiting_officer_approval"
  | "submitted"
  | "revision_requested";

export interface PacketApprovalDraftPayload {
  targetState: TargetStateCode;
  targetAgency: string;
  approvalRoute: ApprovalRouteId;
  pricingTier: "$9/mo member" | "$29 one-time filing packet";
  summary: string;
  destination: string;
  hoursClaimed: number;
  coverSummary: string;
  [key: string]: unknown;
}

export interface FilingPacket {
  id: string;
  createdAt: string;
  updatedAt: string;
  memberId: string;
  officerName: string;
  badgeNumber: string;
  tcolePid: string;
  homeState: string;
  originatingAgency: string;
  targetAgency: string;
  targetState: TargetStateCode;
  postAuthority: string;
  submissionEmail: string;
  portalUrl: string;
  approvalRoute: ApprovalRouteId;
  approvalRouteLabel: string;
  pricingTier: "$9/mo member" | "$29 one-time filing packet";
  status: PacketStatus;
  transferableHours: number;
  conditionalHours: number;
  requiredHours: number;
  missingTopicCount: number;
  certificateIds: string[];
  requiredSignatures: string[];
  submissionChecklist: string[];
  coverSummary: string;
  draftSource?: "amos_qwen4" | "deterministic_fallback";
  initialDraft?: PacketApprovalDraftPayload;
  initialDraftDigest?: string;
  finalApproved?: PacketApprovalDraftPayload;
  finalOutput?: PacketApprovalDraftPayload;
  finalOutputDigest?: string;
  wasEdited?: boolean;
  citedProcedures?: string[];
  coverSheet: {
    packetId: string;
    preparedDate: string;
    officerName: string;
    badgeNumber: string;
    tcolePid: string;
    originatingAgency: string;
    targetAgency: string;
    targetPostBoard: string;
    filingRoute: string;
    totalHoursClaimed: number;
    cycleRequirement: string;
    coverSummary?: string;
  };
  crosswalkSummary: Array<{
    courseCode: string;
    title: string;
    provider: string;
    certificateNumber: string;
    hours: number;
    mappedCreditHours: number;
    eligibility: CreditEligibility;
    targetCategory: string;
    iadlestNcp: boolean;
  }>;
  markdown: string;
  approvalQueueId: string;
  receiptId?: string;
}

export interface ApprovalQueueItem {
  id: string;
  packetId: string;
  targetState: TargetStateCode;
  targetAgency: string;
  postAuthority: string;
  officerName: string;
  summary: string;
  coverSummary: string;
  destination: string;
  hoursClaimed: number;
  status: "pending_officer_signoff" | "approved_submitted" | "rejected_revision";
  createdAt: string;
  initialDraft: PacketApprovalDraftPayload;
  initialDraftDigest: string;
  finalApproved?: PacketApprovalDraftPayload;
  finalOutput?: PacketApprovalDraftPayload;
  finalOutputDigest?: string;
  wasEdited?: boolean;
  citedProcedures: string[];
  draftSource?: "amos_qwen4" | "deterministic_fallback";
  decidedAt?: string;
  decidedBy?: string;
  officerNote?: string;
  rationale?: string;
  receiptHash?: string;
  sha256?: string;
}

export interface ImmutableReceipt {
  id: string;
  timestamp: string;
  eventType:
    | "packet_assembled"
    | "officer_approved_filing"
    | "officer_requested_revision"
    | "certificate_logged";
  actor: string;
  targetState?: TargetStateCode;
  packetId?: string;
  summary: string;
  sha256: string;
  receiptHash: string;
  wasEdited?: boolean;
}
