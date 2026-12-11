import { randomUUID } from "node:crypto";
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

export type BriefingTopic =
  | "legislative_update"
  | "use_of_force"
  | "search_seizure"
  | "crisis_intervention"
  | "de_escalation"
  | "officer_wellness";

export type BriefingStatus = "approved" | "pending_approval" | "archived";

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  rationale: string;
}

export interface BriefingDraftPayload {
  title: string;
  summary: string;
  talkingPoints: string[];
  statutoryCitations: string[];
  supervisorPrompt: string;
  fieldTakeaway: string;
  targetShifts: string[];
}

export interface RollCallBriefing {
  id: string;
  code: string;
  title: string;
  topic: BriefingTopic;
  tcoleCourseCode: string;
  durationMinutes: number;
  effectiveDate: string;
  status: BriefingStatus;
  targetShifts: string[];
  summary: string;
  talkingPoints: string[];
  statutoryCitations: string[];
  supervisorPrompt: string;
  fieldTakeaway: string;
  quiz: [QuizQuestion, QuizQuestion, QuizQuestion];
  createdAt: string;
  createdBy: string;
  approvedAt?: string;
  approvedBy?: string;
  approvalReceiptId?: string;
  approvalReceiptHash?: string;
  approvalRationale?: string;
  initialDraft: BriefingDraftPayload;
  initialDraftDigest: string;
  finalOutput?: BriefingDraftPayload;
  finalOutputDigest?: string;
  wasEdited?: boolean;
  citedProcedures?: string[];
  draftingModel?: string;
  source: "seeded" | "ai_generated" | "mcp_generated";
  agencyId: string;
}

export interface AttendanceRecord {
  id: string;
  receiptId: string;
  briefingId: string;
  briefingCode: string;
  briefingTitle: string;
  badgeNumber: string;
  officerName: string;
  shiftName: string;
  squad: string;
  answers: number[];
  quizScore: number;
  quizTotal: number;
  passed: boolean;
  signedAt: string;
  recordedBy: string;
  agencyId: string;
}

export interface AuditReceipt {
  id: string;
  receiptHash: string;
  action:
    | "briefing.generated"
    | "briefing.approved"
    | "briefing.rejected"
    | "attendance.recorded"
    | "mcp.tool_called";
  actor: string;
  actorRole: string;
  targetId: string;
  targetLabel: string;
  summary: string;
  timestamp: string;
  governanceStatus: "auto_logged" | "human_approved" | "pending_human_review";
  initialDraftDigest?: string;
  finalOutputDigest?: string;
  wasEdited?: boolean;
  metadata?: Record<string, string | number | boolean>;
}

export const TOPIC_LABELS: Record<BriefingTopic, string> = {
  legislative_update: "Legislative Update",
  use_of_force: "Use of Force",
  search_seizure: "Search & Seizure",
  crisis_intervention: "Crisis Intervention",
  de_escalation: "De-Escalation",
  officer_wellness: "Officer Wellness",
};

export const VALID_TOPICS: readonly BriefingTopic[] = [
  "legislative_update",
  "use_of_force",
  "search_seizure",
  "crisis_intervention",
  "de_escalation",
  "officer_wellness",
] as const;

export const SHIFT_OPTIONS = [
  "Alpha Shift (0600-1400)",
  "Bravo Shift (1400-2200)",
  "Charlie Shift (2200-0600)",
  "Traffic & Specialized Unit",
] as const;

interface RollCallStoreState {
  briefings: RollCallBriefing[];
  attendance: AttendanceRecord[];
  receipts: AuditReceipt[];
  sequence: number;
}

function makeReceiptId(prefix: string): string {
  return `rcpt_${prefix}_${randomUUID().slice(0, 8)}`;
}

export function extractBriefingDraftPayload(
  b: Pick<
    RollCallBriefing,
    | "title"
    | "summary"
    | "talkingPoints"
    | "statutoryCitations"
    | "supervisorPrompt"
    | "fieldTakeaway"
    | "targetShifts"
  >
): BriefingDraftPayload {
  return {
    title: b.title,
    summary: b.summary,
    talkingPoints: [...b.talkingPoints],
    statutoryCitations: [...b.statutoryCitations],
    supervisorPrompt: b.supervisorPrompt,
    fieldTakeaway: b.fieldTakeaway,
    targetShifts: [...b.targetShifts],
  };
}

type RawSeedBriefing = Omit<RollCallBriefing, "initialDraft" | "initialDraftDigest">;
type RawSeedReceipt = Omit<AuditReceipt, "receiptHash">;

function hydrateBriefingDraftFields(raw: RawSeedBriefing, agencyOverride?: string): RollCallBriefing {
  const payload = extractBriefingDraftPayload(raw);
  const digest = sha256Canonical(payload);
  return {
    ...deepClone(raw),
    agencyId: agencyOverride ?? raw.agencyId,
    initialDraft: deepClone(payload),
    initialDraftDigest: digest,
    ...(raw.status === "approved"
      ? {
          finalOutput: deepClone(payload),
          finalOutputDigest: digest,
          wasEdited: false,
        }
      : {}),
  };
}

function hydrateSeedReceipt(raw: RawSeedReceipt): AuditReceipt {
  return {
    ...deepClone(raw),
    receiptHash: sha256Canonical(raw),
  };
}

function createInitialState(): RollCallStoreState {
  const rawBriefings: RawSeedBriefing[] = [
    {
      id: "rc-leg-2026-01",
      code: "RC-2026-041",
      title: "Texas Legislative Update: Traffic Stops & Racial Profiling Data",
      topic: "legislative_update",
      tcoleCourseCode: "TCOLE #3188",
      durationMinutes: 5,
      effectiveDate: "2026-09-01",
      status: "approved",
      targetShifts: ["Alpha Shift (0600-1400)", "Bravo Shift (1400-2200)", "Charlie Shift (2200-0600)"],
      summary:
        "Refresher on Texas CCP Art. 2.132 traffic-stop reporting fields, pretextual stop articulation, and mandatory electronic citation disclosures during roadside detentions.",
      talkingPoints: [
        "Every motor-vehicle stop resulting in a citation, warning, or arrest requires complete Sandra Bland Act demographic, search-basis, and contraband fields before clearing the call.",
        "Articulate the specific statutory traffic violation on body-worn camera prior to requesting consent to search or expanding investigative scope under Rodriguez v. United States.",
        "When issuing a citation for a Class C misdemeanor traffic offense, verify whether the offense qualifies for mandatory citation-and-release under Tex. Transp. Code § 543.004.",
        "Confirm whether physical force resulting in bodily injury occurred during the stop — the CCP Art. 2.132 binary flag is audited quarterly by TCOLE.",
      ],
      statutoryCitations: [
        "Tex. Code Crim. Proc. Art. 2.132 (Sandra Bland Act Data Mandate)",
        "Tex. Transp. Code § 543.004 (Notice to Appear — Speeding, Open Container, Wireless Device)",
        "Rodriguez v. United States, 575 U.S. 348 (2015)",
      ],
      supervisorPrompt:
        "Scenario (60 sec): You stop a sedan for an expired registration sticker. Driver hands over a valid license cleanly, no odor or contraband visible, and you want to run a K-9 around the vehicle. What independent reasonable suspicion must exist before extending the stop past writing the warning?",
      fieldTakeaway:
        "Never extend a completed traffic stop for a K-9 sniff or fishing inquiry without articulable, independent reasonable suspicion recorded on BWC.",
      quiz: [
        {
          id: "q-leg-1",
          prompt: "Under Rodriguez v. United States, when may an officer extend a traffic stop beyond the time needed to address the traffic infraction?",
          options: [
            "Whenever a K-9 unit is within 5 minutes of the stop location",
            "Only when independent reasonable suspicion of separate criminal activity exists",
            "Any time the driver declines consent to search the vehicle",
            "Automatically on all nighttime interstate traffic stops",
          ],
          correctIndex: 1,
          rationale: "Rodriguez holds that a traffic stop may not be prolonged beyond the time reasonably required to complete the traffic mission absent independent reasonable suspicion.",
        },
        {
          id: "q-leg-2",
          prompt: "Which statutory mandate requires logging whether a search occurred, consent vs. probable cause basis, and contraband result on motor-vehicle stops?",
          options: [
            "Tex. Code Crim. Proc. Art. 2.132",
            "Tex. Penal Code § 9.51",
            "Tex. Health & Safety Code § 573.001",
            "Tex. Gov't Code § 411.0209",
          ],
          correctIndex: 0,
          rationale: "CCP Art. 2.132 (Sandra Bland Act) mandates complete racial profiling and search-outcome reporting on every motor-vehicle stop.",
        },
        {
          id: "q-leg-3",
          prompt: "For a standard speeding violation with a valid Texas DL and driver willingness to sign the promise to appear, Tex. Transp. Code § 543.004 generally requires:",
          options: [
            "Custodial arrest and vehicle impoundment",
            "Issuing a written notice to appear rather than custodial arrest",
            "Mandatory supervisor response to the roadside",
            "Two-officer verification prior to releasing the motorist",
          ],
          correctIndex: 1,
          rationale: "Tex. Transp. Code § 543.004 requires issuing a citation (notice to appear) for speeding, open container, and wireless device violations when the motorist signs the promise to appear.",
        },
      ],
      createdAt: "2026-12-01T12:00:00.000Z",
      createdBy: "Sgt. Elena Morales (Training Coordinator)",
      approvedAt: "2026-12-01T12:15:00.000Z",
      approvedBy: "Sgt. Elena Morales",
      approvalReceiptId: "rcpt_aprv_seed0041",
      source: "seeded",
      agencyId: "agency-classen-pd",
    },
    {
      id: "rc-cit-2026-02",
      code: "RC-2026-042",
      title: "Crisis Intervention De-Escalation: Emergency Detention & Verbal Containment",
      topic: "crisis_intervention",
      tcoleCourseCode: "TCOLE #1850",
      durationMinutes: 5,
      effectiveDate: "2026-10-15",
      status: "approved",
      targetShifts: ["Alpha Shift (0600-1400)", "Bravo Shift (1400-2200)", "Charlie Shift (2200-0600)"],
      summary:
        "5-minute tactical communication briefing on time-distance-cover positioning, one-voice command structure, and Texas Health & Safety Code Ch. 573 warrantless emergency detention criteria.",
      talkingPoints: [
        "Establish a single primary communicator ('one voice') to eliminate overlapping commands that elevate sensory overload during behavioral health crises.",
        "Trade speed for safety when no active lethal threat exists: create physical distance, use cover/barriers, and slow down vocal cadence.",
        "Warrantless Emergency Detention (APOWW) requires ALL three elements: belief of mental illness, substantial risk of serious harm to self or others, AND risk is imminent unless immediately restrained.",
        "Document specific observed behaviors and verbatim statements on the Notification of Emergency Detention form — avoid conclusory labels like 'acting crazy' or 'psychotic'.",
      ],
      statutoryCitations: [
        "Tex. Health & Safety Code § 573.001 (Apprehension by Peace Officer Without Warrant)",
        "TCOLE Rule 217.1 & Crisis Intervention Training #1850 Standards",
        "Agency General Order 412.04 (Behavioral Health Response)",
      ],
      supervisorPrompt:
        "Scenario (60 sec): Dispatch sends two units to an apartment courtyard for a male shouting at passing cars with no weapon visible. Before stepping inside 15 feet, how do the two officers divide contact/cover roles and evaluate Ch. 573 imminence?",
      fieldTakeaway:
        "One voice, slow cadence, distance plus cover — and document verbatim behavioral observations on every Ch. 573 detention.",
      quiz: [
        {
          id: "q-cit-1",
          prompt: "Why does CIT protocol designate a single 'one-voice' primary communicator on behavioral health calls?",
          options: [
            "To reduce body-worn camera audio file size",
            "To prevent conflicting commands that heighten confusion and agitation",
            "Because state law prohibits backup officers from speaking",
            "To allow the primary officer to conduct a warrantless search",
          ],
          correctIndex: 1,
          rationale: "Multiple officers issuing overlapping commands spikes cognitive overload and undermines rapport and compliance.",
        },
        {
          id: "q-cit-2",
          prompt: "Which element is REQUIRED for a warrantless Emergency Detention under Tex. Health & Safety Code § 573.001?",
          options: [
            "A signed family petition notarized before arrival",
            "Prior psychiatric diagnosis confirmed by a hospital",
            "Substantial risk of imminent serious harm to self or others without immediate restraint",
            "Commission of a Class B misdemeanor or higher",
          ],
          correctIndex: 2,
          rationale: "Section 573.001 requires reason to believe the person has a mental illness and poses a substantial risk of imminent serious harm to self or others.",
        },
        {
          id: "q-cit-3",
          prompt: "What belongs in the narrative of an Emergency Detention notification form?",
          options: [
            "Officer's clinical diagnosis of the subject's disorder",
            "Specific observed actions, threats, and verbatim quotes establishing imminent risk",
            "Only the CAD call number and transport mileage",
            "Unverified neighborhood rumors about past episodes",
          ],
          correctIndex: 1,
          rationale: "Clinicians and courts rely on concrete behavioral facts and verbatim statements rather than non-clinical diagnostic labels.",
        },
      ],
      createdAt: "2026-12-02T11:30:00.000Z",
      createdBy: "Sgt. Elena Morales (Training Coordinator)",
      approvedAt: "2026-12-02T11:45:00.000Z",
      approvedBy: "Sgt. Elena Morales",
      approvalReceiptId: "rcpt_aprv_seed0042",
      source: "seeded",
      agencyId: "agency-classen-pd",
    },
    {
      id: "rc-bwc-2026-03",
      code: "RC-2026-043",
      title: "Body-Worn Camera Policy: Activation, Mute Protocol & Verbal De-Escalation",
      topic: "de_escalation",
      tcoleCourseCode: "TCOLE #3920",
      durationMinutes: 5,
      effectiveDate: "2026-11-01",
      status: "approved",
      targetShifts: ["Alpha Shift (0600-1400)", "Bravo Shift (1400-2200)", "Charlie Shift (2200-0600)"],
      summary:
        "Mandatory activation windows, permissible mute justifications under Tex. Occ. Code Ch. 1701 Subchapter N, and aligning BWC recording discipline with calm verbal de-escalation.",
      talkingPoints: [
        "Activate BWC prior to exiting the patrol vehicle on all dispatched calls, self-initiated stops, consensual encounters that escalate, and emergency driving responses.",
        "Never mute BWC during active citizen contact; if muting for privileged supervisor/tactical consultation, state the policy reason aloud on camera before and after muting.",
        "Use BWC presence constructively: calm, clear, non-profane commands protect both officer safety and evidentiary credibility in court and administrative review.",
        "Tag every recording with the CAD incident number and retention category (Felony, Use of Force, Citation, CIT) prior to end of shift.",
      ],
      statutoryCitations: [
        "Tex. Occ. Code § 1701.655 (Body-Worn Camera Policy Requirements)",
        "Tex. Occ. Code § 1701.660–.661 (Recording Access & Release)",
        "Agency General Order 508.02 (BWC Activation & Categorization)",
      ],
      supervisorPrompt:
        "Scenario (60 sec): Your BWC battery drops to 10% mid-shift while responding to a domestic disturbance. What immediate steps do you take with dispatch, backup, and your supervisor before making door contact?",
      fieldTakeaway:
        "Early activation, verbalized mute rationale, calm professional tone, and end-of-shift CAD tagging are non-negotiable.",
      quiz: [
        {
          id: "q-bwc-1",
          prompt: "When should an officer activate their body-worn camera on a dispatched disturbance call?",
          options: [
            "Only if a physical altercation starts inside the residence",
            "Prior to exiting the patrol vehicle or upon initiating investigative contact",
            "After obtaining verbal permission from every witness",
            "Only when requested by a field supervisor",
          ],
          correctIndex: 1,
          rationale: "Policy and TCOLE best practices require pre-contact activation prior to exiting the patrol unit so initial observations and verbal de-escalation are captured.",
        },
        {
          id: "q-bwc-2",
          prompt: "If an officer must briefly mute BWC audio for a tactical consultation away from citizens, what must they do first?",
          options: [
            "Power off the camera completely",
            "State the policy-permitted reason aloud on camera before muting and unmute before re-engaging",
            "Delete the preceding 30-second buffer",
            "Nothing — muting requires no verbal or written documentation",
          ],
          correctIndex: 1,
          rationale: "Verbalizing the mute reason prevents any appearance of concealment and satisfies administrative audit standards.",
        },
        {
          id: "q-bwc-3",
          prompt: "When must BWC recordings be categorized with CAD numbers and retention tags?",
          options: [
            "At the end of the monthly training cycle",
            "Only if a defense attorney subpoenas the footage",
            "Prior to completing the shift (end-of-shift upload/tagging)",
            "Within 30 business days of the incident",
          ],
          correctIndex: 2,
          rationale: "End-of-shift categorization ensures evidentiary retention schedules (especially Use of Force and Felony clips) apply immediately.",
        },
      ],
      createdAt: "2026-12-03T10:00:00.000Z",
      createdBy: "Sgt. Elena Morales (Training Coordinator)",
      approvedAt: "2026-12-03T10:12:00.000Z",
      approvedBy: "Sgt. Elena Morales",
      approvalReceiptId: "rcpt_aprv_seed0043",
      source: "seeded",
      agencyId: "agency-classen-pd",
    },
    {
      id: "rc-srch-2026-04",
      code: "RC-2026-044",
      title: "Warrantless Vehicle Searches: Carroll Doctrine, Gant & Inventory Limits",
      topic: "search_seizure",
      tcoleCourseCode: "TCOLE #2106",
      durationMinutes: 5,
      effectiveDate: "2026-11-15",
      status: "approved",
      targetShifts: ["Bravo Shift (1400-2200)", "Charlie Shift (2200-0600)", "Traffic & Specialized Unit"],
      summary:
        "Distinguishing probable-cause automobile searches (Carroll) from search incident to arrest (Arizona v. Gant) and standardized impound inventories so key evidence survives suppression hearings.",
      talkingPoints: [
        "Under Arizona v. Gant, search incident to arrest of a vehicle's passenger compartment is lawful ONLY if the arrestee is unsecured within reaching distance OR it is reasonable to believe evidence of the crime of arrest is inside.",
        "Under the Carroll Automobile Exception, probable cause that contraband is inside a readily mobile vehicle permits searching any compartment or container capable of holding that contraband.",
        "An impound inventory is NOT an investigative fishing expedition — it requires lawful impoundment authority and strict adherence to written departmental inventory criteria (including closed-container rules).",
        "Always record voluntary consent requests clearly on BWC and confirm scope boundaries (passenger area vs. trunk vs. locked containers).",
      ],
      statutoryCitations: [
        "U.S. Const. Amend. IV; Tex. Const. Art. I, § 9",
        "Arizona v. Gant, 556 U.S. 332 (2009)",
        "Carroll v. United States, 267 U.S. 132 (1925); California v. Acevedo, 500 U.S. 565 (1991)",
      ],
      supervisorPrompt:
        "Scenario (60 sec): Driver is arrested on a confirmed Class C municipal traffic warrant, handcuffed, and secured in the back of your patrol car. No contraband is in plain view and no odor is present. Can you search the center console incident to arrest under Gant?",
      fieldTakeaway:
        "Know which exception you are standing on before opening the door: Gant, Carroll PC, documented consent, or standardized inventory — never blend them retroactively.",
      quiz: [
        {
          id: "q-srch-1",
          prompt: "A driver is arrested for driving with an invalid license, handcuffed, and placed in the patrol car. Under Arizona v. Gant, may officers search the passenger compartment incident to arrest?",
          options: [
            "Yes, every custodial arrest authorizes a full vehicle search",
            "No, because the arrestee is secured and no evidence of the license offense is reasonably expected inside",
            "Yes, if the vehicle is parked on a public roadway",
            "Yes, as long as two officers witness the search",
          ],
          correctIndex: 1,
          rationale: "Once the arrestee is secured in the patrol car and the offense of arrest (DWLI) yields no vehicle evidence, Gant prohibits a search incident to arrest.",
        },
        {
          id: "q-srch-2",
          prompt: "Under the Carroll Automobile Exception, what is the lawful scope of a warrantless vehicle search supported by probable cause?",
          options: [
            "Only items in plain view on the front seats",
            "Every area and container within the vehicle capable of concealing the object of probable cause",
            "Only unlocked compartments after calling a magistrate",
            "The glove box only; trunks always require a warrant",
          ],
          correctIndex: 1,
          rationale: "Under Carroll and Acevedo, probable cause to search a readily mobile vehicle extends to any compartment or container that could hold the sought contraband.",
        },
        {
          id: "q-srch-3",
          prompt: "What makes a vehicle impound inventory constitutionally valid?",
          options: [
            "Officer hunch that narcotics might be hidden in the spare tire",
            "Lawful impoundment plus adherence to written, standardized departmental inventory procedures",
            "Obtaining verbal consent from a tow-truck operator",
            "Conducting the search only at night",
          ],
          correctIndex: 1,
          rationale: "Inventory searches must follow standardized written agency policy to protect property and shield against false claims, not serve as a pretext for criminal investigation.",
        },
      ],
      createdAt: "2026-12-04T09:00:00.000Z",
      createdBy: "FTO Marcus Vance",
      approvedAt: "2026-12-04T09:20:00.000Z",
      approvedBy: "Sgt. Elena Morales",
      approvalReceiptId: "rcpt_aprv_seed0044",
      source: "seeded",
      agencyId: "agency-classen-pd",
    },
    {
      id: "rc-well-2026-05",
      code: "RC-2026-045",
      title: "Officer Wellness Check-In: Post-Critical Incident Peer Support & Shift Fatigue",
      topic: "officer_wellness",
      tcoleCourseCode: "TCOLE #4202",
      durationMinutes: 5,
      effectiveDate: "2026-12-01",
      status: "approved",
      targetShifts: ["Alpha Shift (0600-1400)", "Bravo Shift (1400-2200)", "Charlie Shift (2200-0600)"],
      summary:
        "Proactive sergeant check-in on cumulative operational stress, confidential Peer Support privilege under Texas law, and recognizing night-shift fatigue warning signs before decision errors occur.",
      talkingPoints: [
        "Cumulative trauma (pediatric calls, fatal crashes, domestic violence) degrades decision latency just as sharply as a single high-profile critical incident.",
        "Peer Support communications through the Texas Law Enforcement Peer Network (TLEPN) are strictly confidential and protected from administrative fishing under Tex. Gov't Code Ch. 614 / SB 64.",
        "Supervisors should rotate high-stress call assignments and mandate a 10-minute tactical decompression reset after major scenes before clearing back to service.",
        "Speak up early when a squad mate shows hypervigilance, sleep loss, or withdrawal — checking in privately is leadership, not weakness.",
      ],
      statutoryCitations: [
        "Tex. Gov't Code § 614.015 (Texas Law Enforcement Peer Network Confidentiality)",
        "TCOLE Officer Wellness & Resilience Training (#4202)",
        "Agency General Order 204.11 (Critical Incident Stress Management)",
      ],
      supervisorPrompt:
        "Scenario (60 sec): Two officers on Charlie Shift just cleared a fatal wrong-way collision at 0330 with 2.5 hours left on shift. What immediate operational adjustments and confidential resources should the shift sergeant offer?",
      fieldTakeaway:
        "Decompress after critical scenes, rotate load across the squad, and normalize confidential Peer Support before burnout turns into injury.",
      quiz: [
        {
          id: "q-well-1",
          prompt: "How are officer communications with the Texas Law Enforcement Peer Network (TLEPN) treated under Texas statute?",
          options: [
            "Placed automatically into the officer's Internal Affairs file",
            "Confidential and protected from routine administrative disclosure",
            "Shared with shift sergeants at weekly CompStat briefings",
            "Subject to immediate public information release",
          ],
          correctIndex: 1,
          rationale: "Texas SB 64 / Gov't Code protections establish strong confidentiality for law enforcement peer support interactions to encourage early help-seeking.",
        },
        {
          id: "q-well-2",
          prompt: "Which operational step is best practice immediately after officers clear a traumatic fatal crash mid-shift?",
          options: [
            "Assign them immediately to the highest-priority pending domestic call",
            "Provide a brief tactical decompression window, check in privately, and share Peer Support contacts",
            "Require an immediate 10-page psychological self-evaluation",
            "Ignore the incident unless an officer files a formal grievance",
          ],
          correctIndex: 1,
          rationale: "Short structured decompression and proactive supervisor check-ins significantly reduce acute stress carryover and decision fatigue.",
        },
        {
          id: "q-well-3",
          prompt: "Why does cumulative shift fatigue directly impact officer safety?",
          options: [
            "It only affects paperwork accuracy, not field tactics",
            "It impairs situational awareness, reaction time, and verbal de-escalation patience",
            "It increases vehicle fuel consumption only",
            "It has no measurable impact after an officer completes FTO",
          ],
          correctIndex: 1,
          rationale: "Sleep deprivation and chronic stress degrade threat assessment, impulse control, and driving/tactical reaction speed.",
        },
      ],
      createdAt: "2026-12-05T08:00:00.000Z",
      createdBy: "Sgt. Elena Morales (Training Coordinator)",
      approvedAt: "2026-12-05T08:10:00.000Z",
      approvedBy: "Sgt. Elena Morales",
      approvalReceiptId: "rcpt_aprv_seed0045",
      source: "seeded",
      agencyId: "agency-classen-pd",
    },
    {
      id: "rc-uof-2026-06",
      code: "RC-2026-046",
      title: "Use of Force: Duty to Intervene & Proportionality Under Graham v. Connor",
      topic: "use_of_force",
      tcoleCourseCode: "TCOLE #2107",
      durationMinutes: 5,
      effectiveDate: "2026-12-10",
      status: "pending_approval",
      targetShifts: ["Alpha Shift (0600-1400)", "Bravo Shift (1400-2200)", "Charlie Shift (2200-0600)"],
      summary:
        "AI-drafted 5-minute roll-call refresher covering objective reasonableness (Graham factors), mandatory peer duty to intervene regardless of rank, and immediate post-force medical rendering.",
      talkingPoints: [
        "Every force application is evaluated under Graham v. Connor: severity of the crime, immediate threat to officers/others, and active resistance or evasion by flight.",
        "Duty to Intervene applies regardless of rank or tenure: any officer who observes unreasonable or excessive force must physically or verbally intervene and immediately notify a supervisor.",
        "Transition rapidly from force to medical care once a subject is restrained — place prone subjects into a recovery position immediately to prevent positional asphyxia.",
        "Articulate exact subject actions (not boilerplate phrases like 'furtive movement' or 'resisted arrest') in Use of Force supplements.",
      ],
      statutoryCitations: [
        "Graham v. Connor, 490 U.S. 386 (1989)",
        "Tex. Penal Code § 9.51 (Arrest and Search — Peace Officer Force)",
        "Tex. Code Crim. Proc. Art. 2.1387 (Duty to Intervene & Render Aid)",
      ],
      supervisorPrompt:
        "Scenario (60 sec): After a foot pursuit ends in handcuffs, an exhausted officer keeps a knee across the handcuffed subject's upper back while the subject says they cannot breathe. What exact verbal and physical intervention must the arriving backup officer execute?",
      fieldTakeaway:
        "Intervene immediately without regard to rank, move restrained subjects off their chest onto their side, and summon EMS on every force injury or breathing complaint.",
      quiz: [
        {
          id: "q-uof-1",
          prompt: "Which three core factors anchor the objective reasonableness inquiry in Graham v. Connor?",
          options: [
            "Time of day, weather conditions, and officer seniority",
            "Severity of crime, immediate threat to safety, and active resistance or flight",
            "Subject criminal history, neighborhood crime rate, and crowd size",
            "BWC battery status, supervisor distance, and warrant type",
          ],
          correctIndex: 1,
          rationale: "Graham v. Connor establishes severity of the crime, immediate threat to officers or others, and active resistance/flight as the foundational reasonableness factors.",
        },
        {
          id: "q-uof-2",
          prompt: "Under Texas CCP Art. 2.1387, when does an officer's Duty to Intervene apply?",
          options: [
            "Only if the observing officer outranks the officer using force",
            "Whenever an officer observes another officer using force exceeding what is reasonable and necessary, regardless of rank",
            "Only during daytime patrol shifts",
            "Only after a sergeant arrives on scene",
          ],
          correctIndex: 1,
          rationale: "Duty to intervene is universal across rank and tenure whenever an officer witnesses unreasonable or excessive force.",
        },
        {
          id: "q-uof-3",
          prompt: "What is the immediate priority once a resisting subject is handcuffed and controlled in a prone position?",
          options: [
            "Keep weight on the subject's back until transport arrives",
            "Roll the subject into a recovery position or seated posture and monitor breathing/summon EMS if needed",
            "Conduct a full field interview before checking breathing",
            "Leave the subject face-down on hot pavement for 10 minutes",
          ],
          correctIndex: 1,
          rationale: "Promptly removing chest/back compression and placing the subject in a recovery position prevents positional asphyxia and satisfies duty-to-render-aid mandates.",
        },
      ],
      createdAt: "2026-12-09T14:20:00.000Z",
      createdBy: "Nuvola Roll-Call AI Draft Engine",
      source: "ai_generated",
      agencyId: "agency-classen-pd",
    },
  ];

  const attendance: AttendanceRecord[] = [
    {
      id: "att-seed-01",
      receiptId: "rcpt_att_seed1001",
      briefingId: "rc-leg-2026-01",
      briefingCode: "RC-2026-041",
      briefingTitle: "Texas Legislative Update: Traffic Stops & Racial Profiling Data",
      badgeNumber: "4412",
      officerName: "Ofc. Jordan Reyes",
      shiftName: "Alpha Shift (0600-1400)",
      squad: "Sector 2 Patrol",
      answers: [1, 0, 1],
      quizScore: 3,
      quizTotal: 3,
      passed: true,
      signedAt: "2026-12-09T06:14:00.000Z",
      recordedBy: "Sgt. Elena Morales",
      agencyId: "agency-classen-pd",
    },
    {
      id: "att-seed-02",
      receiptId: "rcpt_att_seed1002",
      briefingId: "rc-leg-2026-01",
      briefingCode: "RC-2026-041",
      briefingTitle: "Texas Legislative Update: Traffic Stops & Racial Profiling Data",
      badgeNumber: "4508",
      officerName: "Ofc. Hannah Brooks",
      shiftName: "Alpha Shift (0600-1400)",
      squad: "Sector 2 Patrol",
      answers: [1, 0, 1],
      quizScore: 3,
      quizTotal: 3,
      passed: true,
      signedAt: "2026-12-09T06:15:00.000Z",
      recordedBy: "Sgt. Elena Morales",
      agencyId: "agency-classen-pd",
    },
    {
      id: "att-seed-03",
      receiptId: "rcpt_att_seed1003",
      briefingId: "rc-leg-2026-01",
      briefingCode: "RC-2026-041",
      briefingTitle: "Texas Legislative Update: Traffic Stops & Racial Profiling Data",
      badgeNumber: "4219",
      officerName: "Cpl. Devon Carter",
      shiftName: "Bravo Shift (1400-2200)",
      squad: "Traffic & Specialized Unit",
      answers: [1, 0, 0],
      quizScore: 2,
      quizTotal: 3,
      passed: true,
      signedAt: "2026-12-09T14:11:00.000Z",
      recordedBy: "Sgt. Elena Morales",
      agencyId: "agency-classen-pd",
    },
    {
      id: "att-seed-04",
      receiptId: "rcpt_att_seed1004",
      briefingId: "rc-cit-2026-02",
      briefingCode: "RC-2026-042",
      briefingTitle: "Crisis Intervention De-Escalation: Emergency Detention & Verbal Containment",
      badgeNumber: "4412",
      officerName: "Ofc. Jordan Reyes",
      shiftName: "Alpha Shift (0600-1400)",
      squad: "Sector 2 Patrol",
      answers: [1, 2, 1],
      quizScore: 3,
      quizTotal: 3,
      passed: true,
      signedAt: "2026-12-08T06:18:00.000Z",
      recordedBy: "Sgt. Elena Morales",
      agencyId: "agency-classen-pd",
    },
    {
      id: "att-seed-05",
      receiptId: "rcpt_att_seed1005",
      briefingId: "rc-srch-2026-04",
      briefingCode: "RC-2026-044",
      briefingTitle: "Warrantless Vehicle Searches: Carroll Doctrine, Gant & Inventory Limits",
      badgeNumber: "4703",
      officerName: "Ofc. Malik Washington",
      shiftName: "Charlie Shift (2200-0600)",
      squad: "North District",
      answers: [1, 1, 1],
      quizScore: 3,
      quizTotal: 3,
      passed: true,
      signedAt: "2026-12-08T22:16:00.000Z",
      recordedBy: "FTO Marcus Vance",
      agencyId: "agency-classen-pd",
    },
  ];

  const rawReceipts: RawSeedReceipt[] = [
    {
      id: "rcpt_gen_seed0046",
      action: "briefing.generated",
      actor: "Nuvola Roll-Call AI Draft Engine",
      actorRole: "ai_operator",
      targetId: "rc-uof-2026-06",
      targetLabel: "RC-2026-046 · Use of Force: Duty to Intervene",
      summary: "Generated 5-minute roll-call briefing and parked in Supervisor Approval Queue pending Sergeant sign-off.",
      timestamp: "2026-12-09T14:20:00.000Z",
      governanceStatus: "pending_human_review",
      metadata: { topic: "use_of_force", tcole: "TCOLE #2107" },
    },
    {
      id: "rcpt_att_seed1003",
      action: "attendance.recorded",
      actor: "Sgt. Elena Morales",
      actorRole: "supervisor",
      targetId: "rc-leg-2026-01",
      targetLabel: "RC-2026-041 · Badge #4219 (Cpl. Devon Carter)",
      summary: "Recorded Bravo Shift sign-off and 3-question check (2/3 PASSED).",
      timestamp: "2026-12-09T14:11:00.000Z",
      governanceStatus: "auto_logged",
      metadata: { badge: "4219", score: "2/3", passed: true },
    },
    {
      id: "rcpt_att_seed1002",
      action: "attendance.recorded",
      actor: "Sgt. Elena Morales",
      actorRole: "supervisor",
      targetId: "rc-leg-2026-01",
      targetLabel: "RC-2026-041 · Badge #4508 (Ofc. Hannah Brooks)",
      summary: "Recorded Alpha Shift sign-off and 3-question check (3/3 PASSED).",
      timestamp: "2026-12-09T06:15:00.000Z",
      governanceStatus: "auto_logged",
      metadata: { badge: "4508", score: "3/3", passed: true },
    },
    {
      id: "rcpt_aprv_seed0045",
      action: "briefing.approved",
      actor: "Sgt. Elena Morales",
      actorRole: "supervisor",
      targetId: "rc-well-2026-05",
      targetLabel: "RC-2026-045 · Officer Wellness Check-In",
      summary: "Approved 5-minute briefing for department-wide roll call distribution.",
      timestamp: "2026-12-05T08:10:00.000Z",
      governanceStatus: "human_approved",
      metadata: { topic: "officer_wellness" },
    },
  ];

  return {
    briefings: rawBriefings.map((b) => hydrateBriefingDraftFields(b)),
    attendance: deepClone(attendance),
    receipts: rawReceipts.map((r) => hydrateSeedReceipt(r)),
    sequence: 46,
  };
}

function createInitialTenantState(tenantKey: string): RollCallStoreState {
  const seed = createInitialState();
  // Authenticated tenant starts strictly isolated with statewide approved TCOLE reference templates only
  // (zero cross-agency attendance rows, zero cross-agency pending drafts, zero cross-agency receipts).
  const tenantBriefings = seed.briefings
    .filter((b) => b.status === "approved")
    .map((b) => ({
      ...deepClone(b),
      agencyId: tenantKey,
    }));
  return {
    briefings: tenantBriefings,
    attendance: [],
    receipts: [],
    sequence: 46,
  };
}

interface PartitionedRollCallStores {
  tenants: Map<string, RollCallStoreState>;
  sandboxes: BoundedSandboxStore<RollCallStoreState>;
}

const globalForStore = globalThis as typeof globalThis & {
  __nuvolaRollCallPartitions?: PartitionedRollCallStores;
};

function getPartitions(): PartitionedRollCallStores {
  if (!globalForStore.__nuvolaRollCallPartitions) {
    globalForStore.__nuvolaRollCallPartitions = {
      tenants: new Map<string, RollCallStoreState>(),
      sandboxes: new BoundedSandboxStore<RollCallStoreState>(
        SANDBOX_MAX_SESSIONS,
        SANDBOX_TTL_MS
      ),
    };
  }
  return globalForStore.__nuvolaRollCallPartitions;
}

function getStore(partitionKey: string): RollCallStoreState {
  const partitions = getPartitions();
  if (partitionKey.startsWith("tenant:")) {
    const tenantKey = partitionKey.slice("tenant:".length) || "unknown";
    let existing = partitions.tenants.get(partitionKey);
    if (!existing) {
      existing = createInitialTenantState(tenantKey);
      partitions.tenants.set(partitionKey, existing);
    }
    return existing;
  }

  const sandboxKey = partitionKey.startsWith("sandbox:")
    ? partitionKey
    : `sandbox:${partitionKey}`;
  return partitions.sandboxes.getOrCreate(sandboxKey, () => createInitialState());
}

export function resetRollCallStore(): void {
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
  const seed = createInitialState();
  const approvedCount = seed.briefings.filter((b) => b.status === "approved").length;
  const pendingApprovalCount = seed.briefings.filter((b) => b.status === "pending_approval").length;
  const totalAttendance = seed.attendance.length;
  const passedCount = seed.attendance.filter((a) => a.passed).length;
  const passRate = totalAttendance > 0 ? Math.round((passedCount / totalAttendance) * 100) : 100;
  return {
    briefings: seed.briefings,
    attendance: seed.attendance,
    receipts: seed.receipts.slice(0, 40),
    stats: {
      totalBriefings: seed.briefings.length,
      approvedCount,
      pendingApprovalCount,
      totalAttendance,
      passRate,
      totalReceipts: seed.receipts.length,
    },
  };
}

export function listBriefings(
  partitionKey: string,
  filters?: {
    topic?: string | null;
    status?: string | null;
    search?: string | null;
  }
): RollCallBriefing[] {
  const store = getStore(partitionKey);
  return store.briefings.filter((b) => {
    if (filters?.topic && filters.topic !== "all" && b.topic !== filters.topic) {
      return false;
    }
    if (filters?.status && filters.status !== "all" && b.status !== filters.status) {
      return false;
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      const haystack = [
        b.code,
        b.title,
        b.summary,
        b.tcoleCourseCode,
        ...b.statutoryCitations,
        ...b.talkingPoints,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function getBriefingById(
  partitionKey: string,
  id: string
): RollCallBriefing | undefined {
  return getStore(partitionKey).briefings.find((b) => b.id === id);
}

export function listAttendance(
  partitionKey: string,
  briefingId?: string | null
): AttendanceRecord[] {
  const store = getStore(partitionKey);
  if (!briefingId) return [...store.attendance];
  return store.attendance.filter((a) => a.briefingId === briefingId);
}

export function listReceipts(partitionKey: string, limit = 50): AuditReceipt[] {
  return getStore(partitionKey).receipts.slice(0, limit);
}

export function getStoreStats(partitionKey: string) {
  const store = getStore(partitionKey);
  const approvedCount = store.briefings.filter((b) => b.status === "approved").length;
  const pendingApprovalCount = store.briefings.filter((b) => b.status === "pending_approval").length;
  const totalAttendance = store.attendance.length;
  const passedCount = store.attendance.filter((a) => a.passed).length;
  const passRate = totalAttendance > 0 ? Math.round((passedCount / totalAttendance) * 100) : 100;

  return {
    totalBriefings: store.briefings.length,
    approvedCount,
    pendingApprovalCount,
    totalAttendance,
    passRate,
    totalReceipts: store.receipts.length,
  };
}

export interface GenerateBriefingInput {
  topic: BriefingTopic;
  title?: string;
  focusArea: string;
  jurisdiction?: string;
  statutoryFocus?: string;
  targetShifts?: string[];
  createdBy?: string;
  source?: "ai_generated" | "mcp_generated";
  agencyId?: string;
  runtime?: RuntimeContext;
}

const TOPIC_BLUEPRINTS: Record<
  BriefingTopic,
  {
    tcole: string;
    defaultCitations: string[];
    talkingPoints: (focus: string, jurisdiction: string) => string[];
    supervisorPrompt: (focus: string) => string;
    fieldTakeaway: (focus: string) => string;
    quiz: (focus: string) => [QuizQuestion, QuizQuestion, QuizQuestion];
  }
> = {
  legislative_update: {
    tcole: "TCOLE #3188",
    defaultCitations: [
      "Tex. Code Crim. Proc. Art. 2.132",
      "Tex. Transp. Code Ch. 543 & 545",
      "89th Texas Legislature Enrolled Statutory Digest",
    ],
    talkingPoints: (focus, jur) => [
      `Review effective date and enforcement threshold for ${focus} under ${jur} statutory updates before issuing citations or making custodial arrests.`,
      `Document statutory elements cleanly in RMS narratives and BWC narration so prosecutors can verify compliance with revised ${jur} statutory definitions.`,
      "Confirm whether the updated offense carries citation-and-release eligibility or requires supervisor notification before booking.",
      "Flag any legacy CAD disposition codes or outdated pocket guides during today's briefing so FTOs update field reference cards.",
    ],
    supervisorPrompt: (focus) =>
      `Scenario (60 sec): During a routine patrol stop involving ${focus}, a motorist challenges your statutory authority on camera. Walk the squad through the exact plain-language explanation and verification step you use before enforcement action.`,
    fieldTakeaway: (focus) =>
      `Apply current ${focus} statutory elements accurately, narrate your lawful basis on BWC, and verify citation vs. arrest authority before clearing.`,
    quiz: (focus) => [
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: `What is the primary supervisor expectation when enforcing updated provisions related to ${focus}?`,
        options: [
          "Rely on prior-year enforcement habits until annual in-service training",
          "Articulate the current statutory elements clearly on BWC and in RMS narratives",
          "Avoid documenting warnings in CAD",
          "Defer all enforcement decisions to the tow operator",
        ],
        correctIndex: 1,
        rationale: "Prosecutorial sufficiency and TCOLE compliance require articulating current statutory elements contemporaneously on BWC and in written reports.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "Before converting a regulatory or Class C traffic encounter into a custodial arrest, an officer must:",
        options: [
          "Verify statutory citation-and-release mandates and departmental booking criteria",
          "Turn off the body-worn camera to preserve battery",
          "Skip racial profiling data entry in the MDT",
          "Request a magistrate warrant on every roadside warning",
        ],
        correctIndex: 0,
        rationale: "Texas law restricts custodial arrest on enumerated Class C offenses unless specific statutory exceptions apply.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "Why must AI-drafted legislative roll-call briefings pass through Sergeant approval before shift release?",
        options: [
          "To verify agency general orders, local prosecutor guidance, and effective dates before field rollout",
          "To delay training until the next fiscal year",
          "Because TCOLE prohibits written roll-call cards",
          "To remove statutory citations from supervisor handouts",
        ],
        correctIndex: 0,
        rationale: "Human-in-the-loop supervisor review guarantees every directive aligns with agency general orders and current local prosecutor policy.",
      },
    ],
  },
  use_of_force: {
    tcole: "TCOLE #2107",
    defaultCitations: [
      "Graham v. Connor, 490 U.S. 386 (1989)",
      "Tex. Penal Code § 9.51 (Peace Officer Force)",
      "Tex. Code Crim. Proc. Art. 2.1387 (Duty to Intervene)",
    ],
    talkingPoints: (focus, jur) => [
      `Anchor every force decision involving ${focus} to Graham v. Connor's three prongs: crime severity, immediate threat, and active resistance or flight.`,
      `Reaffirm the universal Duty to Intervene under ${jur} law — every officer regardless of rank must interrupt excessive force and notify a supervisor immediately.`,
      "Transition from physical control to medical assessment immediately once handcuffs are secured; prevent prone chest compression and summon EMS on any injury complaint.",
      "Replace generic conclusions with behavioral facts in Use of Force supplements: describe stance, verbal threats, physical mechanics, and proportional de-escalation attempts.",
    ],
    supervisorPrompt: (focus) =>
      `Scenario (60 sec): A non-compliant subject during a call involving ${focus} escalates from passive refusal to active pulling away while bystanders record. How do contact and cover officers maintain proportionality and immediate post-restraint medical readiness?`,
    fieldTakeaway: (focus) =>
      `Proportionality, immediate peer intervention, and rapid medical care govern every ${focus} force response.`,
    quiz: (focus) => [
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: `Under Graham v. Connor, what standard governs officer force decisions during ${focus}?`,
        options: [
          "20/20 hindsight from courtroom video replay",
          "Objective reasonableness from the perspective of a reasonable officer on scene",
          "Subjective frustration level of the arresting officer",
          "Whether bystanders verbally approve of the arrest",
        ],
        correctIndex: 1,
        rationale: "Graham v. Connor evaluates force through the lens of objective reasonableness on scene without 20/20 hindsight.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "What must an officer do immediately upon observing a peer use force that exceeds lawful reasonableness?",
        options: [
          "Wait until the shift debriefing to mention it privately",
          "Verbally or physically intervene regardless of rank and notify a supervisor promptly",
          "Step back and mute their BWC",
          "Allow the senior officer to finish without comment",
        ],
        correctIndex: 1,
        rationale: "Statutory and policy duty-to-intervene mandates immediate action regardless of rank differential.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "What is required in Use of Force documentation after a physical control event?",
        options: [
          "Single-word checkbox 'resisted' with no narrative",
          "Specific behavioral observations, threat cues, force options used, and medical aid rendered",
          "Only the CAD clearance code",
          "Verbal summary to dispatch without written supplement",
        ],
        correctIndex: 1,
        rationale: "Detailed behavioral facts establish objective reasonableness and medical compliance for command and legal review.",
      },
    ],
  },
  search_seizure: {
    tcole: "TCOLE #2106",
    defaultCitations: [
      "U.S. Const. Amend. IV; Tex. Const. Art. I, § 9",
      "Terry v. Ohio, 392 U.S. 1 (1968)",
      "Arizona v. Gant, 556 U.S. 332 (2009)",
    ],
    talkingPoints: (focus, jur) => [
      `Clearly separate consensual encounters, Terry investigative detentions, and probable-cause searches during calls involving ${focus}.`,
      `Articulate specific, individualized facts supporting reasonable suspicion or probable cause in ${jur} courts — hunches or high-crime area alone are insufficient.`,
      "Verify scope boundaries before searching closed containers, digital devices (Riley v. California requires a warrant absent exigency), or third-party belongings.",
      "Capture voluntary consent inquiries verbatim on BWC and honor any withdrawal or limitation of consent immediately.",
    ],
    supervisorPrompt: (focus) =>
      `Scenario (60 sec): On a contact involving ${focus}, a detainee grants verbal consent to check the front seat but states 'do not open my locked backpack.' What legal basis is required to open that backpack, and what happens if you proceed without it?`,
    fieldTakeaway: (focus) =>
      `Identify your exact Fourth Amendment exception before searching during ${focus}, stay strictly inside its scope, and document consent on BWC.`,
    quiz: (focus) => [
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: `During an investigative detention involving ${focus}, what legal threshold justifies a protective Terry frisk of outer clothing?`,
        options: [
          "Any traffic citation issued after sunset",
          "Articulable reasonable suspicion that the person is armed and presently dangerous",
          "General curiosity about contraband inside pockets",
          "Automatic authorization on every pedestrian contact",
        ],
        correctIndex: 1,
        rationale: "Terry v. Ohio requires individualized reasonable suspicion that the detainee is armed and dangerous; a frisk is limited to checking for weapons.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "What happens if a citizen revokes or narrows previously given consent mid-search?",
        options: [
          "Officers may continue because initial consent is irrevocable",
          "Officers must stop the consent-based search immediately unless independent probable cause or another warrant exception applies",
          "Revoking consent automatically establishes probable cause to arrest",
          "Officers must impound the property for 72 hours",
        ],
        correctIndex: 1,
        rationale: "Consent may be limited or withdrawn at any time; continuing without independent lawful authority triggers suppression.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "Absent a true emergency exigency, searching the digital contents of a detainee's cell phone incident to arrest requires:",
        options: [
          "A search warrant (Riley v. California)",
          "Only supervisor verbal approval on radio",
          "No warrant if the phone is unlocked",
          "Only a citation number",
        ],
        correctIndex: 0,
        rationale: "Riley v. California requires a warrant to search digital data on a cell phone seized incident to arrest absent exigency or valid consent.",
      },
    ],
  },
  crisis_intervention: {
    tcole: "TCOLE #1850",
    defaultCitations: [
      "Tex. Health & Safety Code § 573.001",
      "TCOLE Crisis Intervention Training (#1850)",
      "Agency Behavioral Health Response Protocol",
    ],
    talkingPoints: (focus, jur) => [
      `Prioritize time, distance, and cover on behavioral health calls involving ${focus} when no active lethal threat demands immediate entry.`,
      "Assign one primary communicator ('one voice') and keep backup officers positioned cleanly to reduce agitation and crossfire risk.",
      `Apply ${jur} warrantless Emergency Detention criteria strictly: observable mental illness indicators plus substantial, imminent risk of serious harm to self or others.`,
      "Coordinate early with Mobile Crisis Outreach Teams (MCOT) or mental health deputies and record verbatim behavioral quotes on detention forms.",
    ],
    supervisorPrompt: (focus) =>
      `Scenario (60 sec): Dispatch reports a distressed individual in crisis tied to ${focus} pacing near a storefront with no weapons reported. How do you stage arriving units, establish one-voice rapport, and decide between MCOT warm handoff vs. Ch. 573 detention?`,
    fieldTakeaway: (focus) =>
      `Slow the clock, use one calm voice, and ground every ${focus} emergency detention in verbatim imminent-harm observations.`,
    quiz: (focus) => [
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: `What tactical posture best supports safe resolution during a crisis call involving ${focus} with no immediate lethal threat?`,
        options: [
          "Rapidly close distance with multiple officers shouting commands",
          "Use time, distance, cover, and a single calm communicator",
          "Activate patrol sirens continuously next to the subject",
          "Immediately deploy hands-on takedown before speaking",
        ],
        correctIndex: 1,
        rationale: "Creating tactical space and designating one calm voice lowers physiological arousal and improves voluntary compliance.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "Under Tex. Health & Safety Code § 573.001, an Emergency Detention requires substantial risk of harm that is:",
        options: [
          "Hypothetical over the next six months",
          "Imminent unless the person is immediately restrained",
          "Reported anonymously with no officer observations",
          "Limited strictly to property damage under $50",
        ],
        correctIndex: 1,
        rationale: "Section 573.001 specifically requires that the substantial risk of serious harm be imminent unless immediately restrained.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "Which diversion resource should officers consider when a person in crisis does NOT meet involuntary detention criteria?",
        options: [
          "Mobile Crisis Outreach Team (MCOT) or community behavioral health warm handoff",
          "Mandatory Class C arrest for disorderly conduct",
          "Leaving the scene without checking welfare",
          "Confiscating the subject's identification card",
        ],
        correctIndex: 0,
        rationale: "MCOT and voluntary crisis referrals connect individuals to care without unnecessary incarceration or unlawful detention.",
      },
    ],
  },
  de_escalation: {
    tcole: "TCOLE #1849",
    defaultCitations: [
      "TCOLE De-Escalation Techniques (#1849)",
      "Tex. Occ. Code § 1701.253 (Mandatory De-Escalation Curriculum)",
      "Agency General Order 401.03 (Tactical De-Escalation)",
    ],
    talkingPoints: (focus) => [
      `Use Tactical Pause and active listening during high-friction encounters involving ${focus} — let the citizen vent safely while maintaining 360-degree situational awareness.`,
      "Give clear, single-step instructions explaining the 'why' behind your request whenever safety allows; procedural justice measurably lowers resistance.",
      "Avoid ego traps, profanity, or ultimatums that box a subject into fight-or-flight escalation when time and cover are available.",
      "Coordinate seamless contact-officer handoffs: if rapport stalls between the primary officer and a citizen, a calm backup officer stepping in often resolves the impasse within seconds.",
    ],
    supervisorPrompt: (focus) =>
      `Scenario (60 sec): A heated verbal dispute involving ${focus} stalls because the complainant refuses to talk to the primary officer. How does the backup officer signal and execute a clean tactical handoff without undermining officer safety?`,
    fieldTakeaway: (focus) =>
      `Control your own cadence first — calm clarity, procedural justice, and timely officer handoffs defuse ${focus} conflicts safely.`,
    quiz: (focus) => [
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: `When rapport stalls during a heated encounter involving ${focus}, what is a proven de-escalation technique?`,
        options: [
          "Raise vocal volume above the citizen's voice",
          "Execute a coordinated contact-officer handoff to a calm backup officer",
          "Issue rapid multi-part ultimatums",
          "Turn off BWC to speak informally",
        ],
        correctIndex: 1,
        rationale: "Switching the primary communicator resets emotional friction and frequently produces voluntary compliance without force.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "Why does briefly explaining the 'why' behind a lawful directive improve field outcomes?",
        options: [
          "It replaces the need for legal authority",
          "Procedural justice reduces perceived unfairness and lowers resistance",
          "It is only useful during community parades",
          "It prevents officers from taking enforcement action",
        ],
        correctIndex: 1,
        rationale: "Citizens are significantly more likely to comply peacefully when they understand the lawful reason for an officer's request.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "De-escalation tactics are applied:",
        options: [
          "Only when officer safety is compromised",
          "Whenever safe and feasible using time, distance, cover, and calm communication",
          "Exclusively by negotiators after SWAT arrives",
          "Only on non-criminal noise complaints",
        ],
        correctIndex: 1,
        rationale: "TCOLE #1849 emphasizes tactical de-escalation whenever safe and feasible without compromising officer or public safety.",
      },
    ],
  },
  officer_wellness: {
    tcole: "TCOLE #4202",
    defaultCitations: [
      "Tex. Gov't Code § 614.015 (TLEPN Peer Support Confidentiality)",
      "TCOLE Officer Wellness & Resilience (#4202)",
      "Agency Critical Incident Stress Management Policy",
    ],
    talkingPoints: (focus) => [
      `Check in actively across the squad on stressors related to ${focus}, including shift fatigue, consecutive overtime, and cumulative trauma exposure.`,
      "Remind officers that Texas Law Enforcement Peer Network (TLEPN) and departmental chaplain/EAP contacts are confidential and non-punitive.",
      "Build short operational recovery habits: hydrate, debrief critical calls factually before end of watch, and use tactical breathing (box breathing) to reset heart rate after high-adrenaline scenes.",
      "Supervisors lead culture: openly modeling rest discipline and Peer Support referrals removes stigma for newer officers and FTO trainees.",
    ],
    supervisorPrompt: (focus) =>
      `Scenario (60 sec): You notice a high-performing officer dealing with ${focus} becoming unusually irritable on traffic stops late in the workweek. How do you conduct a supportive, non-disciplinary 2-minute check-in after roll call?`,
    fieldTakeaway: (focus) =>
      `Protect the squad like you protect the public — spot ${focus} fatigue early and normalize confidential Peer Support.`,
    quiz: (focus) => [
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: `What is the supervisor's best initial step when noticing early warning signs tied to ${focus} in a squad member?`,
        options: [
          "Announce the concern publicly during roll call",
          "Hold a private, supportive check-in and share confidential Peer Support/EAP options",
          "Assign extra consecutive overtime shifts",
          "Wait until a formal citizen complaint is filed",
        ],
        correctIndex: 1,
        rationale: "Early, private, non-stigmatizing check-ins protect officer well-being and prevent preventable field errors.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "How does controlled tactical breathing (4-4-4-4 box breathing) help after a high-stress call?",
        options: [
          "It replaces written incident reporting",
          "It lowers sympathetic arousal and restores fine motor control and clear judgment",
          "It increases heart rate to maintain adrenaline",
          "It has no physiological effect",
        ],
        correctIndex: 1,
        rationale: "Controlled autonomic breathing reduces post-incident tunnel vision and accelerates cognitive recovery.",
      },
      {
        id: `q-${randomUUID().slice(0, 6)}`,
        prompt: "Why are Texas Law Enforcement Peer Network (TLEPN) conversations legally protected?",
        options: [
          "To encourage officers to seek early peer support without fear of administrative retaliation",
          "To block officers from accessing medical care",
          "To prevent training coordinators from scheduling roll call",
          "Only for retired officers",
        ],
        correctIndex: 0,
        rationale: "Statutory confidentiality removes career stigma so active officers connect with trained peers early.",
      },
    ],
  },
};

interface QwenBriefingDraftShape {
  title: string;
  summary: string;
  talkingPoints: string[];
  statutoryCitations: string[];
  supervisorPrompt: string;
  fieldTakeaway: string;
  quiz: [QuizQuestion, QuizQuestion, QuizQuestion];
}

export function normalizeEditedBriefingPayload(
  base: BriefingDraftPayload,
  rawEdit: Record<string, unknown>
): BriefingDraftPayload {
  const nextTitle =
    typeof rawEdit.title === "string" && rawEdit.title.trim() ? rawEdit.title.trim() : base.title;
  const nextSummary =
    typeof rawEdit.summary === "string" && rawEdit.summary.trim()
      ? rawEdit.summary.trim()
      : base.summary;
  const nextTalkingPoints =
    Array.isArray(rawEdit.talkingPoints) &&
    rawEdit.talkingPoints.some((p) => typeof p === "string" && p.trim().length > 0)
      ? rawEdit.talkingPoints
          .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
          .map((p) => p.trim())
      : [...base.talkingPoints];
  const nextCitations =
    Array.isArray(rawEdit.statutoryCitations) &&
    rawEdit.statutoryCitations.some((c) => typeof c === "string" && c.trim().length > 0)
      ? rawEdit.statutoryCitations
          .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
          .map((c) => c.trim())
      : [...base.statutoryCitations];
  const promptCandidate =
    typeof rawEdit.supervisorPrompt === "string" && rawEdit.supervisorPrompt.trim()
      ? rawEdit.supervisorPrompt.trim()
      : typeof rawEdit.discussionPrompt === "string" && rawEdit.discussionPrompt.trim()
        ? rawEdit.discussionPrompt.trim()
        : base.supervisorPrompt;
  const nextFieldTakeaway =
    typeof rawEdit.fieldTakeaway === "string" && rawEdit.fieldTakeaway.trim()
      ? rawEdit.fieldTakeaway.trim()
      : base.fieldTakeaway;
  const nextTargetShifts =
    Array.isArray(rawEdit.targetShifts) &&
    rawEdit.targetShifts.some((s) => typeof s === "string" && s.trim().length > 0)
      ? rawEdit.targetShifts
          .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
          .map((s) => s.trim())
      : [...base.targetShifts];

  return {
    title: nextTitle,
    summary: nextSummary,
    talkingPoints: nextTalkingPoints,
    statutoryCitations: nextCitations,
    supervisorPrompt: promptCandidate,
    fieldTakeaway: nextFieldTakeaway,
    targetShifts: nextTargetShifts,
  };
}

export async function generateRollCallBriefing(
  partitionKey: string,
  input: GenerateBriefingInput
): Promise<{
  briefing: RollCallBriefing;
  receipt: AuditReceipt;
}> {
  const store = getStore(partitionKey);
  const topic: BriefingTopic = VALID_TOPICS.includes(input.topic) ? input.topic : "legislative_update";
  const focusArea = input.focusArea.trim() || "Patrol Field Refresher";
  const jurisdiction = (input.jurisdiction ?? "Texas / TCOLE").trim() || "Texas / TCOLE";
  const blueprint = TOPIC_BLUEPRINTS[topic];

  const defaultTitle =
    input.title && input.title.trim()
      ? input.title.trim()
      : `${TOPIC_LABELS[topic]}: ${focusArea}`;

  const defaultCitations = [
    ...(input.statutoryFocus?.trim() ? [input.statutoryFocus.trim()] : []),
    ...blueprint.defaultCitations,
  ].slice(0, 4);

  const shifts =
    input.targetShifts && input.targetShifts.length > 0
      ? input.targetShifts
      : ["Alpha Shift (0600-1400)", "Bravo Shift (1400-2200)", "Charlie Shift (2200-0600)"];

  const buildFallbackContent = (): QwenBriefingDraftShape => ({
    title: defaultTitle,
    summary: `5-minute shift briefing covering ${focusArea} (${jurisdiction}), including supervisor talking points, statutory citations, a 60-second roll-call scenario, and a 3-question officer sign-off check.`,
    talkingPoints: blueprint.talkingPoints(focusArea, jurisdiction),
    statutoryCitations: defaultCitations,
    supervisorPrompt: blueprint.supervisorPrompt(focusArea),
    fieldTakeaway: blueprint.fieldTakeaway(focusArea),
    quiz: blueprint.quiz(focusArea),
  });

  const qwenResult = await generateWithAmosQwen<QwenBriefingDraftShape>({
    taskFamily: "roll_call_briefing",
    mode: input.runtime?.mode ?? "sandbox",
    forwardAuthHeader: input.runtime?.forwardAuthHeader,
    forwardAmosIdentity: input.runtime?.forwardAmosIdentity,
    systemPrompt:
      "You are a law enforcement TCOLE / POST shift training coordinator drafting a concise 5-minute roll-call briefing card. Respond ONLY with valid JSON containing keys: title (string), summary (string), talkingPoints (array of 4 strings), statutoryCitations (array of 2-4 strings), supervisorPrompt (string), fieldTakeaway (string).",
    userPrompt: JSON.stringify({
      topic,
      topicLabel: TOPIC_LABELS[topic],
      tcoleCourseCode: blueprint.tcole,
      focusArea,
      jurisdiction,
      customTitle: input.title?.trim() || undefined,
      statutoryFocus: input.statutoryFocus?.trim() || undefined,
    }),
    fallback: buildFallbackContent,
    parseResponse: (rawText, fallbackVal) => {
      try {
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
        const talkingPoints = Array.isArray(parsed.talkingPoints)
          ? parsed.talkingPoints
              .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
              .map((p) => p.trim())
          : [];
        if (talkingPoints.length < 2) return null;

        const statutoryCitations = Array.isArray(parsed.statutoryCitations)
          ? parsed.statutoryCitations
              .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
              .map((c) => c.trim())
          : [];

        return {
          title:
            input.title && input.title.trim()
              ? input.title.trim()
              : typeof parsed.title === "string" && parsed.title.trim()
                ? parsed.title.trim()
                : fallbackVal.title,
          summary:
            typeof parsed.summary === "string" && parsed.summary.trim()
              ? parsed.summary.trim()
              : fallbackVal.summary,
          talkingPoints,
          statutoryCitations:
            statutoryCitations.length > 0 ? statutoryCitations.slice(0, 5) : fallbackVal.statutoryCitations,
          supervisorPrompt:
            typeof parsed.supervisorPrompt === "string" && parsed.supervisorPrompt.trim()
              ? parsed.supervisorPrompt.trim()
              : fallbackVal.supervisorPrompt,
          fieldTakeaway:
            typeof parsed.fieldTakeaway === "string" && parsed.fieldTakeaway.trim()
              ? parsed.fieldTakeaway.trim()
              : fallbackVal.fieldTakeaway,
          quiz: fallbackVal.quiz,
        };
      } catch {
        return null;
      }
    },
  });

  store.sequence += 1;
  const code = `RC-2026-${String(store.sequence).padStart(3, "0")}`;
  const id = `rc-${topic.slice(0, 4)}-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const actor = input.createdBy?.trim() || "Nuvola Roll-Call AI Draft Engine";
  const source = input.source ?? "ai_generated";

  const initialDraftPayload: BriefingDraftPayload = {
    title: qwenResult.output.title,
    summary: qwenResult.output.summary,
    talkingPoints: [...qwenResult.output.talkingPoints],
    statutoryCitations: [...qwenResult.output.statutoryCitations],
    supervisorPrompt: qwenResult.output.supervisorPrompt,
    fieldTakeaway: qwenResult.output.fieldTakeaway,
    targetShifts: [...shifts],
  };
  const initialDraftDigest = sha256Canonical(initialDraftPayload);

  const briefing: RollCallBriefing = {
    id,
    code,
    title: initialDraftPayload.title,
    topic,
    tcoleCourseCode: blueprint.tcole,
    durationMinutes: 5,
    effectiveDate: now.slice(0, 10),
    status: "pending_approval",
    targetShifts: [...initialDraftPayload.targetShifts],
    summary: initialDraftPayload.summary,
    talkingPoints: [...initialDraftPayload.talkingPoints],
    statutoryCitations: [...initialDraftPayload.statutoryCitations],
    supervisorPrompt: initialDraftPayload.supervisorPrompt,
    fieldTakeaway: initialDraftPayload.fieldTakeaway,
    quiz: qwenResult.output.quiz,
    createdAt: now,
    createdBy: actor,
    initialDraft: deepClone(initialDraftPayload),
    initialDraftDigest,
    citedProcedures: [...qwenResult.citedProcedures],
    draftingModel: qwenResult.model,
    source,
    agencyId: input.agencyId ?? "agency-classen-pd",
  };

  store.briefings.unshift(briefing);

  const receiptId = makeReceiptId("gen");
  const receiptHash = sha256Canonical({
    receiptId,
    action: "briefing.generated",
    targetId: briefing.id,
    agencyId: briefing.agencyId,
    initialDraftDigest,
    actor,
    timestamp: now,
  });

  const receipt: AuditReceipt = {
    id: receiptId,
    receiptHash,
    action: "briefing.generated",
    actor,
    actorRole: source === "mcp_generated" ? "nuvola_mcp_agent" : "ai_operator",
    targetId: briefing.id,
    targetLabel: `${briefing.code} · ${briefing.title}`,
    summary: `Generated 5-minute ${TOPIC_LABELS[topic]} briefing and parked in Supervisor Approval Queue (status: pending_approval).`,
    timestamp: now,
    governanceStatus: "pending_human_review",
    initialDraftDigest,
    metadata: {
      topic,
      tcole: briefing.tcoleCourseCode,
      source,
      model: qwenResult.model,
    },
  };
  store.receipts.unshift(receipt);

  return { briefing, receipt };
}

export function reviewBriefing(
  partitionKey: string,
  input: {
    briefingId: string;
    action: "approve" | "reject";
    reviewerName: string;
    reviewerRole?: string;
    rationale?: string;
    editedPayload?: Record<string, unknown> | null;
    runtime?: RuntimeContext;
  }
): {
  briefing: RollCallBriefing;
  receipt: AuditReceipt;
  preferencePair: {
    initialDraft: BriefingDraftPayload;
    initialDraftDigest: string;
    finalOutput: BriefingDraftPayload;
    finalOutputDigest: string;
    wasEdited: boolean;
  };
} {
  const store = getStore(partitionKey);
  const briefing = store.briefings.find((b) => b.id === input.briefingId);
  if (!briefing) {
    throw new Error(`Briefing not found: ${input.briefingId}`);
  }

  // Ensure initialDraft & initialDraftDigest are always preserved untouched
  if (!briefing.initialDraft || !briefing.initialDraftDigest) {
    const snap = extractBriefingDraftPayload(briefing);
    briefing.initialDraft = deepClone(snap);
    briefing.initialDraftDigest = sha256Canonical(snap);
  }

  const initialDraft = deepClone(briefing.initialDraft);
  const initialDraftDigest = briefing.initialDraftDigest;

  let finalOutput: BriefingDraftPayload;
  if (input.editedPayload != null && typeof input.editedPayload === "object") {
    finalOutput = normalizeEditedBriefingPayload(initialDraft, input.editedPayload);
    // Apply approved edits onto live briefing fields while preserving initialDraft untouched
    briefing.title = finalOutput.title;
    briefing.summary = finalOutput.summary;
    briefing.talkingPoints = [...finalOutput.talkingPoints];
    briefing.statutoryCitations = [...finalOutput.statutoryCitations];
    briefing.supervisorPrompt = finalOutput.supervisorPrompt;
    briefing.fieldTakeaway = finalOutput.fieldTakeaway;
    briefing.targetShifts = [...finalOutput.targetShifts];
  } else {
    finalOutput = extractBriefingDraftPayload(briefing);
  }

  const finalOutputDigest = sha256Canonical(finalOutput);
  const wasEdited = input.editedPayload != null && finalOutputDigest !== initialDraftDigest;

  briefing.finalOutput = deepClone(finalOutput);
  briefing.finalOutputDigest = finalOutputDigest;
  briefing.wasEdited = wasEdited;

  const now = new Date().toISOString();
  const reviewer = input.reviewerName.trim() || "Shift Supervisor";
  const decision: "approved" | "rejected" = input.action === "approve" ? "approved" : "rejected";
  const rationale =
    input.rationale?.trim() ||
    (decision === "approved"
      ? wasEdited
        ? "Supervisor edited and approved 5-minute roll-call briefing for patrol distribution."
        : "Supervisor verified statutory accuracy and approved 5-minute roll-call briefing as drafted."
      : "Supervisor rejected and archived draft roll-call briefing.");

  briefing.approvalRationale = rationale;

  const receiptId = makeReceiptId(decision === "approved" ? "aprv" : "arch");
  const receiptAction = decision === "approved" ? "briefing.approved" : "briefing.rejected";

  const receiptHash = sha256Canonical({
    receiptId,
    action: receiptAction,
    targetId: briefing.id,
    agencyId: briefing.agencyId,
    decision,
    initialDraftDigest,
    finalOutputDigest,
    wasEdited,
    actor: reviewer,
    rationale,
    timestamp: now,
  });

  if (decision === "approved") {
    briefing.status = "approved";
    briefing.approvedAt = now;
    briefing.approvedBy = reviewer;
    briefing.approvalReceiptId = receiptId;
    briefing.approvalReceiptHash = receiptHash;
  } else {
    briefing.status = "archived";
    briefing.approvalReceiptId = receiptId;
    briefing.approvalReceiptHash = receiptHash;
  }

  const receipt: AuditReceipt = {
    id: receiptId,
    receiptHash,
    action: receiptAction,
    actor: reviewer,
    actorRole: input.reviewerRole ?? "supervisor",
    targetId: briefing.id,
    targetLabel: `${briefing.code} · ${briefing.title}`,
    summary:
      decision === "approved"
        ? `Approved${wasEdited ? " (with supervisor edits)" : ""} for roll call release across ${briefing.targetShifts.length} shift(s).`
        : "Archived draft briefing — withheld from patrol roll-call distribution.",
    timestamp: now,
    governanceStatus: "human_approved",
    initialDraftDigest,
    finalOutputDigest,
    wasEdited,
    metadata: {
      topic: briefing.topic,
      tcole: briefing.tcoleCourseCode,
      was_edited: wasEdited,
      decision,
    },
  };
  store.receipts.unshift(receipt);

  emitOrganismEpisode({
    episodeKey: `${partitionKey}:briefing:${briefing.id}:${receiptId}`,
    taskFamily: "roll_call_briefing",
    objective: `${TOPIC_LABELS[briefing.topic]} (${briefing.tcoleCourseCode}): ${initialDraft.title}`,
    initialDraft,
    finalOutput,
    wasEdited,
    decision,
    rationale,
    citedProcedures: briefing.citedProcedures ?? [],
    receiptHash,
    mode: input.runtime?.mode ?? "sandbox",
    forwardAuthHeader: input.runtime?.forwardAuthHeader,
    forwardAmosIdentity: input.runtime?.forwardAmosIdentity,
  });

  return {
    briefing,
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

export interface RecordAttendanceInput {
  briefingId: string;
  badgeNumber: string;
  officerName: string;
  shiftName: string;
  squad?: string;
  answers: number[];
  recordedBy?: string;
  agencyId?: string;
}

export function recordShiftAttendance(
  partitionKey: string,
  input: RecordAttendanceInput
): {
  record: AttendanceRecord;
  receipt: AuditReceipt;
  summary: {
    briefingId: string;
    totalSignedOff: number;
    passedCount: number;
    passRate: number;
  };
  questionResults: Array<{
    questionId: string;
    selectedIndex: number;
    correctIndex: number;
    correct: boolean;
    rationale: string;
  }>;
} {
  const store = getStore(partitionKey);
  const briefing = store.briefings.find((b) => b.id === input.briefingId);
  if (!briefing) {
    throw new Error(`Briefing not found: ${input.briefingId}`);
  }

  const badgeNumber = input.badgeNumber.trim();
  const officerName = input.officerName.trim();
  const shiftName = input.shiftName.trim() || SHIFT_OPTIONS[0];
  const squad = (input.squad ?? "Patrol Division").trim() || "Patrol Division";

  if (!badgeNumber || !officerName) {
    throw new Error("badgeNumber and officerName are required");
  }

  if (!Array.isArray(input.answers) || input.answers.length !== 3) {
    throw new Error("answers must contain exactly 3 numeric question selections (0-3)");
  }

  const questionResults = briefing.quiz.map((q, idx) => {
    const selectedIndex = Number(input.answers[idx]);
    const correct = selectedIndex === q.correctIndex;
    return {
      questionId: q.id,
      selectedIndex,
      correctIndex: q.correctIndex,
      correct,
      rationale: q.rationale,
    };
  });

  const quizScore = questionResults.filter((r) => r.correct).length;
  const quizTotal = briefing.quiz.length;
  const passed = quizScore >= 2;
  const now = new Date().toISOString();
  const receiptId = makeReceiptId("att");
  const recordedBy = input.recordedBy?.trim() || "Shift Supervisor";
  const resolvedAgencyId = input.agencyId ?? briefing.agencyId;

  const record: AttendanceRecord = {
    id: `att-${randomUUID().slice(0, 8)}`,
    receiptId,
    briefingId: briefing.id,
    briefingCode: briefing.code,
    briefingTitle: briefing.title,
    badgeNumber,
    officerName,
    shiftName,
    squad,
    answers: input.answers.map((n) => Number(n)),
    quizScore,
    quizTotal,
    passed,
    signedAt: now,
    recordedBy,
    agencyId: resolvedAgencyId,
  };

  store.attendance.unshift(record);

  const receiptHash = sha256Canonical({
    receiptId,
    action: "attendance.recorded",
    targetId: briefing.id,
    agencyId: resolvedAgencyId,
    badgeNumber,
    officerName,
    shiftName,
    quizScore,
    quizTotal,
    passed,
    recordedBy,
    timestamp: now,
  });

  const receipt: AuditReceipt = {
    id: receiptId,
    receiptHash,
    action: "attendance.recorded",
    actor: recordedBy,
    actorRole: "supervisor",
    targetId: briefing.id,
    targetLabel: `${briefing.code} · Badge #${badgeNumber} (${officerName})`,
    summary: `Recorded ${shiftName} sign-off and 3-question check (${quizScore}/${quizTotal} ${passed ? "PASSED" : "NEEDS REMEDIATION"}).`,
    timestamp: now,
    governanceStatus: "auto_logged",
    metadata: {
      badge: badgeNumber,
      score: `${quizScore}/${quizTotal}`,
      passed,
      shift: shiftName,
    },
  };
  store.receipts.unshift(receipt);

  const briefingAttendance = store.attendance.filter((a) => a.briefingId === briefing.id);
  const passedCount = briefingAttendance.filter((a) => a.passed).length;
  const totalSignedOff = briefingAttendance.length;
  const passRate = totalSignedOff > 0 ? Math.round((passedCount / totalSignedOff) * 100) : 100;

  return {
    record,
    receipt,
    summary: {
      briefingId: briefing.id,
      totalSignedOff,
      passedCount,
      passRate,
    },
    questionResults,
  };
}

export function logMcpToolAudit(
  partitionKey: string,
  input: {
    toolName: string;
    actor: string;
    pluginCallId: string;
    summary: string;
    targetId?: string;
  }
): AuditReceipt {
  const store = getStore(partitionKey);
  const receiptId = makeReceiptId("mcp");
  const timestamp = new Date().toISOString();
  const receiptHash = sha256Canonical({
    receiptId,
    action: "mcp.tool_called",
    toolName: input.toolName,
    actor: input.actor,
    pluginCallId: input.pluginCallId,
    targetId: input.targetId ?? input.pluginCallId,
    timestamp,
  });
  const receipt: AuditReceipt = {
    id: receiptId,
    receiptHash,
    action: "mcp.tool_called",
    actor: input.actor,
    actorRole: "nuvola_mcp_client",
    targetId: input.targetId ?? input.pluginCallId,
    targetLabel: `MCP · ${input.toolName}`,
    summary: input.summary,
    timestamp,
    governanceStatus: "auto_logged",
    metadata: {
      tool: input.toolName,
      plugin_call_id: input.pluginCallId,
    },
  };
  store.receipts.unshift(receipt);
  return receipt;
}

function escapeCsvCell(value: string | number | boolean): string {
  const s = String(value);
  // Neutralize spreadsheet formula injection: prefix string cells whose raw or
  // leading-whitespace-trimmed value starts with a formula trigger character.
  const isFormulaLike = /^[=+\-@\t\r]/.test(s) || /^[=+\-@\t\r]/.test(s.trimStart());
  const safe = isFormulaLike ? `'${s}` : s;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportRosterCsv(partitionKey: string, briefingId?: string | null): string {
  const records = listAttendance(partitionKey, briefingId);
  const headers = [
    "Receipt ID",
    "Briefing Code",
    "Briefing Title",
    "Badge #",
    "Officer Name",
    "Shift",
    "Squad",
    "Quiz Score",
    "Status",
    "Signed At (UTC)",
    "Recorded By",
  ];
  const rows = records.map((r) => [
    r.receiptId,
    r.briefingCode,
    r.briefingTitle,
    r.badgeNumber,
    r.officerName,
    r.shiftName,
    r.squad,
    `${r.quizScore}/${r.quizTotal}`,
    r.passed ? "PASSED" : "REMEDIATE",
    r.signedAt,
    r.recordedBy,
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(",")).join("\n") + "\n";
}

export function exportRosterMarkdown(partitionKey: string, briefingId?: string | null): string {
  const records = listAttendance(partitionKey, briefingId);
  const briefing = briefingId ? getBriefingById(partitionKey, briefingId) : undefined;
  const heading = briefing
    ? `# Roll-Call Training Attendance Roster — ${briefing.code}: ${briefing.title}\n\n- **TCOLE Course Code:** ${briefing.tcoleCourseCode}\n- **Effective Date:** ${briefing.effectiveDate}\n- **Approval Receipt:** ${briefing.approvalReceiptId ?? "Pending Approval"}\n- **Total Signed Off:** ${records.length}\n`
    : `# Roll-Call Training Attendance Roster (All Briefings)\n\n- **Total Signed Off:** ${records.length}\n`;

  const tableHeader =
    "\n| Receipt ID | Briefing | Badge # | Officer Name | Shift | Squad | Quiz Score | Result | Signed At (UTC) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
  const rows = records
    .map(
      (r) =>
        `| \`${r.receiptId}\` | ${r.briefingCode} | #${r.badgeNumber} | ${r.officerName} | ${r.shiftName} | ${r.squad} | ${r.quizScore}/${r.quizTotal} | ${r.passed ? "PASSED" : "REMEDIATE"} | ${r.signedAt} |`
    )
    .join("\n");

  return `${heading}${tableHeader}${rows || "| — | No attendance recorded yet | — | — | — | — | — | — | — |"}\n`;
}
