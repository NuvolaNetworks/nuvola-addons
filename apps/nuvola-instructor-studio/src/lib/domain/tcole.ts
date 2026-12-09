import type {
  ComplianceCheckItem,
  ComplianceReport,
  CourseDraft,
  CourseModule,
  DemandGap,
  ExamQuestion,
  ModuleDeliveryMethod,
} from "./types.ts";

export const TCOLE_SUBJECT_AREAS = [
  "State & Federal Legislative Updates",
  "Crisis Intervention & Special Populations",
  "Digital Evidence & Cyber Investigations",
  "Criminal Procedure & Courtroom Testimony",
  "Officer Wellness & Peer Support",
  "Human Trafficking & Interdiction",
  "De-Escalation & Patrol Tactics",
  "Supervision & Ethics",
] as const;

const MEASURABLE_BLOOM_VERBS = [
  "identify",
  "analyze",
  "apply",
  "evaluate",
  "demonstrate",
  "differentiate",
  "articulate",
  "preserve",
  "document",
  "execute",
  "assess",
  "classify",
  "construct",
  "explain",
  "implement",
  "interpret",
  "recognize",
  "verify",
  "compare",
  "outline",
  "formulate",
];

const STATUTE_PATTERN =
  /(Tex\.|TAC|U\.S\.C\.|Art\.|§|Sec\.|Code|Rule|FRE|TRE|POST|TCOLE|HB\s*\d+|SB\s*\d+|C\.F\.R\.)/i;

export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function evaluateTcoleCompliance(input: {
  targetCeHours: number;
  learningObjectives: string[];
  modules: CourseModule[];
  examBank: ExamQuestion[];
  statutoryReferences: string[];
}): ComplianceReport {
  const safeHours = Math.max(1, Number(input.targetCeHours) || 1);
  const requiredMinMinutes = Math.round(safeHours * 50); // TCOLE standard: >= 50 instructional mins / CE hour
  const targetMinutes = Math.round(safeHours * 55);
  const maxAllowedMinutes = Math.round(safeHours * 65);

  const cleanedObjectives = input.learningObjectives
    .map((o) => o.trim())
    .filter((o) => o.length >= 12);

  const measurableObjectives = cleanedObjectives.filter((obj) => {
    const words = obj.toLowerCase().split(/\s+/).slice(0, 6);
    return words.some((w) => MEASURABLE_BLOOM_VERBS.includes(w.replace(/[^a-z]/g, "")));
  });

  const objectivesPassed = cleanedObjectives.length >= 4 && measurableObjectives.length >= 3;
  const objectivesScore = Math.min(
    25,
    Math.round(
      (Math.min(cleanedObjectives.length, 4) / 4) * 15 +
        (Math.min(measurableObjectives.length, 3) / 3) * 10
    )
  );

  const totalModuleMinutes = input.modules.reduce(
    (sum, mod) => sum + (Number.isFinite(mod.durationMinutes) ? Math.max(0, mod.durationMinutes) : 0),
    0
  );
  const hasEnoughModules = input.modules.length >= Math.min(3, Math.max(2, Math.ceil(safeHours)));
  const hourMathPassed =
    hasEnoughModules &&
    totalModuleMinutes >= requiredMinMinutes &&
    totalModuleMinutes <= maxAllowedMinutes;

  let hourMathScore = 0;
  if (totalModuleMinutes > 0) {
    if (hourMathPassed) {
      hourMathScore = 25;
    } else if (totalModuleMinutes >= requiredMinMinutes * 0.8) {
      hourMathScore = 15;
    } else {
      hourMathScore = 8;
    }
  }

  const validQuestions = input.examBank.filter(
    (q) =>
      q.stem.trim().length >= 10 &&
      Array.isArray(q.options) &&
      q.options.length === 4 &&
      q.options.every((opt) => typeof opt === "string" && opt.trim().length > 0) &&
      q.correctIndex >= 0 &&
      q.correctIndex <= 3 &&
      q.rationale.trim().length >= 8
  );
  const coveredModuleIds = new Set(validQuestions.map((q) => q.moduleId).filter(Boolean));
  const requiredQuestions = Math.max(10, Math.min(20, Math.round(safeHours * 5)));
  const minPassingQuestions = 10;
  const quizPassed =
    validQuestions.length >= minPassingQuestions &&
    (input.modules.length <= 1 || coveredModuleIds.size >= Math.min(2, input.modules.length));
  const quizScore = Math.min(
    25,
    Math.round(
      (Math.min(validQuestions.length, minPassingQuestions) / minPassingQuestions) * 20 +
        (coveredModuleIds.size >= Math.min(2, Math.max(1, input.modules.length)) ? 5 : 0)
    )
  );

  const allCitations = new Set<string>();
  for (const ref of input.statutoryReferences) {
    if (ref.trim().length > 0) allCitations.add(ref.trim());
  }
  for (const mod of input.modules) {
    for (const ref of mod.statutoryCitations ?? []) {
      if (ref.trim().length > 0) allCitations.add(ref.trim());
    }
  }
  const formalCitations = Array.from(allCitations).filter((c) => STATUTE_PATTERN.test(c));
  const citationsPassed = allCitations.size >= 2 && formalCitations.length >= 2;
  const citationsScore = Math.min(
    25,
    Math.round((Math.min(formalCitations.length, 2) / 2) * 20 + (allCitations.size >= 3 ? 5 : 0))
  );

  const checks: ComplianceCheckItem[] = [
    {
      key: "learning_objectives",
      label: "Measurable Learning Objectives",
      passed: objectivesPassed,
      score: objectivesScore,
      maxScore: 25,
      detail: objectivesPassed
        ? `${cleanedObjectives.length} objectives (${measurableObjectives.length} with Bloom's action verbs) verified.`
        : `Need >= 4 learning objectives with >= 3 measurable action verbs (currently ${cleanedObjectives.length} total, ${measurableObjectives.length} measurable).`,
    },
    {
      key: "hour_math",
      label: "TCOLE Instructional Hour Math",
      passed: hourMathPassed,
      score: hourMathScore,
      maxScore: 25,
      detail: hourMathPassed
        ? `${totalModuleMinutes} instructional minutes across ${input.modules.length} modules satisfies ${safeHours} CE hr requirement (${requiredMinMinutes}-${maxAllowedMinutes} min window).`
        : `${totalModuleMinutes} mins logged across ${input.modules.length} modules; ${safeHours} CE hrs requires ${requiredMinMinutes}-${maxAllowedMinutes} instructional minutes.`,
    },
    {
      key: "quiz_coverage",
      label: "Exam Bank & Module Coverage",
      passed: quizPassed,
      score: quizScore,
      maxScore: 25,
      detail: quizPassed
        ? `${validQuestions.length} validated 4-option items with rationales across ${coveredModuleIds.size} modules (recommended target: ${requiredQuestions}).`
        : `Need >= ${minPassingQuestions} validated 4-option exam items with rationales spanning course modules (currently ${validQuestions.length}).`,
    },
    {
      key: "statutory_citations",
      label: "Statutory & Policy Citations",
      passed: citationsPassed,
      score: citationsScore,
      maxScore: 25,
      detail: citationsPassed
        ? `${formalCitations.length} verified Texas/POST statutory or code citations anchored to curriculum.`
        : `Need >= 2 formal statutory/administrative citations (e.g., Tex. Occ. Code § 1701.253, 37 TAC § 218.3). Currently ${formalCitations.length}.`,
    },
  ];

  const overallScore = checks.reduce((sum, item) => sum + item.score, 0);
  const readyForSubmission = checks.every((c) => c.passed) && overallScore >= 85;

  return {
    overallScore,
    readyForSubmission,
    checks,
    totalModuleMinutes,
    requiredMinMinutes,
    targetMinutes,
    questionCount: validQuestions.length,
    citationCount: allCitations.size,
  };
}

export interface ScaffoldCourseInput {
  title: string;
  tcoleSubjectArea?: string;
  targetCeHours: number;
  outlineNotes?: string;
  targetAudience?: string;
  statutoryReferences?: string[];
  learningObjectives?: string[];
  sourceDemand?: DemandGap;
  academyId?: string;
  instructorName?: string;
  instructorEmail?: string;
}

function defaultStatutesForSubject(subjectArea: string, topic: string): string[] {
  const lower = `${subjectArea} ${topic}`.toLowerCase();
  if (lower.includes("legislative") || lower.includes("2027") || lower.includes("statute")) {
    return [
      "Tex. Occ. Code § 1701.253 (TCOLE Mandatory Curriculum)",
      "Tex. Code Crim. Proc. Art. 2A.001 (Peace Officer Duties)",
      "Tex. Penal Code Ch. 38 & Ch. 46 (2025–2027 Amendments)",
      "37 TAC § 218.3 (Legislatively Required Continuing Education)",
    ];
  }
  if (lower.includes("alzheimer") || lower.includes("dementia") || lower.includes("silver")) {
    return [
      "Tex. Occ. Code § 1701.253(q) (Alzheimer's & Dementia Training)",
      "Tex. Gov't Code Ch. 411, Subch. M (Texas Silver Alert Network)",
      "Tex. Health & Safety Code Ch. 573 (Emergency Detention Safeguards)",
      "37 TAC § 218.3 (Continuing Education Standards)",
    ];
  }
  if (lower.includes("digital") || lower.includes("evidence") || lower.includes("cyber") || lower.includes("cloud")) {
    return [
      "Tex. Code Crim. Proc. Art. 18.02 & Art. 18B (Electronic Data Warrants)",
      "Tex. Rules of Evidence Rule 901 & Rule 902(13)–(14) (Self-Authentication)",
      "18 U.S.C. § 2703 (Stored Communications Act Preservation)",
      "37 TAC § 218.3 (TCOLE Continuing Education Documentation)",
    ];
  }
  if (lower.includes("courtroom") || lower.includes("testimony") || lower.includes("brady")) {
    return [
      "Tex. Code Crim. Proc. Art. 39.14 (Michael Morton Act Discovery)",
      "Tex. Rules of Evidence Rule 612 & Rule 803(8) (Refreshing Recollection)",
      "Brady v. Maryland, 373 U.S. 83 / Giglio v. United States, 405 U.S. 150",
      "Tex. Occ. Code § 1701.253 (TCOLE Professional Standards)",
    ];
  }
  if (lower.includes("peer") || lower.includes("mental") || lower.includes("trauma") || lower.includes("wellness")) {
    return [
      "Tex. Gov't Code Ch. 614, Subch. K (Law Enforcement Peer Support Confidentiality)",
      "Tex. Occ. Code § 1701.253(j) (Crisis Intervention & Officer Wellness)",
      "37 TAC § 218.3 (TCOLE Continuing Education Requirements)",
      "Texas Law Enforcement Peer Network (TLEPN) Standards",
    ];
  }
  if (lower.includes("trafficking") || lower.includes("cmv") || lower.includes("interdiction")) {
    return [
      "Tex. Penal Code Ch. 20A (Trafficking of Persons)",
      "Tex. Occ. Code § 1701.258 (Human Trafficking Training Mandate)",
      "Tex. Transp. Code Ch. 644 (Commercial Motor Vehicle Enforcement)",
      "37 TAC § 218.3 (TCOLE Continuing Education Standards)",
    ];
  }
  return [
    "Tex. Occ. Code § 1701.253 (TCOLE Training Curriculum Mandate)",
    "Tex. Code Crim. Proc. Art. 2A.051 (Powers & Duties of Peace Officers)",
    "37 TAC § 218.3 (Legislatively Required Continuing Education)",
  ];
}

function buildTimedModules(
  title: string,
  targetCeHours: number,
  statutoryRefs: string[],
  outlineNotes: string
): CourseModule[] {
  const safeHours = Math.max(1, Math.min(8, Math.round(targetCeHours)));
  const totalTargetMinutes = safeHours * 55; // Right in the sweet spot of TCOLE 50-60 min/CE hr
  const moduleCount = Math.min(6, Math.max(3, safeHours + 1));

  const templates: Array<{
    title: string;
    method: ModuleDeliveryMethod;
    weight: number;
    summary: string;
    takeaways: string[];
  }> = [
    {
      title: `Statutory Framework & Operational Mandate for ${title}`,
      method: "statutory_walkthrough",
      weight: 0.24,
      summary: `Breaks down binding Texas/POST statutory mandates, agency liability triggers, and TCOLE compliance expectations governing ${title}.`,
      takeaways: [
        "Map current Texas statutory updates and agency policy boundaries",
        "Identify mandatory documentation steps required on scene",
        "Distinguish statutory duties from discretionary patrol tactics",
      ],
    },
    {
      title: `Field Recognition, Tactical Assessment & Risk Triage`,
      method: "video_lecture",
      weight: 0.24,
      summary: `Guides patrol officers and supervisors through rapid scene indicators, risk cues, and constitutional guardrails during live calls.`,
      takeaways: [
        "Recognize high-risk behavioral and situational indicators early",
        "Apply proportional intervention and scene-stabilization protocols",
        "Coordinate dispatch, backup, and specialty unit handoffs",
      ],
    },
    {
      title: `Case Study Analysis & Common Pitfalls in ${title}`,
      method: "case_study",
      weight: 0.22,
      summary: `Reviews real-world after-action reports, suppression rulings, and supervisor audits highlighting preventable field errors.`,
      takeaways: [
        "Diagnose evidentiary and procedural breakdowns from prior incidents",
        "Correct report-writing omissions before prosecutorial review",
        "Verify chain-of-custody and body-worn camera alignment",
      ],
    },
    {
      title: `Applied Patrol Scenario Drills & Decision Tree`,
      method: "scenario_drill",
      weight: 0.18,
      summary: `Walks learners through branching field scenarios requiring real-time statutory application, communication, and supervisory sign-off.`,
      takeaways: [
        "Execute step-by-step verbal and tactical decision trees under pressure",
        "Articulate probable cause, reasonable suspicion, or welfare basis cleanly",
        "Complete compliant post-incident reporting within shift deadlines",
      ],
    },
    {
      title: `Documentation, Supervisory Audit & Interagency Reporting`,
      method: "statutory_walkthrough",
      weight: 0.12,
      summary: `Covers prosecutor-ready documentation, TCOLE record retention, and interagency coordination checklists.`,
      takeaways: [
        "Verify mandatory fields in RMS reports and supplemental affidavits",
        "Prepare concise testimony notes aligned with BWC timestamps",
        "Route required state notifications and supervisory sign-offs",
      ],
    },
    {
      title: `Capstone Synthesis & Agency Policy Integration`,
      method: "case_study",
      weight: 0.12,
      summary: `Integrates statutory rules, field decision making, and final exam preparation for immediate deployment on shift.`,
      takeaways: [
        "Audit personal patrol workflow against agency general orders",
        "Review high-miss exam concepts and statutory distinctions",
        "Apply field quick-reference checklist on next patrol tour",
      ],
    },
  ];

  const selected = templates.slice(0, moduleCount);
  const weightSum = selected.reduce((sum, item) => sum + item.weight, 0);

  let allocated = 0;
  const modules: CourseModule[] = selected.map((tpl, idx) => {
    const isLast = idx === selected.length - 1;
    const rawMins = isLast
      ? totalTargetMinutes - allocated
      : Math.max(15, Math.round((tpl.weight / weightSum) * totalTargetMinutes));
    allocated += rawMins;

    const modStatutes = [
      statutoryRefs[idx % statutoryRefs.length],
      statutoryRefs[(idx + 1) % statutoryRefs.length],
    ].filter((v, i, arr): v is string => Boolean(v) && arr.indexOf(v) === i);

    const outlineSnippet =
      idx === 1 && outlineNotes.trim().length > 0
        ? ` Incorporates instructor focus: ${outlineNotes.trim().slice(0, 140)}.`
        : "";

    return {
      id: `mod-${idx + 1}`,
      order: idx + 1,
      title: tpl.title,
      durationMinutes: Math.max(15, rawMins),
      deliveryMethod: tpl.method,
      summary: `${tpl.summary}${outlineSnippet}`,
      keyTakeaways: tpl.takeaways,
      statutoryCitations: modStatutes,
    };
  });

  return modules;
}

function buildExamBank(
  title: string,
  modules: CourseModule[],
  objectives: string[],
  statutoryRefs: string[]
): ExamQuestion[] {
  const ref0 = statutoryRefs[0] ?? "Tex. Occ. Code § 1701.253";
  const ref1 = statutoryRefs[1] ?? "37 TAC § 218.3";
  const ref2 = statutoryRefs[2] ?? ref0;

  const mod = (idx: number) => modules[idx % modules.length] ?? modules[0];

  const blueprint: Array<{
    moduleIndex: number;
    objectiveIndex: number;
    stem: string;
    options: [string, string, string, string];
    correctIndex: number;
    rationale: string;
    statutoryRef: string;
  }> = [
    {
      moduleIndex: 0,
      objectiveIndex: 0,
      stem: `Under ${ref0}, what is a Texas peace officer's primary threshold obligation when handling a call governed by "${title}"?`,
      options: [
        "Verify statutory authority, document specific articulable facts, and follow agency general orders",
        "Defer all documentation until the prosecutor issues a formal subpoena",
        "Rely exclusively on dispatch notes without independent scene verification",
        "Waive supervisory notification whenever no physical arrest occurs",
      ],
      correctIndex: 0,
      rationale: `Compliance with ${ref0} requires officers to establish lawful authority on scene and contemporaneously record articulable facts.`,
      statutoryRef: ref0,
    },
    {
      moduleIndex: 0,
      objectiveIndex: 0,
      stem: `Which documentation practice best protects evidentiary integrity and satisfies ${ref1} during post-incident review?`,
      options: [
        "Recording contemporaneous observations, timestamps, and statutory basis in the incident report",
        "Summarizing witness accounts from memory at the end of the patrol cycle",
        "Omitting unsuccessful investigative steps to keep the narrative brief",
        "Storing field notes on a personal mobile device without RMS upload",
      ],
      correctIndex: 0,
      rationale: `Contemporaneous, objective reporting linked to timestamps ensures auditability and courtroom credibility under ${ref1}.`,
      statutoryRef: ref1,
    },
    {
      moduleIndex: 1,
      objectiveIndex: 1,
      stem: `During initial field assessment in a "${title}" response, which tactical action should occur first once immediate life safety is stabilized?`,
      options: [
        "Conduct structured risk triage, separate involved parties safely, and confirm scene control",
        "Immediately transport all witnesses to headquarters before checking identification",
        "Disable body-worn camera audio while speaking with bystanders",
        "Close the call as civil without verifying statutory reporting triggers",
      ],
      correctIndex: 0,
      rationale: "Stabilizing life safety followed by structured risk triage prevents escalation and preserves critical facts.",
      statutoryRef: ref0,
    },
    {
      moduleIndex: 1,
      objectiveIndex: 1,
      stem: `When field indicators conflict with initial dispatch information, how should a patrol officer proceed?`,
      options: [
        "Re-evaluate based on totality of direct observations and update dispatch/supervisors immediately",
        "Adhere rigidly to the original call-type code regardless of scene findings",
        "Clear the scene once the complainant declines to sign a written statement",
        "Delegate statutory determination to an unsworn bystander",
      ],
      correctIndex: 0,
      rationale: "Reasonable suspicion, probable cause, and welfare decisions must rest on the officer's totality of observed facts.",
      statutoryRef: ref2,
    },
    {
      moduleIndex: 2,
      objectiveIndex: 2,
      stem: `In after-action case reviews for "${title}", what is the most frequent preventable cause of suppression or administrative deficiency?`,
      options: [
        "Incomplete articulation of statutory predicates and broken chain-of-custody or timeline gaps",
        "Requesting a field supervisor to review complex warrant language",
        "Cross-referencing body-worn camera footage before filing a supplemental report",
        "Providing required statutory advisements in plain, audible language",
      ],
      correctIndex: 0,
      rationale: "Courts and TCOLE auditors routinely flag missing statutory predicates and unexplained timeline or custody gaps.",
      statutoryRef: ref1,
    },
    {
      moduleIndex: 2,
      objectiveIndex: 2,
      stem: `What is the appropriate supervisory checkpoint when an officer encounters an ambiguous statutory exception during a live incident?`,
      options: [
        "Consult the on-duty supervisor or duty prosecutor and log the guidance in the case narrative",
        "Proceed by guesswork and amend the offense code later if challenged",
        "Delete preliminary field notes that reflect uncertainty",
        "Transfer the incident to the next shift without written turnover",
      ],
      correctIndex: 0,
      rationale: "Documented supervisory or prosecutorial consultation reduces liability and demonstrates good-faith statutory adherence.",
      statutoryRef: ref2,
    },
    {
      moduleIndex: 3,
      objectiveIndex: 3,
      stem: `In the applied patrol scenario drill, an involved subject displays escalating distress while critical evidence or safety factors remain unresolved. Which response aligns with TCOLE best practice?`,
      options: [
        "Use calm, clear verbal de-escalation while maintaining tactical positioning and securing scene integrity",
        "Issue rapid overlapping commands from multiple officers simultaneously",
        "Abandon scene preservation to expedite clearing the call queue",
        "Bypass required statutory notifications to avoid paperwork delays",
      ],
      correctIndex: 0,
      rationale: "Single-voice de-escalation paired with sound positioning preserves both physical safety and evidentiary quality.",
      statutoryRef: ref0,
    },
    {
      moduleIndex: 3,
      objectiveIndex: 3,
      stem: `Which element must be explicitly articulated in the officer's narrative to withstand defense cross-examination and supervisory audit?`,
      options: [
        "Objective sensory facts observed by the officer tied directly to each statutory element",
        "Conclusory legal labels without supporting behavioral descriptions",
        "Speculation about the subject's unstated motives",
        "Boilerplate language copied verbatim from an unrelated prior arrest",
      ],
      correctIndex: 0,
      rationale: "Objective, individualized sensory facts — not boilerplate conclusions — establish constitutional sufficiency.",
      statutoryRef: ref1,
    },
    {
      moduleIndex: 0,
      objectiveIndex: Math.min(3, Math.max(0, objectives.length - 1)),
      stem: `How does "${title}" satisfy continuing education credit accountability under Texas TCOLE rules (${ref1})?`,
      options: [
        "Through measurable objectives, verified instructional hour pacing, and documented assessment mastery",
        "By informal roll-call discussion with no attendance log or exam verification",
        "By self-attesting completion without completing timed curriculum modules",
        "By substituting unrelated tactical qualifications for statutory instruction",
      ],
      correctIndex: 0,
      rationale: `TCOLE 37 TAC § 218.3 and Nuvola review standards mandate measurable objectives, >=50 instructional minutes per CE hour, and assessment mastery.`,
      statutoryRef: ref1,
    },
    {
      moduleIndex: 2,
      objectiveIndex: Math.min(3, Math.max(0, objectives.length - 1)),
      stem: `Before submitting a case packet or interagency referral arising from "${title}", what final verification step should the responding officer complete?`,
      options: [
        "Audit statutory citations, BWC metadata tags, witness contact accuracy, and mandatory notifications",
        "Archive raw evidence locally and wait for court discovery requests",
        "Remove exculpatory or mitigating observations from the supplemental report",
        "Close the RMS record prior to supervisor approval",
      ],
      correctIndex: 0,
      rationale: "A pre-submission audit ensures complete, unbiased, Brady/Michael Morton-compliant case files and clean interagency handoffs.",
      statutoryRef: ref2,
    },
  ];

  return blueprint.map((item, index) => {
    const targetMod = mod(item.moduleIndex);
    return {
      id: `q-${index + 1}`,
      number: index + 1,
      moduleId: targetMod.id,
      stem: item.stem,
      options: item.options,
      correctIndex: item.correctIndex,
      rationale: item.rationale,
      statutoryRef: item.statutoryRef,
      objectiveIndex: item.objectiveIndex,
    };
  });
}

export function estimatePoolMonthlyUsd(targetCeHours: number, demandScore = 85): number {
  const safeHours = Math.max(1, Math.min(8, Number(targetCeHours) || 2));
  const scoreMultiplier = Math.max(0.65, Math.min(1.4, demandScore / 85));
  return Math.round((380 + safeHours * 185) * scoreMultiplier / 10) * 10;
}

export function scaffoldTcoleCourse(input: ScaffoldCourseInput): Omit<CourseDraft, "id" | "createdAt" | "updatedAt"> {
  const title = input.title.trim() || "TCOLE Patrol Continuing Education Course";
  const subjectArea =
    input.tcoleSubjectArea?.trim() ||
    input.sourceDemand?.tcoleSubjectArea ||
    "State & Federal Legislative Updates";
  const targetCeHours = Math.max(1, Math.min(8, Number(input.targetCeHours) || 2));
  const targetAudience =
    input.targetAudience?.trim() ||
    input.sourceDemand?.targetAudience ||
    "Texas Peace Officers, Patrol Supervisors & Field Training Officers";
  const outlineNotes = input.outlineNotes?.trim() || "";

  const statutoryReferences =
    input.statutoryReferences && input.statutoryReferences.length >= 2
      ? input.statutoryReferences
      : input.sourceDemand?.statutoryHooks && input.sourceDemand.statutoryHooks.length >= 2
        ? [...input.sourceDemand.statutoryHooks]
        : defaultStatutesForSubject(subjectArea, title);

  const learningObjectives =
    input.learningObjectives && input.learningObjectives.length >= 4
      ? input.learningObjectives
      : input.sourceDemand?.suggestedObjectives && input.sourceDemand.suggestedObjectives.length >= 4
        ? [...input.sourceDemand.suggestedObjectives]
        : [
            `Identify key Texas and federal statutory mandates governing ${title} under current TCOLE guidelines.`,
            `Analyze field indicators, constitutional boundaries, and risk escalation factors during patrol encounters.`,
            `Apply structured decision trees and de-escalation or evidence-preservation protocols in realistic scenarios.`,
            `Document articulable facts, statutory elements, and supervisory notifications to meet prosecutorial and TCOLE audit standards.`,
          ];

  const modules = buildTimedModules(title, targetCeHours, statutoryReferences, outlineNotes);
  const examBank = buildExamBank(title, modules, learningObjectives, statutoryReferences);

  const compliance = evaluateTcoleCompliance({
    targetCeHours,
    learningObjectives,
    modules,
    examBank,
    statutoryReferences,
  });

  const estimatedMonthlyPoolUsd =
    input.sourceDemand?.estimatedMonthlyPoolUsd ?? estimatePoolMonthlyUsd(targetCeHours, 84);
  const reviewBountyUsd = input.sourceDemand?.reviewBountyUsd ?? (targetCeHours >= 4 ? 350 : 200);

  return {
    slug: slugifyTitle(title),
    academyId: input.academyId?.trim() || "classen-academy",
    instructorName: input.instructorName?.trim() || "Sgt. Jordan Ramirez (TCOLE Master Peace Officer)",
    instructorEmail: input.instructorEmail?.trim() || "j.ramirez@nuvolaacademy.com",
    sourceDemandId: input.sourceDemand?.id,
    title,
    tcoleSubjectArea: subjectArea,
    tcoleCourseCodeHint: input.sourceDemand?.tcoleCourseCodeHint ?? `TCOLE-CE-${targetCeHours}00`,
    targetCeHours,
    targetAudience,
    outlineNotes:
      outlineNotes ||
      `Structured ${targetCeHours}-hour TCOLE continuing education syllabus engineered for Nuvola Instructor Revenue Pool submission.`,
    statutoryReferences,
    learningObjectives,
    modules,
    examBank,
    compliance,
    status: "draft",
    estimatedMonthlyPoolUsd,
    reviewBountyUsd,
  };
}

export function exportDraftAsMarkdown(draft: CourseDraft): string {
  const lines: string[] = [];
  lines.push(`# ${draft.title}`);
  lines.push("");
  lines.push(`- **Draft ID:** ${draft.id}`);
  lines.push(`- **TCOLE Subject Area:** ${draft.tcoleSubjectArea}`);
  lines.push(`- **TCOLE Code Hint:** ${draft.tcoleCourseCodeHint ?? "TBD"}`);
  lines.push(`- **Target CE Hours:** ${draft.targetCeHours} hrs (${draft.compliance.totalModuleMinutes} instructional minutes)`);
  lines.push(`- **Instructor SME:** ${draft.instructorName} (${draft.instructorEmail})`);
  lines.push(`- **Target Audience:** ${draft.targetAudience}`);
  lines.push(`- **Compliance Readiness:** ${draft.compliance.overallScore}/100 (${draft.compliance.readyForSubmission ? "READY" : "NEEDS ATTENTION"})`);
  lines.push(`- **Status:** ${draft.status}`);
  lines.push("");

  lines.push("## Statutory & Policy Citations");
  for (const ref of draft.statutoryReferences) {
    lines.push(`- ${ref}`);
  }
  lines.push("");

  lines.push("## Measurable Learning Objectives");
  draft.learningObjectives.forEach((obj, idx) => {
    lines.push(`${idx + 1}. ${obj}`);
  });
  lines.push("");

  lines.push("## Timed Module Breakdown");
  for (const mod of draft.modules) {
    lines.push(`### Module ${mod.order}: ${mod.title} (${mod.durationMinutes} min · ${mod.deliveryMethod})`);
    lines.push(mod.summary);
    lines.push("");
    lines.push("**Key Takeaways:**");
    for (const tk of mod.keyTakeaways) {
      lines.push(`- ${tk}`);
    }
    if (mod.statutoryCitations.length > 0) {
      lines.push(`**Citations:** ${mod.statutoryCitations.join("; ")}`);
    }
    lines.push("");
  }

  lines.push("## TCOLE Assessment Exam Bank (10-Question Minimum)");
  for (const q of draft.examBank) {
    lines.push(`**Q${q.number}.** ${q.stem}`);
    const letters = ["A", "B", "C", "D"];
    q.options.forEach((opt, i) => {
      const marker = i === q.correctIndex ? " *(Correct)*" : "";
      lines.push(`- ${letters[i]}. ${opt}${marker}`);
    });
    lines.push(`> **Rationale (${q.statutoryRef}):** ${q.rationale}`);
    lines.push("");
  }

  lines.push("## Compliance Verification Summary");
  for (const check of draft.compliance.checks) {
    lines.push(`- [${check.passed ? "x" : " "}] **${check.label}** (${check.score}/${check.maxScore}): ${check.detail}`);
  }
  lines.push("");

  return lines.join("\n");
}
