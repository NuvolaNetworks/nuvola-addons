export type DemandUrgency = "critical" | "high" | "rising";

export interface DemandGap {
  id: string;
  slug: string;
  title: string;
  tcoleSubjectArea: string;
  tcoleCourseCodeHint: string;
  demandScore: number;
  learnerRequests: number;
  agencyRequests: number;
  targetCeHours: number;
  estimatedMonthlyPoolUsd: number;
  reviewBountyUsd: number;
  urgency: DemandUrgency;
  targetAudience: string;
  statutoryHooks: string[];
  learnerPainPoints: string[];
  suggestedObjectives: string[];
  updatedAt: string;
}

export type ModuleDeliveryMethod =
  | "video_lecture"
  | "statutory_walkthrough"
  | "case_study"
  | "scenario_drill";

export interface CourseModule {
  id: string;
  order: number;
  title: string;
  durationMinutes: number;
  deliveryMethod: ModuleDeliveryMethod;
  summary: string;
  keyTakeaways: string[];
  statutoryCitations: string[];
}

export interface ExamQuestion {
  id: string;
  number: number;
  moduleId: string;
  stem: string;
  options: [string, string, string, string];
  correctIndex: number;
  rationale: string;
  statutoryRef: string;
  objectiveIndex: number;
}

export type ComplianceCheckKey =
  | "learning_objectives"
  | "hour_math"
  | "quiz_coverage"
  | "statutory_citations";

export interface ComplianceCheckItem {
  key: ComplianceCheckKey;
  label: string;
  passed: boolean;
  score: number;
  maxScore: number;
  detail: string;
}

export interface ComplianceReport {
  overallScore: number;
  readyForSubmission: boolean;
  checks: ComplianceCheckItem[];
  totalModuleMinutes: number;
  requiredMinMinutes: number;
  targetMinutes: number;
  questionCount: number;
  citationCount: number;
}

export type DraftStatus =
  | "draft"
  | "pending_approval"
  | "queued_for_nuvola_review"
  | "changes_requested";

export interface CourseDraftPayload {
  title: string;
  tcoleSubjectArea: string;
  targetCeHours: number;
  targetAudience: string;
  outlineNotes: string;
  statutoryReferences: string[];
  learningObjectives: string[];
  modules: CourseModule[];
  examBank: ExamQuestion[];
}

export interface CourseDraft {
  id: string;
  slug: string;
  academyId: string;
  instructorName: string;
  instructorEmail: string;
  sourceDemandId?: string;
  title: string;
  tcoleSubjectArea: string;
  tcoleCourseCodeHint?: string;
  targetCeHours: number;
  targetAudience: string;
  outlineNotes: string;
  statutoryReferences: string[];
  learningObjectives: string[];
  modules: CourseModule[];
  examBank: ExamQuestion[];
  compliance: ComplianceReport;
  status: DraftStatus;
  estimatedMonthlyPoolUsd: number;
  reviewBountyUsd: number;
  createdAt: string;
  updatedAt: string;
  parkedAt?: string;
  parkedBy?: string;
  queuedAt?: string;
  approvedBy?: string;
  approvalReceiptId?: string;
  reviewNotes?: string;
  initialDraft?: CourseDraftPayload;
  initialDraftDigest?: string;
  finalOutput?: CourseDraftPayload;
  finalOutputDigest?: string;
  wasEdited?: boolean;
  citedProcedures?: string[];
  draftingModel?: string;
}

export interface SubmissionReceipt {
  id: string;
  receiptHash: string;
  draftId: string;
  draftTitle: string;
  tcoleSubjectArea: string;
  academyId: string;
  instructorName: string;
  approvedBy: string;
  targetCeHours: number;
  complianceScore: number;
  nuvolaQueueRef: string;
  action: "approve_and_queue" | "request_changes";
  status: "queued_for_nuvola_review" | "changes_requested";
  notes: string;
  createdAt: string;
  initialDraftDigest?: string;
  finalOutputDigest?: string;
  wasEdited?: boolean;
  packageSummary: {
    moduleCount: number;
    totalMinutes: number;
    objectiveCount: number;
    examQuestionCount: number;
    statutoryCitationCount: number;
  };
}

export interface StudioSessionView {
  authenticated: boolean;
  mode: "authenticated" | "sandbox";
  academyId: string;
  academyName: string;
  agencyName: string;
  instructorName: string;
  instructorEmail: string;
  role: string;
  poolStatus: "active_pool_sme" | "pro_instructor" | "demo";
  scopes: string[];
}
