import type {
  ApprovalRouteId,
  StatePostRule,
  TargetStateCode,
} from "./types.ts";

export const APPROVAL_ROUTE_LABELS: Record<ApprovalRouteId, string> = {
  out_of_state_filing: "Out-of-State Credit Filing",
  agency_head_approval: "Agency-Head / Chief Approval",
  iadlest_ncp: "IADLEST National Certification Program (NCP)",
  direct_post_approval: "Direct State POST Board Approval",
};

export const STATE_POST_RULES: Record<TargetStateCode, StatePostRule> = {
  MO: {
    code: "MO",
    name: "Missouri",
    postAuthority: "Missouri POST Program (Department of Public Safety)",
    portalUrl: "https://dps.mo.gov/dir/programs/post/",
    submissionEmail: "post@dps.mo.gov",
    requiredHours: 24,
    cycleLabel: "24 hrs / annual reporting period",
    acceptedRoutes: [
      "out_of_state_filing",
      "iadlest_ncp",
      "direct_post_approval",
    ],
    preferredRoute: "out_of_state_filing",
    acceptsIadlestNcp: true,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: true,
    turnaroundDays: "10–15 business days",
    lateralNote:
      "Missouri POST accepts out-of-state CLEE credit via Individual CLEE Credit Request with syllabus, instructor bio, and completion certificate; IADLEST NCP courses receive expedited review.",
    mandatoryTopics: [
      {
        id: "mo-legal",
        label: "Legal Studies (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["legal", "constitutional-law", "search-seizure"],
        recommendedNuvolaCourse: "TCOLE #2107 Constitutional Law & Search/Seizure Update",
      },
      {
        id: "mo-racial-profiling",
        label: "Racial Profiling / Implicit Bias (min 1 hr)",
        requiredHours: 1,
        acceptedTags: ["bias", "cultural-diversity", "racial-profiling"],
        recommendedNuvolaCourse: "TCOLE #3939 Cultural Diversity & Implicit Bias",
      },
      {
        id: "mo-deescalation",
        label: "De-Escalation & Mental Health (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["de-escalation", "mental-health", "crisis-intervention"],
        recommendedNuvolaCourse: "TCOLE #1849 Crisis Intervention & De-Escalation",
      },
      {
        id: "mo-officer-wellness",
        label: "Officer Well-Being & Interpersonal (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["wellness", "interpersonal", "duty-to-intervene"],
        recommendedNuvolaCourse: "TCOLE #3722 Officer Wellness & Peer Support",
      },
    ],
  },
  OK: {
    code: "OK",
    name: "Oklahoma",
    postAuthority: "Oklahoma CLEET (Council on Law Enforcement Education & Training)",
    portalUrl: "https://oklahoma.gov/cleet.html",
    submissionEmail: "cecredits@cleet.state.ok.us",
    requiredHours: 25,
    cycleLabel: "25 hrs / calendar year (incl. 2 hrs mental health)",
    acceptedRoutes: [
      "out_of_state_filing",
      "agency_head_approval",
      "iadlest_ncp",
    ],
    preferredRoute: "out_of_state_filing",
    acceptsIadlestNcp: true,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: true,
    turnaroundDays: "7–14 business days",
    lateralNote:
      "CLEET accepts Texas TCOLE & IADLEST NCP courses when submitted with a CLEET Out-of-State Continuing Education Request and agency training officer endorsement.",
    mandatoryTopics: [
      {
        id: "ok-mental-health",
        label: "Mental Health Training (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["mental-health", "crisis-intervention", "de-escalation"],
        recommendedNuvolaCourse: "TCOLE #1849 Crisis Intervention & De-Escalation",
      },
      {
        id: "ok-legal",
        label: "Legal & Constitutional Update (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["legal", "constitutional-law", "search-seizure"],
        recommendedNuvolaCourse: "TCOLE #2107 Constitutional Law & Search/Seizure Update",
      },
      {
        id: "ok-ethics",
        label: "Duty to Intervene & Ethics (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["duty-to-intervene", "ethics", "interpersonal"],
        recommendedNuvolaCourse: "TCOLE #4064 Civilian Interaction & Duty to Intervene",
      },
    ],
  },
  AR: {
    code: "AR",
    name: "Arkansas",
    postAuthority: "Arkansas CLEST (Commission on Law Enforcement Standards & Training)",
    portalUrl: "https://www.dps.arkansas.gov/law-enforcement/clest/",
    submissionEmail: "clest.training@dps.arkansas.gov",
    requiredHours: 24,
    cycleLabel: "24 hrs / annual cycle",
    acceptedRoutes: [
      "agency_head_approval",
      "out_of_state_filing",
      "iadlest_ncp",
    ],
    preferredRoute: "agency_head_approval",
    acceptsIadlestNcp: true,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: true,
    turnaroundDays: "10 business days",
    lateralNote:
      "Arkansas CLEST relies heavily on the employing agency's training coordinator and Chief/Sheriff signature to record out-of-state accredited CE courses in ACADIS.",
    mandatoryTopics: [
      {
        id: "ar-racial-profiling",
        label: "Racial Profiling (min 1 hr)",
        requiredHours: 1,
        acceptedTags: ["racial-profiling", "cultural-diversity", "bias"],
        recommendedNuvolaCourse: "TCOLE #3939 Cultural Diversity & Implicit Bias",
      },
      {
        id: "ar-duty-intervene",
        label: "Duty to Intervene & Use of Force (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["duty-to-intervene", "use-of-force", "de-escalation"],
        recommendedNuvolaCourse: "TCOLE #4064 Civilian Interaction & Duty to Intervene",
      },
      {
        id: "ar-firearms",
        label: "Firearms Qualification & Tactical Proficiency (min 4 hrs)",
        requiredHours: 4,
        acceptedTags: ["firearms", "tactics", "use-of-force"],
        recommendedNuvolaCourse: "Nuvola Range & Tactical Decision-Making Module (Agency Live-Fire Paired)",
      },
    ],
  },
  LA: {
    code: "LA",
    name: "Louisiana",
    postAuthority: "Louisiana POST Council (Commission on Law Enforcement)",
    portalUrl: "https://lcle.la.gov/programs/post/",
    submissionEmail: "posttraining@lcle.la.gov",
    requiredHours: 20,
    cycleLabel: "20 hrs / annual cycle",
    acceptedRoutes: ["out_of_state_filing", "agency_head_approval"],
    preferredRoute: "out_of_state_filing",
    acceptsIadlestNcp: false,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: true,
    turnaroundDays: "14–21 business days",
    lateralNote:
      "Louisiana POST requires agency training officer verification plus course syllabus and hour breakdown for out-of-state online continuing education credit.",
    mandatoryTopics: [
      {
        id: "la-legal",
        label: "Legal / Search & Seizure (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["legal", "constitutional-law", "search-seizure"],
        recommendedNuvolaCourse: "TCOLE #2107 Constitutional Law & Search/Seizure Update",
      },
      {
        id: "la-mental-health",
        label: "Mental Health & Crisis Response (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["mental-health", "crisis-intervention", "de-escalation"],
        recommendedNuvolaCourse: "TCOLE #1849 Crisis Intervention & De-Escalation",
      },
      {
        id: "la-human-trafficking",
        label: "Human Trafficking Awareness (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["human-trafficking", "investigations"],
        recommendedNuvolaCourse: "TCOLE #3270 Human Trafficking Advanced",
      },
    ],
  },
  NM: {
    code: "NM",
    name: "New Mexico",
    postAuthority: "New Mexico Law Enforcement Academy (NMLEA / DPS)",
    portalUrl: "https://www.lea.nm.gov/",
    submissionEmail: "lea.accreditation@dps.nm.gov",
    requiredHours: 40,
    cycleLabel: "40 hrs / 2-year biennial cycle",
    acceptedRoutes: [
      "out_of_state_filing",
      "iadlest_ncp",
      "direct_post_approval",
    ],
    preferredRoute: "iadlest_ncp",
    acceptsIadlestNcp: true,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: true,
    turnaroundDays: "15 business days",
    lateralNote:
      "NMLEA recognizes IADLEST NCP certified courses directly and accepts TCOLE syllabi for lateral officers completing biennial 40-hour in-service mandates.",
    mandatoryTopics: [
      {
        id: "nm-legal",
        label: "Legal Update & Constitutional Law (min 4 hrs)",
        requiredHours: 4,
        acceptedTags: ["legal", "constitutional-law", "search-seizure"],
        recommendedNuvolaCourse: "TCOLE #2107 Constitutional Law & Search/Seizure Update",
      },
      {
        id: "nm-bias",
        label: "Ensuring Child Safety / Bias-Free Policing (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["bias", "cultural-diversity", "racial-profiling"],
        recommendedNuvolaCourse: "TCOLE #3939 Cultural Diversity & Implicit Bias",
      },
      {
        id: "nm-crisis",
        label: "Crisis Intervention & Mental Illness (min 4 hrs)",
        requiredHours: 4,
        acceptedTags: ["mental-health", "crisis-intervention", "de-escalation"],
        recommendedNuvolaCourse: "TCOLE #1849 Crisis Intervention & De-Escalation",
      },
      {
        id: "nm-domestic-violence",
        label: "Domestic Violence & Victim Protection (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["domestic-violence", "human-trafficking"],
        recommendedNuvolaCourse: "Nuvola Domestic Violence & Lethality Assessment (4 hrs)",
      },
    ],
  },
  CO: {
    code: "CO",
    name: "Colorado",
    postAuthority: "Colorado POST Board (Office of the Attorney General)",
    portalUrl: "https://post.colorado.gov/",
    submissionEmail: "post@coag.gov",
    requiredHours: 24,
    cycleLabel: "24 hrs / annual cycle (12 hrs perishable skills)",
    acceptedRoutes: [
      "agency_head_approval",
      "out_of_state_filing",
      "iadlest_ncp",
    ],
    preferredRoute: "agency_head_approval",
    acceptsIadlestNcp: true,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: false,
    turnaroundDays: "5–10 business days",
    lateralNote:
      "Colorado POST delegates non-perishable annual CE approval to the employing Colorado agency Chief/Sheriff; IADLEST NCP certificates streamline audit verification.",
    mandatoryTopics: [
      {
        id: "co-bias",
        label: "Anti-Bias & Community Policing (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["bias", "cultural-diversity", "racial-profiling"],
        recommendedNuvolaCourse: "TCOLE #3939 Cultural Diversity & Implicit Bias",
      },
      {
        id: "co-deescalation",
        label: "De-Escalation & Duty to Intervene (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["de-escalation", "duty-to-intervene", "crisis-intervention"],
        recommendedNuvolaCourse: "TCOLE #4064 Civilian Interaction & Duty to Intervene",
      },
      {
        id: "co-perishable",
        label: "Perishable Skills (Arrest Control / Driving / Firearms - 12 hrs)",
        requiredHours: 12,
        acceptedTags: ["firearms", "evoc", "tactics", "perishable-skills"],
        recommendedNuvolaCourse: "Agency-Delivered Colorado Perishable Skills Practicum (12 hrs)",
      },
    ],
  },
  FL: {
    code: "FL",
    name: "Florida",
    postAuthority: "Florida FDLE / CJSTC (Criminal Justice Standards & Training Commission)",
    portalUrl: "https://www.fdle.state.fl.us/CJSTC/",
    submissionEmail: "cjstc.training@fdle.state.fl.us",
    requiredHours: 40,
    cycleLabel: "40 hrs / 4-year mandatory retraining cycle",
    acceptedRoutes: ["agency_head_approval", "direct_post_approval"],
    preferredRoute: "agency_head_approval",
    acceptsIadlestNcp: false,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: true,
    turnaroundDays: "15–20 business days",
    lateralNote:
      "Florida CJSTC requires employing Florida agency ATMS entry for mandatory retraining credit, backed by complete course syllabus and completion certificates.",
    mandatoryTopics: [
      {
        id: "fl-human-trafficking",
        label: "Human Trafficking (Mandatory Retraining)",
        requiredHours: 2,
        acceptedTags: ["human-trafficking"],
        recommendedNuvolaCourse: "TCOLE #3270 Human Trafficking Advanced",
      },
      {
        id: "fl-bias",
        label: "Discriminatory Profiling & Professional Traffic Stops",
        requiredHours: 2,
        acceptedTags: ["bias", "racial-profiling", "cultural-diversity"],
        recommendedNuvolaCourse: "TCOLE #3939 Cultural Diversity & Implicit Bias",
      },
      {
        id: "fl-domestic-violence",
        label: "Domestic Violence Retraining (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["domestic-violence"],
        recommendedNuvolaCourse: "Nuvola Domestic Violence & Lethality Assessment (4 hrs)",
      },
      {
        id: "fl-legal",
        label: "Use of Force & Constitutional Law (min 4 hrs)",
        requiredHours: 4,
        acceptedTags: ["legal", "constitutional-law", "use-of-force"],
        recommendedNuvolaCourse: "TCOLE #2107 Constitutional Law & Search/Seizure Update",
      },
    ],
  },
  GA: {
    code: "GA",
    name: "Georgia",
    postAuthority: "Georgia POST Council",
    portalUrl: "https://gapost.org/",
    submissionEmail: "training@gapost.org",
    requiredHours: 20,
    cycleLabel: "20 hrs / annual cycle",
    acceptedRoutes: [
      "out_of_state_filing",
      "iadlest_ncp",
      "direct_post_approval",
    ],
    preferredRoute: "iadlest_ncp",
    acceptsIadlestNcp: true,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: true,
    turnaroundDays: "10–15 business days",
    lateralNote:
      "Georgia POST accepts IADLEST NCP online courses and out-of-state POST-certified courses via External Training Credit Petition in the Georgia POST Data Gateway.",
    mandatoryTopics: [
      {
        id: "ga-deescalation",
        label: "De-Escalation Training (min 1 hr)",
        requiredHours: 1,
        acceptedTags: ["de-escalation", "crisis-intervention"],
        recommendedNuvolaCourse: "TCOLE #1849 Crisis Intervention & De-Escalation",
      },
      {
        id: "ga-community",
        label: "Community Policing / Cultural Diversity (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["cultural-diversity", "bias", "interpersonal"],
        recommendedNuvolaCourse: "TCOLE #3939 Cultural Diversity & Implicit Bias",
      },
      {
        id: "ga-use-of-force",
        label: "Use of Force & Legal Update (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["use-of-force", "legal", "constitutional-law"],
        recommendedNuvolaCourse: "TCOLE #2107 Constitutional Law & Search/Seizure Update",
      },
    ],
  },
  TN: {
    code: "TN",
    name: "Tennessee",
    postAuthority: "Tennessee POST Commission",
    portalUrl: "https://www.tn.gov/commerce/post.html",
    submissionEmail: "post.commission@tn.gov",
    requiredHours: 40,
    cycleLabel: "40 hrs / annual in-service cycle",
    acceptedRoutes: [
      "out_of_state_filing",
      "agency_head_approval",
      "iadlest_ncp",
    ],
    preferredRoute: "out_of_state_filing",
    acceptsIadlestNcp: true,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: true,
    turnaroundDays: "14 business days",
    lateralNote:
      "Tennessee POST accepts accredited out-of-state courses toward the 40-hour annual in-service requirement when paired with agency training roster sign-off and syllabus crosswalk.",
    mandatoryTopics: [
      {
        id: "tn-mental-illness",
        label: "Mental Illness & De-Escalation (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["mental-health", "crisis-intervention", "de-escalation"],
        recommendedNuvolaCourse: "TCOLE #1849 Crisis Intervention & De-Escalation",
      },
      {
        id: "tn-evoc",
        label: "Emergency Vehicle Operations (EVOC - min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["evoc", "driving"],
        recommendedNuvolaCourse: "Nuvola Emergency Vehicle Operations & Pursuit Policy (2 hrs)",
      },
      {
        id: "tn-child-abuse",
        label: "Child Sexual Abuse & Human Trafficking (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["human-trafficking", "child-safety"],
        recommendedNuvolaCourse: "TCOLE #3270 Human Trafficking Advanced",
      },
    ],
  },
  AZ: {
    code: "AZ",
    name: "Arizona",
    postAuthority: "Arizona AZPOST (Peace Officer Standards & Training Board)",
    portalUrl: "https://post.az.gov/",
    submissionEmail: "compliance@azpost.gov",
    requiredHours: 8,
    cycleLabel: "8 hrs / annual continuing + 8 hrs / 3-yr proficiency",
    acceptedRoutes: [
      "agency_head_approval",
      "iadlest_ncp",
      "out_of_state_filing",
    ],
    preferredRoute: "agency_head_approval",
    acceptsIadlestNcp: true,
    requiresAgencyChiefSignature: true,
    requiresCourseSyllabus: false,
    turnaroundDays: "5–7 business days",
    lateralNote:
      "AZPOST empowers agency training administrators to approve IADLEST NCP and out-of-state POST courses toward the 8-hour annual continuing training threshold.",
    mandatoryTopics: [
      {
        id: "az-legal",
        label: "Constitutional & Legal Standards (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["legal", "constitutional-law", "search-seizure"],
        recommendedNuvolaCourse: "TCOLE #2107 Constitutional Law & Search/Seizure Update",
      },
      {
        id: "az-wellness",
        label: "Officer Wellness & Crisis Response (min 2 hrs)",
        requiredHours: 2,
        acceptedTags: ["wellness", "mental-health", "de-escalation"],
        recommendedNuvolaCourse: "TCOLE #3722 Officer Wellness & Peer Support",
      },
    ],
  },
};

export const SUPPORTED_STATE_CODES = Object.keys(
  STATE_POST_RULES
) as TargetStateCode[];

export function isValidTargetState(value: string): value is TargetStateCode {
  return value.toUpperCase() in STATE_POST_RULES;
}

export function getStateRule(stateCode: string): StatePostRule {
  const normalized = stateCode.toUpperCase() as TargetStateCode;
  const rule = STATE_POST_RULES[normalized];
  if (!rule) {
    throw new Error(
      `Unsupported target state "${stateCode}". Supported states: ${SUPPORTED_STATE_CODES.join(", ")}.`
    );
  }
  return rule;
}
