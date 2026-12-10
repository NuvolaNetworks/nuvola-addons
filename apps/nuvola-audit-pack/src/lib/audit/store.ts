import {
  PartitionedAddonStore,
  generateWithAmosQwen,
  resolvePreferencePair,
  sha256Canonical,
  type NuvolaRuntimeMode,
} from "../nuvola/runtime.ts";

export type MandatedCourseKey =
  | "cultural_diversity"
  | "special_investigative"
  | "crisis_intervention"
  | "legislative_update"
  | "civilian_interaction";

export type CourseStatus = "completed" | "in_progress" | "missing";
export type OfficerDivision = "Patrol" | "CID" | "Admin";
export type ComplianceStatus = "compliant" | "at_risk" | "non_compliant";
export type NudgeStatus = "pending_approval" | "approved_sent" | "rejected";

export interface MandatedCourseDefinition {
  key: MandatedCourseKey;
  code: string;
  title: string;
  shortLabel: string;
  hours: number;
  authority: string;
}

export interface OfficerCourseRecord {
  key: MandatedCourseKey;
  code: string;
  title: string;
  shortLabel: string;
  hours: number;
  status: CourseStatus;
  completedAt?: string;
  certificateId?: string;
}

export interface OfficerRecord {
  id: string;
  seedId?: string;
  pid: string;
  badgeNumber: string;
  name: string;
  rank: string;
  division: OfficerDivision;
  email: string;
  licenseType:
    | "Master Peace Officer"
    | "Advanced Peace Officer"
    | "Intermediate Peace Officer"
    | "Basic Peace Officer";
  electiveHoursCompleted: number;
  cycleHoursRequired: number;
  licenseExpiresAt: string;
  daysUntilLicenseExpiry: number;
  mandatedCourses: Record<MandatedCourseKey, OfficerCourseRecord>;
}

export interface ComputedOfficer extends OfficerRecord {
  mandatedHoursCompleted: number;
  cycleHoursCompleted: number;
  missingHours: number;
  missingMandatedCourses: OfficerCourseRecord[];
  status: ComplianceStatus;
}

export interface NudgeDraftPayload {
  subject: string;
  body: string;
  officerId: string;
  officerPid: string;
  officerEmail: string;
  urgency: "critical" | "elevated" | "routine";
  missingHours: number;
  missingCourses: string[];
  [key: string]: unknown;
}

export interface OfficerNudge {
  id: string;
  agencyId: string;
  officerId: string;
  officerPid: string;
  officerName: string;
  officerRank: string;
  officerEmail: string;
  subject: string;
  body: string;
  missingHours: number;
  missingCourses: string[];
  urgency: "critical" | "elevated" | "routine";
  status: NudgeStatus;
  autoSent: false;
  source: "ui" | "mcp";
  draftSource?: "amos_qwen4" | "deterministic_fallback";
  draftedBy: string;
  draftedAt: string;
  initialDraft: NudgeDraftPayload;
  initialDraftDigest: string;
  finalApproved?: NudgeDraftPayload;
  finalOutput?: NudgeDraftPayload;
  finalOutputDigest?: string;
  wasEdited?: boolean;
  citedProcedures: string[];
  rationale?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  deliveryReference?: string;
  receiptSha256?: string;
}

export interface AuditReceipt {
  id: string;
  agencyId: string;
  action:
    | "nudge_drafted"
    | "nudge_approved_sent"
    | "nudge_rejected"
    | "binder_generated"
    | "course_verified";
  actor: string;
  source: "ui" | "mcp" | "system";
  summary: string;
  targetId: string;
  timestamp: string;
  sha256: string;
  wasEdited?: boolean;
}

export interface AgencyProfile {
  id: string;
  name: string;
  tcoleAgencyNumber: string;
  cityState: string;
  chiefOrSheriff: string;
  trainingCoordinator: string;
  cycleLabel: string;
  cycleStart: string;
  cycleEnd: string;
  officers: OfficerRecord[];
}

export interface AgencyComplianceSummary {
  agency: {
    id: string;
    name: string;
    tcoleAgencyNumber: string;
    cityState: string;
    chiefOrSheriff: string;
    trainingCoordinator: string;
    cycleLabel: string;
    cycleStart: string;
    cycleEnd: string;
  };
  metrics: {
    compliancePct: number;
    totalOfficers: number;
    compliantCount: number;
    atRiskCount: number;
    nonCompliantCount: number;
    totalMissingHours: number;
    pendingNudgesCount: number;
    sentNudgesCount: number;
  };
  missingMandatedCourseBreakdown: Array<{
    key: MandatedCourseKey;
    code: string;
    title: string;
    hours: number;
    officersMissing: number;
    officersInProgress: number;
  }>;
  officers: ComputedOfficer[];
}

export interface InspectionBinder {
  binderId: string;
  generatedAt: string;
  requestedBy: string;
  integritySha256: string;
  agency: AgencyComplianceSummary["agency"];
  metrics: AgencyComplianceSummary["metrics"];
  missingMandatedCourseBreakdown: AgencyComplianceSummary["missingMandatedCourseBreakdown"];
  rosterChecklist: Array<{
    pid: string;
    badgeNumber: string;
    name: string;
    rank: string;
    division: OfficerDivision;
    licenseType: string;
    cycleHoursCompleted: number;
    cycleHoursRequired: number;
    missingHours: number;
    licenseExpiresAt: string;
    status: ComplianceStatus;
    mandatedCompletedCount: number;
    mandatedTotalCount: number;
    missingCourses: string[];
  }>;
  completionReceipts: Array<{
    officerPid: string;
    officerName: string;
    courseCode: string;
    courseTitle: string;
    hours: number;
    completedAt: string;
    certificateId: string;
  }>;
  remediationPlan: Array<{
    priority: "P1-URGENT" | "P2-AT_RISK";
    officerPid: string;
    officerName: string;
    rank: string;
    division: OfficerDivision;
    missingHours: number;
    missingCourses: string[];
    recommendedAction: string;
    targetCompletionDate: string;
  }>;
  governanceAuditTrail: AuditReceipt[];
  markdown: string;
}

export const MANDATED_COURSE_CATALOG: readonly MandatedCourseDefinition[] = [
  {
    key: "cultural_diversity",
    code: "TCOLE #3939",
    title: "Cultural Diversity",
    shortLabel: "Cultural Div.",
    hours: 8,
    authority: "Tex. Occ. Code §1701.352",
  },
  {
    key: "special_investigative",
    code: "TCOLE #3232",
    title: "Special Investigative Topics",
    shortLabel: "Spec. Inv.",
    hours: 8,
    authority: "Tex. Occ. Code §1701.352",
  },
  {
    key: "crisis_intervention",
    code: "TCOLE #1850",
    title: "Crisis Intervention Training (CIT)",
    shortLabel: "Crisis (CIT)",
    hours: 8,
    authority: "Tex. Occ. Code §1701.352",
  },
  {
    key: "legislative_update",
    code: "TCOLE #3188",
    title: "State & Federal Law Update",
    shortLabel: "Leg. Update",
    hours: 4,
    authority: "89th Legislature Mandate",
  },
  {
    key: "civilian_interaction",
    code: "TCOLE #30418",
    title: "Civilian Interaction Training",
    shortLabel: "Civilian Int.",
    hours: 2,
    authority: "SB 30 Mandate",
  },
] as const;

export const DEFAULT_AGENCY_ID = "parmer-county-so";

function buildCourseMap(
  statuses: Record<MandatedCourseKey, { status: CourseStatus; completedAt?: string; cert?: string }>
): Record<MandatedCourseKey, OfficerCourseRecord> {
  const result = {} as Record<MandatedCourseKey, OfficerCourseRecord>;
  for (const def of MANDATED_COURSE_CATALOG) {
    const entry = statuses[def.key];
    result[def.key] = {
      key: def.key,
      code: def.code,
      title: def.title,
      shortLabel: def.shortLabel,
      hours: def.hours,
      status: entry.status,
      completedAt: entry.completedAt,
      certificateId: entry.cert,
    };
  }
  return result;
}

function createSeedAgencies(): Record<string, AgencyProfile> {
  const parmerOfficers: OfficerRecord[] = [
    {
      id: "off-parmer-01",
      seedId: "off-parmer-01",
      pid: "418290",
      badgeNumber: "SO-101",
      name: "Eric Geske",
      rank: "Chief Deputy",
      division: "Admin",
      email: "e.geske@parmercountyso.gov",
      licenseType: "Master Peace Officer",
      electiveHoursCompleted: 14,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-08-31",
      daysUntilLicenseExpiry: 265,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2025-11-12", cert: "NUV-3939-418290" },
        special_investigative: { status: "completed", completedAt: "2026-01-19", cert: "NUV-3232-418290" },
        crisis_intervention: { status: "completed", completedAt: "2026-02-04", cert: "NUV-1850-418290" },
        legislative_update: { status: "completed", completedAt: "2026-03-14", cert: "NUV-3188-418290" },
        civilian_interaction: { status: "completed", completedAt: "2025-10-08", cert: "NUV-30418-418290" },
      }),
    },
    {
      id: "off-parmer-02",
      seedId: "off-parmer-02",
      pid: "527104",
      badgeNumber: "SO-104",
      name: "Marisol Delgado",
      rank: "Sergeant",
      division: "Patrol",
      email: "m.delgado@parmercountyso.gov",
      licenseType: "Advanced Peace Officer",
      electiveHoursCompleted: 12,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-08-31",
      daysUntilLicenseExpiry: 265,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2025-10-22", cert: "NUV-3939-527104" },
        special_investigative: { status: "completed", completedAt: "2026-01-08", cert: "NUV-3232-527104" },
        crisis_intervention: { status: "completed", completedAt: "2026-02-27", cert: "NUV-1850-527104" },
        legislative_update: { status: "completed", completedAt: "2026-03-02", cert: "NUV-3188-527104" },
        civilian_interaction: { status: "completed", completedAt: "2025-09-29", cert: "NUV-30418-527104" },
      }),
    },
    {
      id: "off-parmer-03",
      seedId: "off-parmer-03",
      pid: "603418",
      badgeNumber: "SO-112",
      name: "Caleb Henderson",
      rank: "Investigator",
      division: "CID",
      email: "c.henderson@parmercountyso.gov",
      licenseType: "Advanced Peace Officer",
      electiveHoursCompleted: 10,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-08-31",
      daysUntilLicenseExpiry: 265,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2025-12-03", cert: "NUV-3939-603418" },
        special_investigative: { status: "completed", completedAt: "2026-01-11", cert: "NUV-3232-603418" },
        crisis_intervention: { status: "completed", completedAt: "2026-02-18", cert: "NUV-1850-603418" },
        legislative_update: { status: "completed", completedAt: "2026-04-06", cert: "NUV-3188-603418" },
        civilian_interaction: { status: "completed", completedAt: "2025-10-15", cert: "NUV-30418-603418" },
      }),
    },
    {
      id: "off-parmer-04",
      seedId: "off-parmer-04",
      pid: "712985",
      badgeNumber: "SO-118",
      name: "Derrick Morales",
      rank: "Deputy",
      division: "Patrol",
      email: "d.morales@parmercountyso.gov",
      licenseType: "Intermediate Peace Officer",
      electiveHoursCompleted: 10,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-02-14",
      daysUntilLicenseExpiry: 67,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2025-11-28", cert: "NUV-3939-712985" },
        special_investigative: { status: "in_progress" },
        crisis_intervention: { status: "completed", completedAt: "2026-03-21", cert: "NUV-1850-712985" },
        legislative_update: { status: "completed", completedAt: "2026-04-12", cert: "NUV-3188-712985" },
        civilian_interaction: { status: "completed", completedAt: "2025-10-02", cert: "NUV-30418-712985" },
      }),
    },
    {
      id: "off-parmer-05",
      seedId: "off-parmer-05",
      pid: "789412",
      badgeNumber: "SO-121",
      name: "Tanner Holloway",
      rank: "Deputy",
      division: "Patrol",
      email: "t.holloway@parmercountyso.gov",
      licenseType: "Basic Peace Officer",
      electiveHoursCompleted: 4,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-01-20",
      daysUntilLicenseExpiry: 42,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "missing" },
        special_investigative: { status: "missing" },
        crisis_intervention: { status: "completed", completedAt: "2026-02-09", cert: "NUV-1850-789412" },
        legislative_update: { status: "missing" },
        civilian_interaction: { status: "completed", completedAt: "2025-11-01", cert: "NUV-30418-789412" },
      }),
    },
    {
      id: "off-parmer-06",
      seedId: "off-parmer-06",
      pid: "645320",
      badgeNumber: "SO-107",
      name: "Hannah Whitaker",
      rank: "Lieutenant",
      division: "Admin",
      email: "h.whitaker@parmercountyso.gov",
      licenseType: "Master Peace Officer",
      electiveHoursCompleted: 16,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-08-31",
      daysUntilLicenseExpiry: 265,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2025-09-20", cert: "NUV-3939-645320" },
        special_investigative: { status: "completed", completedAt: "2025-12-11", cert: "NUV-3232-645320" },
        crisis_intervention: { status: "completed", completedAt: "2026-01-25", cert: "NUV-1850-645320" },
        legislative_update: { status: "completed", completedAt: "2026-03-09", cert: "NUV-3188-645320" },
        civilian_interaction: { status: "completed", completedAt: "2025-09-14", cert: "NUV-30418-645320" },
      }),
    },
    {
      id: "off-parmer-07",
      seedId: "off-parmer-07",
      pid: "734891",
      badgeNumber: "SO-115",
      name: "Javier Trevino",
      rank: "Detective",
      division: "CID",
      email: "j.trevino@parmercountyso.gov",
      licenseType: "Intermediate Peace Officer",
      electiveHoursCompleted: 8,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-03-10",
      daysUntilLicenseExpiry: 91,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2026-01-05", cert: "NUV-3939-734891" },
        special_investigative: { status: "completed", completedAt: "2026-02-14", cert: "NUV-3232-734891" },
        crisis_intervention: { status: "in_progress" },
        legislative_update: { status: "completed", completedAt: "2026-03-18", cert: "NUV-3188-734891" },
        civilian_interaction: { status: "completed", completedAt: "2025-11-19", cert: "NUV-30418-734891" },
      }),
    },
    {
      id: "off-parmer-08",
      seedId: "off-parmer-08",
      pid: "801246",
      badgeNumber: "SO-126",
      name: "Kendra Pruitt",
      rank: "Deputy",
      division: "Patrol",
      email: "k.pruitt@parmercountyso.gov",
      licenseType: "Basic Peace Officer",
      electiveHoursCompleted: 6,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-01-31",
      daysUntilLicenseExpiry: 53,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2026-02-01", cert: "NUV-3939-801246" },
        special_investigative: { status: "missing" },
        crisis_intervention: { status: "missing" },
        legislative_update: { status: "in_progress" },
        civilian_interaction: { status: "completed", completedAt: "2026-01-12", cert: "NUV-30418-801246" },
      }),
    },
    {
      id: "off-parmer-09",
      seedId: "off-parmer-09",
      pid: "590118",
      badgeNumber: "SO-109",
      name: "Raymond Castillo",
      rank: "Corporal",
      division: "Patrol",
      email: "r.castillo@parmercountyso.gov",
      licenseType: "Advanced Peace Officer",
      electiveHoursCompleted: 11,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-08-31",
      daysUntilLicenseExpiry: 265,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2025-10-11", cert: "NUV-3939-590118" },
        special_investigative: { status: "completed", completedAt: "2026-01-29", cert: "NUV-3232-590118" },
        crisis_intervention: { status: "completed", completedAt: "2026-03-04", cert: "NUV-1850-590118" },
        legislative_update: { status: "completed", completedAt: "2026-04-02", cert: "NUV-3188-590118" },
        civilian_interaction: { status: "completed", completedAt: "2025-10-11", cert: "NUV-30418-590118" },
      }),
    },
    {
      id: "off-parmer-10",
      seedId: "off-parmer-10",
      pid: "684509",
      badgeNumber: "SO-114",
      name: "Shelby McAllister",
      rank: "Investigator",
      division: "CID",
      email: "s.mcallister@parmercountyso.gov",
      licenseType: "Intermediate Peace Officer",
      electiveHoursCompleted: 10,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-04-01",
      daysUntilLicenseExpiry: 113,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2025-12-17", cert: "NUV-3939-684509" },
        special_investigative: { status: "completed", completedAt: "2026-02-02", cert: "NUV-3232-684509" },
        crisis_intervention: { status: "completed", completedAt: "2026-03-11", cert: "NUV-1850-684509" },
        legislative_update: { status: "missing" },
        civilian_interaction: { status: "completed", completedAt: "2025-11-05", cert: "NUV-30418-684509" },
      }),
    },
    {
      id: "off-parmer-11",
      seedId: "off-parmer-11",
      pid: "512047",
      badgeNumber: "SO-103",
      name: "Garrett Boone",
      rank: "Sergeant",
      division: "Admin",
      email: "g.boone@parmercountyso.gov",
      licenseType: "Master Peace Officer",
      electiveHoursCompleted: 12,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-08-31",
      daysUntilLicenseExpiry: 265,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2025-10-04", cert: "NUV-3939-512047" },
        special_investigative: { status: "completed", completedAt: "2025-12-20", cert: "NUV-3232-512047" },
        crisis_intervention: { status: "completed", completedAt: "2026-02-22", cert: "NUV-1850-512047" },
        legislative_update: { status: "completed", completedAt: "2026-03-30", cert: "NUV-3188-512047" },
        civilian_interaction: { status: "completed", completedAt: "2025-09-25", cert: "NUV-30418-512047" },
      }),
    },
    {
      id: "off-parmer-12",
      seedId: "off-parmer-12",
      pid: "761394",
      badgeNumber: "SO-122",
      name: "Nolan Ramirez",
      rank: "Deputy",
      division: "Patrol",
      email: "n.ramirez@parmercountyso.gov",
      licenseType: "Intermediate Peace Officer",
      electiveHoursCompleted: 6,
      cycleHoursRequired: 40,
      licenseExpiresAt: "2027-02-28",
      daysUntilLicenseExpiry: 81,
      mandatedCourses: buildCourseMap({
        cultural_diversity: { status: "completed", completedAt: "2025-12-09", cert: "NUV-3939-761394" },
        special_investigative: { status: "completed", completedAt: "2026-02-19", cert: "NUV-3232-761394" },
        crisis_intervention: { status: "completed", completedAt: "2026-04-04", cert: "NUV-1850-761394" },
        legislative_update: { status: "in_progress" },
        civilian_interaction: { status: "missing" },
      }),
    },
  ];

  const electraOfficers: OfficerRecord[] = parmerOfficers.slice(0, 10).map((off, idx) => ({
    ...off,
    id: `off-electra-${String(idx + 1).padStart(2, "0")}`,
    seedId: off.id,
    pid: String(Number(off.pid) + 11400),
    badgeNumber: `EPD-${201 + idx}`,
    email: off.email.replace("@parmercountyso.gov", "@electrapd.gov"),
    mandatedCourses: structuredClone(off.mandatedCourses),
  }));

  const hollywoodParkOfficers: OfficerRecord[] = parmerOfficers.slice(0, 10).map((off, idx) => ({
    ...off,
    id: `off-hppd-${String(idx + 1).padStart(2, "0")}`,
    seedId: off.id,
    pid: String(Number(off.pid) + 22800),
    badgeNumber: `HP-${301 + idx}`,
    email: off.email.replace("@parmercountyso.gov", "@hollywoodparkpd.gov"),
    mandatedCourses: structuredClone(off.mandatedCourses),
  }));

  const archerOfficers: OfficerRecord[] = parmerOfficers.slice(0, 10).map((off, idx) => ({
    ...off,
    id: `off-archer-${String(idx + 1).padStart(2, "0")}`,
    seedId: off.id,
    pid: String(Number(off.pid) + 33900),
    badgeNumber: `ACSO-${401 + idx}`,
    email: off.email.replace("@parmercountyso.gov", "@archercountyso.gov"),
    mandatedCourses: structuredClone(off.mandatedCourses),
  }));

  return {
    "parmer-county-so": {
      id: "parmer-county-so",
      name: "Parmer County Sheriff's Office",
      tcoleAgencyNumber: "TX-369000",
      cityState: "Farwell, TX",
      chiefOrSheriff: "Sheriff Randy Geries",
      trainingCoordinator: "Lt. Hannah Whitaker",
      cycleLabel: "TCOLE 2025–2027 Training Unit",
      cycleStart: "2025-09-01",
      cycleEnd: "2027-08-31",
      officers: parmerOfficers,
    },
    "electra-pd": {
      id: "electra-pd",
      name: "Electra Police Department",
      tcoleAgencyNumber: "TX-485000",
      cityState: "Electra, TX",
      chiefOrSheriff: "Chief Terry Mitchell",
      trainingCoordinator: "Sgt. Aaron Wells",
      cycleLabel: "TCOLE 2025–2027 Training Unit",
      cycleStart: "2025-09-01",
      cycleEnd: "2027-08-31",
      officers: electraOfficers,
    },
    "hollywood-park-pd": {
      id: "hollywood-park-pd",
      name: "Hollywood Park Police Department",
      tcoleAgencyNumber: "TX-029100",
      cityState: "Hollywood Park, TX",
      chiefOrSheriff: "Chief Shad Prichard",
      trainingCoordinator: "Capt. Monica Ortiz",
      cycleLabel: "TCOLE 2025–2027 Training Unit",
      cycleStart: "2025-09-01",
      cycleEnd: "2027-08-31",
      officers: hollywoodParkOfficers,
    },
    "archer-county-so": {
      id: "archer-county-so",
      name: "Archer County Sheriff's Office",
      tcoleAgencyNumber: "TX-009000",
      cityState: "Archer City, TX",
      chiefOrSheriff: "Sheriff Jack Curd",
      trainingCoordinator: "Chief Dep. Cole Vance",
      cycleLabel: "TCOLE 2025–2027 Training Unit",
      cycleStart: "2025-09-01",
      cycleEnd: "2027-08-31",
      officers: archerOfficers,
    },
  };
}

function buildSeedNudgeWithDraft(
  base: Omit<OfficerNudge, "initialDraft" | "initialDraftDigest" | "citedProcedures">
): OfficerNudge {
  const initialDraft: NudgeDraftPayload = {
    subject: base.subject,
    body: base.body,
    officerId: base.officerId,
    officerPid: base.officerPid,
    officerEmail: base.officerEmail,
    urgency: base.urgency,
    missingHours: base.missingHours,
    missingCourses: [...base.missingCourses],
  };
  const initialDraftDigest = sha256Canonical(initialDraft);
  return {
    ...base,
    initialDraft: structuredClone(initialDraft),
    initialDraftDigest,
    citedProcedures: [],
  };
}

function createSeedNudges(): OfficerNudge[] {
  return [
    buildSeedNudgeWithDraft({
      id: "ndg-seed-001",
      agencyId: DEFAULT_AGENCY_ID,
      officerId: "off-parmer-05",
      officerPid: "789412",
      officerName: "Tanner Holloway",
      officerRank: "Deputy",
      officerEmail: "t.holloway@parmercountyso.gov",
      subject:
        "[Action Required] TCOLE 2025–2027 Cycle Deficit — 26 hrs & 3 Mandated Courses Remaining",
      body: [
        "Deputy Tanner Holloway (PID #789412),",
        "",
        "Our TCOLE inspection readiness audit for Parmer County Sheriff's Office shows you currently have 14 of 40 required training hours completed for the 2025–2027 training unit (26 hours remaining).",
        "",
        "Outstanding statutory mandated courses:",
        "- TCOLE #3939 — Cultural Diversity (8 hrs)",
        "- TCOLE #3232 — Special Investigative Topics (8 hrs)",
        "- TCOLE #3188 — State & Federal Law Update (4 hrs)",
        "",
        "Please enroll via your Nuvola Academy training portal and complete at least one mandated course within 14 days so we remain inspection-ready ahead of your license review window.",
        "",
        "Respectfully,",
        "Lt. Hannah Whitaker — Training Coordinator, Parmer County Sheriff's Office",
      ].join("\n"),
      missingHours: 26,
      missingCourses: [
        "TCOLE #3939 Cultural Diversity",
        "TCOLE #3232 Special Investigative Topics",
        "TCOLE #3188 State & Federal Law Update",
      ],
      urgency: "critical",
      status: "pending_approval",
      autoSent: false,
      source: "mcp",
      draftSource: "deterministic_fallback",
      draftedBy: "AMOS Audit Assistant (MCP)",
      draftedAt: "2026-12-08T15:40:00.000Z",
    }),
    buildSeedNudgeWithDraft({
      id: "ndg-seed-002",
      agencyId: DEFAULT_AGENCY_ID,
      officerId: "off-parmer-08",
      officerPid: "801246",
      officerName: "Kendra Pruitt",
      officerRank: "Deputy",
      officerEmail: "k.pruitt@parmercountyso.gov",
      subject: "[Reminder] TCOLE Mandated Training Check-In — 24 hrs Remaining",
      body: [
        "Deputy Kendra Pruitt (PID #801246),",
        "",
        "Our Parmer County Sheriff's Office compliance review indicates you have 16 of 40 TCOLE cycle hours completed (24 hours remaining).",
        "",
        "Outstanding statutory mandated courses:",
        "- TCOLE #3232 — Special Investigative Topics (8 hrs)",
        "- TCOLE #1850 — Crisis Intervention Training (CIT) (8 hrs)",
        "- TCOLE #3188 — State & Federal Law Update (4 hrs — In Progress)",
        "",
        "Please finish your in-progress Legislative Update module in Nuvola Academy this week and schedule CIT / Special Investigative Topics with Training.",
        "",
        "Respectfully,",
        "Lt. Hannah Whitaker — Training Coordinator, Parmer County Sheriff's Office",
      ].join("\n"),
      missingHours: 24,
      missingCourses: [
        "TCOLE #3232 Special Investigative Topics",
        "TCOLE #1850 Crisis Intervention Training (CIT)",
        "TCOLE #3188 State & Federal Law Update",
      ],
      urgency: "critical",
      status: "pending_approval",
      autoSent: false,
      source: "ui",
      draftSource: "deterministic_fallback",
      draftedBy: "Lt. Hannah Whitaker",
      draftedAt: "2026-12-09T09:15:00.000Z",
    }),
  ];
}

function createSeedReceipts(): AuditReceipt[] {
  const entries: Array<Omit<AuditReceipt, "sha256">> = [
    {
      id: "rcpt-2026-1003",
      agencyId: DEFAULT_AGENCY_ID,
      action: "nudge_drafted",
      actor: "Lt. Hannah Whitaker",
      source: "ui",
      summary:
        "Queued compliance nudge for Deputy Kendra Pruitt (PID #801246) — awaiting coordinator approval.",
      targetId: "ndg-seed-002",
      timestamp: "2026-12-09T09:15:00.000Z",
    },
    {
      id: "rcpt-2026-1002",
      agencyId: DEFAULT_AGENCY_ID,
      action: "binder_generated",
      actor: "Lt. Hannah Whitaker",
      source: "ui",
      summary:
        "Compiled Q4 TCOLE Inspection Readiness Binder for Parmer County Sheriff's Office (12 officers audited).",
      targetId: "BND-2026-1201-PARMER",
      timestamp: "2026-12-01T16:22:00.000Z",
    },
    {
      id: "rcpt-2026-1001",
      agencyId: DEFAULT_AGENCY_ID,
      action: "nudge_approved_sent",
      actor: "Sheriff Randy Geries",
      source: "ui",
      summary:
        "Approved & dispatched TCOLE #3188 reminder to Cpl. Raymond Castillo (PID #590118) — course subsequently completed.",
      targetId: "ndg-seed-000",
      timestamp: "2026-11-24T14:05:00.000Z",
    },
  ];

  return entries.map((entry) => ({
    ...entry,
    sha256: sha256Canonical(entry),
  }));
}

export interface AuditPartitionState {
  agency: AgencyProfile | null;
  nudges: OfficerNudge[];
  receipts: AuditReceipt[];
  seq: number;
}

function hashNumber(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return hash;
}

function createAgencyTemplate(agencyId?: string, agencyName?: string): AgencyProfile {
  const templates = createSeedAgencies();
  const normalizedId = (agencyId ?? "").trim() || DEFAULT_AGENCY_ID;
  if (templates[normalizedId]) {
    const found = structuredClone(templates[normalizedId]);
    if (agencyName && agencyName.trim()) {
      found.name = agencyName.trim();
    }
    return found;
  }

  const base = templates[DEFAULT_AGENCY_ID];
  const displayName =
    (agencyName ?? "").trim() || normalizedId.replace(/-/g, " ").toUpperCase();
  const prefix =
    normalizedId
      .split(/[^a-zA-Z0-9]+/)
      .filter(Boolean)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("")
      .slice(0, 4) || "AGY";

  return {
    id: normalizedId,
    name: displayName,
    tcoleAgencyNumber: `TX-${Math.abs((hashNumber(normalizedId) % 899999) + 100000)}`,
    cityState: "Texas (Nuvola Academy Connected)",
    chiefOrSheriff: "Chief / Sheriff of Record",
    trainingCoordinator: "Agency Training Coordinator",
    cycleLabel: base.cycleLabel,
    cycleStart: base.cycleStart,
    cycleEnd: base.cycleEnd,
    officers: base.officers.map((off, idx) => ({
      ...off,
      id: `off-${normalizedId}-${String(idx + 1).padStart(2, "0")}`,
      seedId: off.id,
      badgeNumber: `${prefix}-${101 + idx}`,
      mandatedCourses: structuredClone(off.mandatedCourses),
    })),
  };
}

function initPartitionState(partitionKey: string): AuditPartitionState {
  if (partitionKey.startsWith("sandbox:")) {
    return {
      agency: createAgencyTemplate(DEFAULT_AGENCY_ID),
      nudges: createSeedNudges(),
      receipts: createSeedReceipts(),
      seq: 1004,
    };
  }
  return {
    agency: null,
    nudges: [],
    receipts: [],
    seq: 1001,
  };
}

const GLOBAL_STORE_KEY = "__NUVOLA_AUDIT_PACK_PARTITIONED_STORE_V3__";

export function getAuditPartitionStore(): PartitionedAddonStore<AuditPartitionState> {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = new PartitionedAddonStore<AuditPartitionState>(initPartitionState);
  }
  return g[GLOBAL_STORE_KEY] as PartitionedAddonStore<AuditPartitionState>;
}

export function resetAuditStore(): void {
  getAuditPartitionStore().reset();
}

function getPartitionState(partitionKey: string, nowMs?: number): AuditPartitionState {
  return getAuditPartitionStore().get(partitionKey, nowMs);
}

export function computeOfficer(officer: OfficerRecord): ComputedOfficer {
  const courseList = Object.values(officer.mandatedCourses);
  const mandatedHoursCompleted = courseList
    .filter((c) => c.status === "completed")
    .reduce((sum, c) => sum + c.hours, 0);

  const cycleHoursCompleted = mandatedHoursCompleted + officer.electiveHoursCompleted;
  const missingHours = Math.max(0, officer.cycleHoursRequired - cycleHoursCompleted);
  const missingMandatedCourses = courseList.filter((c) => c.status !== "completed");

  let status: ComplianceStatus;
  if (missingHours === 0 && missingMandatedCourses.length === 0) {
    status = "compliant";
  } else if (
    missingHours >= 16 ||
    missingMandatedCourses.length >= 3 ||
    officer.daysUntilLicenseExpiry <= 60
  ) {
    status = "non_compliant";
  } else {
    status = "at_risk";
  }

  return {
    ...officer,
    mandatedHoursCompleted,
    cycleHoursCompleted,
    missingHours,
    missingMandatedCourses,
    status,
  };
}

export function ensureAgencyProfile(
  partitionKey: string,
  agencyId?: string,
  agencyName?: string
): AgencyProfile {
  const state = getPartitionState(partitionKey);
  if (!state.agency) {
    const resolvedId =
      (agencyId ?? "").trim() ||
      (partitionKey.startsWith("tenant:") ? partitionKey.slice("tenant:".length) : DEFAULT_AGENCY_ID);
    state.agency = createAgencyTemplate(resolvedId, agencyName);
    if (resolvedId === DEFAULT_AGENCY_ID && state.nudges.length === 0) {
      state.nudges = createSeedNudges();
      state.receipts = createSeedReceipts();
      state.seq = 1004;
    }
  }
  return state.agency;
}

function buildSummaryFromPartition(
  agency: AgencyProfile,
  nudges: OfficerNudge[]
): AgencyComplianceSummary {
  const officers = agency.officers.map(computeOfficer);
  const totalOfficers = officers.length;
  const compliantCount = officers.filter((o) => o.status === "compliant").length;
  const atRiskCount = officers.filter((o) => o.status === "at_risk").length;
  const nonCompliantCount = officers.filter((o) => o.status === "non_compliant").length;
  const compliancePct =
    totalOfficers > 0 ? Math.round((compliantCount / totalOfficers) * 100) : 100;
  const totalMissingHours = officers.reduce((sum, o) => sum + o.missingHours, 0);

  const pendingNudgesCount = nudges.filter((n) => n.status === "pending_approval").length;
  const sentNudgesCount = nudges.filter((n) => n.status === "approved_sent").length;

  const missingMandatedCourseBreakdown = MANDATED_COURSE_CATALOG.map((def) => {
    let officersMissing = 0;
    let officersInProgress = 0;
    for (const off of officers) {
      const course = off.mandatedCourses[def.key];
      if (course.status === "missing") officersMissing += 1;
      if (course.status === "in_progress") officersInProgress += 1;
    }
    return {
      key: def.key,
      code: def.code,
      title: def.title,
      hours: def.hours,
      officersMissing,
      officersInProgress,
    };
  });

  return {
    agency: {
      id: agency.id,
      name: agency.name,
      tcoleAgencyNumber: agency.tcoleAgencyNumber,
      cityState: agency.cityState,
      chiefOrSheriff: agency.chiefOrSheriff,
      trainingCoordinator: agency.trainingCoordinator,
      cycleLabel: agency.cycleLabel,
      cycleStart: agency.cycleStart,
      cycleEnd: agency.cycleEnd,
    },
    metrics: {
      compliancePct,
      totalOfficers,
      compliantCount,
      atRiskCount,
      nonCompliantCount,
      totalMissingHours,
      pendingNudgesCount,
      sentNudgesCount,
    },
    missingMandatedCourseBreakdown,
    officers,
  };
}

export function createReadOnlySandboxPreview(existingSid?: string | null): {
  summary: AgencyComplianceSummary;
  nudges: OfficerNudge[];
  receipts: AuditReceipt[];
} {
  if (existingSid) {
    const peeked = getAuditPartitionStore().sandboxes.peek(`sandbox:${existingSid}`);
    if (peeked && peeked.agency) {
      return {
        summary: buildSummaryFromPartition(peeked.agency, peeked.nudges),
        nudges: [...peeked.nudges],
        receipts: [...peeked.receipts],
      };
    }
  }
  const fresh = initPartitionState("sandbox:preview");
  return {
    summary: buildSummaryFromPartition(fresh.agency!, fresh.nudges),
    nudges: fresh.nudges,
    receipts: fresh.receipts,
  };
}

export function getAgencyComplianceSummary(
  partitionKey: string,
  agencyId?: string,
  agencyName?: string
): AgencyComplianceSummary {
  const state = getPartitionState(partitionKey);
  const agency = ensureAgencyProfile(partitionKey, agencyId, agencyName);
  return buildSummaryFromPartition(agency, state.nudges);
}

function appendReceipt(
  partitionKey: string,
  agencyId: string,
  entry: Omit<AuditReceipt, "id" | "agencyId" | "timestamp" | "sha256">,
  extraCanonicalFields?: Record<string, unknown>
): AuditReceipt {
  const state = getPartitionState(partitionKey);
  const id = `rcpt-2026-${state.seq++}`;
  const timestamp = new Date().toISOString();
  const base = {
    id,
    agencyId,
    ...entry,
    timestamp,
  };
  const receipt: AuditReceipt = {
    ...base,
    sha256: sha256Canonical({
      app_slug: "nuvola-audit-pack",
      partition: partitionKey,
      ...base,
      ...(extraCanonicalFields ?? {}),
    }),
  };
  state.receipts.unshift(receipt);
  return receipt;
}

export function listAgencyNudges(partitionKey: string): OfficerNudge[] {
  const state = getPartitionState(partitionKey);
  ensureAgencyProfile(partitionKey);
  return [...state.nudges];
}

export function listAgencyReceipts(partitionKey: string): AuditReceipt[] {
  const state = getPartitionState(partitionKey);
  ensureAgencyProfile(partitionKey);
  return [...state.receipts];
}

function buildDeterministicNudgeText(
  agency: AgencyProfile,
  officer: ComputedOfficer,
  customNote?: string
): { subject: string; body: string } {
  const missingCourses = officer.missingMandatedCourses.map((c) => `${c.code} ${c.title}`);
  const subject =
    officer.missingHours > 0 || missingCourses.length > 0
      ? `[Action Required] TCOLE Cycle Check-In — ${officer.missingHours} hrs & ${missingCourses.length} Mandated Course(s) Remaining`
      : `[Compliance Confirmed] TCOLE 2025–2027 Cycle Standing — ${officer.name}`;

  const bodyLines = [
    `${officer.rank} ${officer.name} (TCOLE PID #${officer.pid}),`,
    "",
    `An inspection readiness audit for ${agency.name} (${agency.tcoleAgencyNumber}) shows you currently have ${officer.cycleHoursCompleted} of ${officer.cycleHoursRequired} required hours logged for the ${agency.cycleLabel} (${officer.missingHours} hours remaining).`,
    "",
  ];

  if (officer.missingMandatedCourses.length > 0) {
    bodyLines.push("Outstanding mandated courses:");
    for (const c of officer.missingMandatedCourses) {
      const note = c.status === "in_progress" ? " (In Progress)" : "";
      bodyLines.push(`- ${c.code} — ${c.title} (${c.hours} hrs)${note}`);
    }
    bodyLines.push("");
  }

  if (customNote && customNote.trim().length > 0) {
    bodyLines.push(`Coordinator note: ${customNote.trim()}`);
    bodyLines.push("");
  }

  bodyLines.push(
    "Please log into Nuvola Academy to complete your remaining courses and upload certificates so our department remains 100% TCOLE audit-ready.",
    "",
    "Respectfully,",
    `${agency.trainingCoordinator} — Training Coordinator, ${agency.name}`
  );

  return { subject, body: bodyLines.join("\n") };
}

export function draftOfficerNudge(input: {
  partitionKey: string;
  officerId: string;
  agencyId?: string;
  agencyName?: string;
  customNote?: string;
  draftedBy?: string;
  source?: "ui" | "mcp";
  draftOverride?: {
    subject: string;
    body: string;
    draftSource: "amos_qwen4" | "deterministic_fallback";
    citedProcedures: string[];
  };
}):
  | { ok: true; nudge: OfficerNudge; receipt: AuditReceipt }
  | { ok: false; error: string; status: number } {
  const state = getPartitionState(input.partitionKey);
  const agency = ensureAgencyProfile(input.partitionKey, input.agencyId, input.agencyName);

  const rawOfficer = agency.officers.find(
    (o) =>
      o.id === input.officerId ||
      o.pid === input.officerId ||
      o.seedId === input.officerId
  );
  if (!rawOfficer) {
    return {
      ok: false,
      error: `Officer '${input.officerId}' not found in agency '${agency.name}'.`,
      status: 404,
    };
  }

  const officer = computeOfficer(rawOfficer);
  const missingCourses = officer.missingMandatedCourses.map((c) => `${c.code} ${c.title}`);
  const urgency: OfficerNudge["urgency"] =
    officer.status === "non_compliant"
      ? "critical"
      : officer.status === "at_risk"
        ? "elevated"
        : "routine";

  const deterministic = buildDeterministicNudgeText(agency, officer, input.customNote);
  const subject = input.draftOverride?.subject || deterministic.subject;
  const body = input.draftOverride?.body || deterministic.body;

  const initialDraft: NudgeDraftPayload = {
    subject,
    body,
    officerId: officer.id,
    officerPid: officer.pid,
    officerEmail: officer.email,
    urgency,
    missingHours: officer.missingHours,
    missingCourses,
  };
  const initialDraftDigest = sha256Canonical(initialDraft);

  const nudge: OfficerNudge = {
    id: `ndg-${Date.now().toString(36)}-${state.seq++}`,
    agencyId: agency.id,
    officerId: officer.id,
    officerPid: officer.pid,
    officerName: officer.name,
    officerRank: officer.rank,
    officerEmail: officer.email,
    subject,
    body,
    missingHours: officer.missingHours,
    missingCourses,
    urgency,
    status: "pending_approval",
    autoSent: false,
    source: input.source ?? "ui",
    draftSource: input.draftOverride?.draftSource ?? "deterministic_fallback",
    draftedBy: input.draftedBy?.trim() || agency.trainingCoordinator,
    draftedAt: new Date().toISOString(),
    initialDraft: structuredClone(initialDraft),
    initialDraftDigest,
    citedProcedures: [...(input.draftOverride?.citedProcedures ?? [])],
  };

  state.nudges.unshift(nudge);

  const receipt = appendReceipt(
    input.partitionKey,
    agency.id,
    {
      action: "nudge_drafted",
      actor: nudge.draftedBy,
      source: nudge.source,
      summary: `Drafted compliance nudge for ${officer.rank} ${officer.name} (PID #${officer.pid}) — parked in coordinator approval queue (never auto-sent).`,
      targetId: nudge.id,
    },
    {
      initial_draft_digest: initialDraftDigest,
    }
  );

  return { ok: true, nudge, receipt };
}

export async function draftOfficerNudgeWithQwen(input: {
  partitionKey: string;
  mode: NuvolaRuntimeMode;
  requestHeaders?: Headers;
  officerId: string;
  agencyId?: string;
  agencyName?: string;
  customNote?: string;
  draftedBy?: string;
  source?: "ui" | "mcp";
}): Promise<
  | { ok: true; nudge: OfficerNudge; receipt: AuditReceipt }
  | { ok: false; error: string; status: number }
> {
  const agency = ensureAgencyProfile(input.partitionKey, input.agencyId, input.agencyName);
  const rawOfficer = agency.officers.find(
    (o) =>
      o.id === input.officerId ||
      o.pid === input.officerId ||
      o.seedId === input.officerId
  );
  if (!rawOfficer) {
    return {
      ok: false,
      error: `Officer '${input.officerId}' not found in agency '${agency.name}'.`,
      status: 404,
    };
  }

  const officer = computeOfficer(rawOfficer);
  const deterministic = buildDeterministicNudgeText(agency, officer, input.customNote);

  const drafted = await generateWithAmosQwen<{ subject: string; body: string }>({
    appSlug: "nuvola-audit-pack",
    taskFamily: "tcole_compliance_nudge",
    mode: input.mode,
    requestHeaders: input.requestHeaders,
    systemPrompt:
      'You are a Texas law enforcement TCOLE compliance assistant drafting respectful, exact training reminder emails for a Training Coordinator. Return JSON {"subject":"...","body":"..."} citing exact missing TCOLE course numbers and hours.',
    userPrompt: `Agency: ${agency.name} (${agency.tcoleAgencyNumber})\nOfficer: ${officer.rank} ${officer.name} (PID #${officer.pid})\nCompleted: ${officer.cycleHoursCompleted}/${officer.cycleHoursRequired} hrs (${officer.missingHours} missing)\nMissing courses: ${officer.missingMandatedCourses.map((c) => `${c.code} ${c.title}`).join(", ") || "None"}\nCoordinator note: ${input.customNote ?? "None"}`,
    parseOutput: (rawText) => {
      try {
        const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        const parsed = JSON.parse(cleaned) as { subject?: unknown; body?: unknown };
        if (
          typeof parsed.subject === "string" &&
          parsed.subject.trim() &&
          typeof parsed.body === "string" &&
          parsed.body.trim()
        ) {
          return { subject: parsed.subject.trim(), body: parsed.body.trim() };
        }
      } catch {
        // If plain text returned, pair with deterministic subject
        if (rawText.length >= 20) {
          return { subject: deterministic.subject, body: rawText };
        }
      }
      return null;
    },
    fallback: () => deterministic,
  });

  return draftOfficerNudge({
    ...input,
    draftOverride: {
      subject: drafted.output.subject,
      body: drafted.output.body,
      draftSource: drafted.source,
      citedProcedures: drafted.citedProcedures,
    },
  });
}

export function approveAndSendNudge(input: {
  partitionKey: string;
  nudgeId: string;
  approvedBy?: string;
  rationale?: string;
  editedPayload?: Record<string, unknown> | null;
}):
  | { ok: true; nudge: OfficerNudge; receipt: AuditReceipt }
  | { ok: false; error: string; status: number } {
  const state = getPartitionState(input.partitionKey);
  const nudge = state.nudges.find((n) => n.id === input.nudgeId);
  if (!nudge) {
    return { ok: false, error: `Nudge '${input.nudgeId}' not found.`, status: 404 };
  }
  if (nudge.status !== "pending_approval") {
    return {
      ok: false,
      error: `Nudge '${nudge.id}' is already '${nudge.status}' and cannot be approved again.`,
      status: 409,
    };
  }

  const agency = ensureAgencyProfile(input.partitionKey, nudge.agencyId);
  const approver = input.approvedBy?.trim() || agency.trainingCoordinator;
  const approvedAt = new Date().toISOString();
  const deliveryReference = `NUV-MAIL-${state.seq++}`;

  const pref = resolvePreferencePair({
    initialDraft: nudge.initialDraft,
    initialDraftDigest: nudge.initialDraftDigest,
    editedPayload: input.editedPayload,
  });

  if (pref.wasEdited) {
    if (typeof pref.finalOutput.subject === "string" && pref.finalOutput.subject.trim()) {
      nudge.subject = pref.finalOutput.subject.trim();
    }
    if (typeof pref.finalOutput.body === "string" && pref.finalOutput.body.trim()) {
      nudge.body = pref.finalOutput.body.trim();
    }
  }

  nudge.status = "approved_sent";
  nudge.finalApproved = pref.finalOutput;
  nudge.finalOutput = pref.finalOutput;
  nudge.finalOutputDigest = pref.finalOutputDigest;
  nudge.wasEdited = pref.wasEdited;
  nudge.rationale = input.rationale?.trim() || undefined;
  nudge.approvedBy = approver;
  nudge.approvedAt = approvedAt;
  nudge.deliveryReference = deliveryReference;

  const receipt = appendReceipt(
    input.partitionKey,
    nudge.agencyId,
    {
      action: "nudge_approved_sent",
      actor: approver,
      source: "ui",
      summary: `Approved${pref.wasEdited ? " (edited)" : ""} & dispatched compliance nudge to ${nudge.officerRank} ${nudge.officerName} (${nudge.officerEmail}) — ref ${deliveryReference}.`,
      targetId: nudge.id,
      wasEdited: pref.wasEdited,
    },
    {
      decision: "approved",
      initial_draft_digest: pref.initialDraftDigest,
      final_output_digest: pref.finalOutputDigest,
      was_edited: pref.wasEdited,
      rationale: nudge.rationale ?? "",
    }
  );
  nudge.receiptSha256 = receipt.sha256;

  return { ok: true, nudge, receipt };
}

export function rejectNudge(input: {
  partitionKey: string;
  nudgeId: string;
  rejectedBy?: string;
  reason?: string;
  editedPayload?: Record<string, unknown> | null;
}):
  | { ok: true; nudge: OfficerNudge; receipt: AuditReceipt }
  | { ok: false; error: string; status: number } {
  const state = getPartitionState(input.partitionKey);
  const nudge = state.nudges.find((n) => n.id === input.nudgeId);
  if (!nudge) {
    return { ok: false, error: `Nudge '${input.nudgeId}' not found.`, status: 404 };
  }
  if (nudge.status !== "pending_approval") {
    return {
      ok: false,
      error: `Nudge '${nudge.id}' is already '${nudge.status}'.`,
      status: 409,
    };
  }

  const agency = ensureAgencyProfile(input.partitionKey, nudge.agencyId);
  const actor = input.rejectedBy?.trim() || agency.trainingCoordinator;
  const reason = input.reason?.trim() || "Dismissed by Training Coordinator";

  const pref = resolvePreferencePair({
    initialDraft: nudge.initialDraft,
    initialDraftDigest: nudge.initialDraftDigest,
    editedPayload: input.editedPayload,
  });

  nudge.status = "rejected";
  nudge.finalApproved = pref.finalOutput;
  nudge.finalOutput = pref.finalOutput;
  nudge.finalOutputDigest = pref.finalOutputDigest;
  nudge.wasEdited = pref.wasEdited;
  nudge.rationale = reason;
  nudge.rejectedBy = actor;
  nudge.rejectedAt = new Date().toISOString();
  nudge.rejectionReason = reason;

  const receipt = appendReceipt(
    input.partitionKey,
    nudge.agencyId,
    {
      action: "nudge_rejected",
      actor,
      source: "ui",
      summary: `Dismissed drafted nudge for ${nudge.officerRank} ${nudge.officerName} (PID #${nudge.officerPid}): ${nudge.rejectionReason}.`,
      targetId: nudge.id,
      wasEdited: pref.wasEdited,
    },
    {
      decision: "rejected",
      initial_draft_digest: pref.initialDraftDigest,
      final_output_digest: pref.finalOutputDigest,
      was_edited: pref.wasEdited,
      rationale: reason,
    }
  );
  nudge.receiptSha256 = receipt.sha256;

  return { ok: true, nudge, receipt };
}

export function recordOfficerCourseCompletion(input: {
  partitionKey: string;
  agencyId?: string;
  officerId: string;
  courseKey: MandatedCourseKey;
  verifiedBy?: string;
}):
  | { ok: true; officer: ComputedOfficer; receipt: AuditReceipt }
  | { ok: false; error: string; status: number } {
  const state = getPartitionState(input.partitionKey);
  const agency = ensureAgencyProfile(input.partitionKey, input.agencyId);
  const rawOfficer = agency.officers.find(
    (o) =>
      o.id === input.officerId ||
      o.pid === input.officerId ||
      o.seedId === input.officerId
  );
  if (!rawOfficer) {
    return { ok: false, error: `Officer '${input.officerId}' not found.`, status: 404 };
  }

  const course = rawOfficer.mandatedCourses[input.courseKey];
  if (!course) {
    return {
      ok: false,
      error: `Unknown mandated course key '${input.courseKey}'.`,
      status: 400,
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const certCode = course.code.replace(/[^0-9]/g, "");
  course.status = "completed";
  course.completedAt = today;
  course.certificateId = `NUV-${certCode}-${rawOfficer.pid}-${state.seq++}`;

  const updated = computeOfficer(rawOfficer);
  const actor = input.verifiedBy?.trim() || agency.trainingCoordinator;

  const receipt = appendReceipt(input.partitionKey, agency.id, {
    action: "course_verified",
    actor,
    source: "ui",
    summary: `Verified ${course.code} ${course.title} (${course.hours} hrs) for ${updated.rank} ${updated.name} (PID #${updated.pid}) — Cert ${course.certificateId}.`,
    targetId: updated.id,
  });

  return { ok: true, officer: updated, receipt };
}

export function generateInspectionBinder(input: {
  partitionKey: string;
  agencyId?: string;
  agencyName?: string;
  requestedBy?: string;
  source?: "ui" | "mcp";
}): { binder: InspectionBinder; receipt: AuditReceipt } {
  const state = getPartitionState(input.partitionKey);
  const summary = getAgencyComplianceSummary(
    input.partitionKey,
    input.agencyId,
    input.agencyName
  );
  const generatedAt = new Date().toISOString();
  const dateStamp = generatedAt.slice(0, 10).replace(/-/g, "");
  const slugUpper = summary.agency.id
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 8);
  const binderId = `BND-${dateStamp}-${slugUpper}-${state.seq++}`;
  const requestedBy = input.requestedBy?.trim() || summary.agency.trainingCoordinator;

  const rosterChecklist = summary.officers.map((o) => {
    const totalMandated = MANDATED_COURSE_CATALOG.length;
    const completedMandated = totalMandated - o.missingMandatedCourses.length;
    return {
      pid: o.pid,
      badgeNumber: o.badgeNumber,
      name: o.name,
      rank: o.rank,
      division: o.division,
      licenseType: o.licenseType,
      cycleHoursCompleted: o.cycleHoursCompleted,
      cycleHoursRequired: o.cycleHoursRequired,
      missingHours: o.missingHours,
      licenseExpiresAt: o.licenseExpiresAt,
      status: o.status,
      mandatedCompletedCount: completedMandated,
      mandatedTotalCount: totalMandated,
      missingCourses: o.missingMandatedCourses.map((c) => `${c.code} ${c.title}`),
    };
  });

  const completionReceipts: InspectionBinder["completionReceipts"] = [];
  for (const officer of summary.officers) {
    for (const course of Object.values(officer.mandatedCourses)) {
      if (course.status === "completed") {
        completionReceipts.push({
          officerPid: officer.pid,
          officerName: `${officer.rank} ${officer.name}`,
          courseCode: course.code,
          courseTitle: course.title,
          hours: course.hours,
          completedAt: course.completedAt ?? "Verified",
          certificateId: course.certificateId ?? `NUV-${officer.pid}`,
        });
      }
    }
  }

  const remediationPlan: InspectionBinder["remediationPlan"] = summary.officers
    .filter((o) => o.status !== "compliant")
    .sort((a, b) => b.missingHours - a.missingHours)
    .map((o) => ({
      priority: o.status === "non_compliant" ? "P1-URGENT" : "P2-AT_RISK",
      officerPid: o.pid,
      officerName: o.name,
      rank: o.rank,
      division: o.division,
      missingHours: o.missingHours,
      missingCourses: o.missingMandatedCourses.map((c) => `${c.code} ${c.title}`),
      recommendedAction:
        o.status === "non_compliant"
          ? "Immediate coordinator assignment via Nuvola Academy; weekly progress check-in required."
          : "Queue officer compliance nudge and schedule remaining mandated module within 30 days.",
      targetCompletionDate: o.status === "non_compliant" ? "Within 14 days" : "Within 30 days",
    }));

  const governanceAuditTrail = listAgencyReceipts(input.partitionKey).slice(0, 15);

  const mdLines: string[] = [
    `# TCOLE / State POST Inspection Readiness Binder`,
    ``,
    `**Binder ID:** \`${binderId}\`  `,
    `**Agency:** ${summary.agency.name} (\`${summary.agency.tcoleAgencyNumber}\`)  `,
    `**Location:** ${summary.agency.cityState}  `,
    `**Training Cycle:** ${summary.agency.cycleLabel} (${summary.agency.cycleStart} to ${summary.agency.cycleEnd})  `,
    `**Prepared By:** ${requestedBy}  `,
    `**Generated At:** ${generatedAt}`,
    ``,
    `---`,
    ``,
    `## 1. Executive Compliance Summary`,
    ``,
    `| Metric | Value |`,
    `| --- | --- |`,
    `| Roster Compliance Readiness | **${summary.metrics.compliancePct}%** (${summary.metrics.compliantCount} / ${summary.metrics.totalOfficers} officers) |`,
    `| Officers Compliant | ${summary.metrics.compliantCount} |`,
    `| Officers At Risk | ${summary.metrics.atRiskCount} |`,
    `| Officers Non-Compliant | ${summary.metrics.nonCompliantCount} |`,
    `| Total Missing Cycle Hours | ${summary.metrics.totalMissingHours} hrs |`,
    `| Pending Coordinator Nudges | ${summary.metrics.pendingNudgesCount} |`,
    ``,
    `## 2. Mandated Course Deficit Breakdown`,
    ``,
    `| Course Code | Mandated Title | Hours | Missing | In Progress |`,
    `| --- | --- | --- | --- | --- |`,
    ...summary.missingMandatedCourseBreakdown.map(
      (c) =>
        `| ${c.code} | ${c.title} | ${c.hours} | ${c.officersMissing} | ${c.officersInProgress} |`
    ),
    ``,
    `## 3. Officer PID & Roster Verification Checklist`,
    ``,
    `| PID | Badge | Officer | Division | Hours | Mandated | Status | Missing Mandated Courses |`,
    `| --- | --- | --- | --- | --- | --- | --- | --- |`,
    ...rosterChecklist.map(
      (row) =>
        `| ${row.pid} | ${row.badgeNumber} | ${row.rank} ${row.name} | ${row.division} | ${row.cycleHoursCompleted}/${row.cycleHoursRequired} | ${row.mandatedCompletedCount}/${row.mandatedTotalCount} | ${row.status.toUpperCase()} | ${row.missingCourses.length > 0 ? row.missingCourses.join("; ") : "None"} |`
    ),
    ``,
    `## 4. Open Remediation Plan`,
    ``,
    ...(remediationPlan.length === 0
      ? ["All sworn officers on the roster are 100% compliant for the current TCOLE training unit."]
      : remediationPlan.map(
          (item) =>
            `- **[${item.priority}] ${item.rank} ${item.officerName} (PID #${item.officerPid}, ${item.division})** — Missing ${item.missingHours} hrs (${item.missingCourses.join(", ") || "Elective hours"}). *Action:* ${item.recommendedAction} *(Target: ${item.targetCompletionDate})*`
        )),
    ``,
    `## 5. Verified Mandated Course Completion Receipts (${completionReceipts.length} Records)`,
    ``,
    `| PID | Officer | Course | Hours | Completed | Certificate ID |`,
    `| --- | --- | --- | --- | --- | --- |`,
    ...completionReceipts.map(
      (r) =>
        `| ${r.officerPid} | ${r.officerName} | ${r.courseCode} ${r.courseTitle} | ${r.hours} | ${r.completedAt} | \`${r.certificateId}\` |`
    ),
    ``,
    `## 6. Agency Leadership Attestation`,
    ``,
    `- **Agency Head:** ${summary.agency.chiefOrSheriff} — Signature: ___________________________ Date: ____________`,
    `- **Training Coordinator:** ${summary.agency.trainingCoordinator} — Signature: ___________________________ Date: ____________`,
    ``,
    `_Generated by Chief & Training Coordinator Audit Pack (nuvola-audit-pack) for Nuvola Academy._`,
  ];

  const markdown = mdLines.join("\n");
  const integritySha256 = sha256Canonical({
    binderId,
    partition: input.partitionKey,
    agencyId: summary.agency.id,
    generatedAt,
    rosterChecklist,
    completionReceipts,
  });

  const binder: InspectionBinder = {
    binderId,
    generatedAt,
    requestedBy,
    integritySha256,
    agency: summary.agency,
    metrics: summary.metrics,
    missingMandatedCourseBreakdown: summary.missingMandatedCourseBreakdown,
    rosterChecklist,
    completionReceipts,
    remediationPlan,
    governanceAuditTrail,
    markdown,
  };

  const receipt = appendReceipt(input.partitionKey, summary.agency.id, {
    action: "binder_generated",
    actor: requestedBy,
    source: input.source ?? "ui",
    summary: `Generated TCOLE/POST Inspection Binder ${binderId} (${summary.metrics.compliancePct}% compliant, ${rosterChecklist.length} officers, SHA-256 ${integritySha256.slice(0, 12)}...).`,
    targetId: binderId,
  });

  return { binder, receipt };
}
