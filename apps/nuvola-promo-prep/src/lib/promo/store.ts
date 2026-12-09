import { createHash, randomUUID } from "node:crypto";
import {
  ORAL_BOARD_SCENARIOS,
  PROMO_DOMAINS,
  PROMO_QUESTIONS,
  getRankTrackMeta,
  isValidPromoDomain,
  isValidRankTrack,
} from "./catalog.ts";
import type {
  OralBoardScenario,
  PromoDomain,
  PromoQuestion,
  RankTrack,
} from "./catalog.ts";

export interface DomainReadiness {
  domain: PromoDomain;
  label: string;
  shortLabel: string;
  statuteScope: string;
  score: number; // 0-100
  attempts: number;
  delta: number; // recent change
  status: "exam_ready" | "competitive" | "needs_drill";
  weakestCitation: string;
}

export interface ExamAttemptRecord {
  id: string;
  officerKey: string;
  rankTrack: RankTrack;
  scorePercent: number;
  correctCount: number;
  totalCount: number;
  elapsedSeconds: number;
  domainScores: Partial<Record<PromoDomain, number>>;
  source: "web_quiz" | "mcp_agent" | "oral_board";
  createdAt: string;
}

export interface OralBoardDrillRecord {
  id: string;
  scenarioId: string;
  scenarioTitle: string;
  rankTrack: RankTrack;
  scorePercent: number;
  checkedRubricIds: string[];
  selfNotes: string;
  createdAt: string;
}

export interface ApprovalQueueItem {
  id: string;
  actionType:
    | "agency_readiness_digest"
    | "remediation_assignment"
    | "oral_board_review_request"
    | "roster_export";
  title: string;
  summary: string;
  requestedBy: string;
  targetAgency: string;
  riskLevel: "medium" | "high";
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  receiptHash?: string;
}

export interface AuditReceipt {
  id: string;
  action: string;
  actor: string;
  target: string;
  outcome: "approved" | "rejected" | "recorded" | "mcp_call";
  hash: string;
  timestamp: string;
  details: string;
}

export interface OfficerProfile {
  officerKey: string;
  officerName: string;
  badgeNumber: string;
  academyName: string;
  defaultTrack: RankTrack;
  domainScores: Record<PromoDomain, { score: number; attempts: number; delta: number; weakestCitation: string }>;
  recentAttempts: ExamAttemptRecord[];
  oralBoardDrills: OralBoardDrillRecord[];
  streakDays: number;
}

export interface PromoReadinessReport {
  officerKey: string;
  officerName: string;
  badgeNumber: string;
  academyName: string;
  rankTrack: RankTrack;
  rankLabel: string;
  overallReadiness: number;
  cutScore: number;
  competitiveScore: number;
  readinessBand: "Competitive (Top Quartile)" | "Passing — Push for Cut-Score Buffer" | "Remediation Focus Needed";
  streakDays: number;
  totalAttempts: number;
  domains: DomainReadiness[];
  weakestDomain: DomainReadiness;
  nextStudyFocus: string;
  recentAttempts: ExamAttemptRecord[];
  oralBoardDrills: OralBoardDrillRecord[];
}

export interface SanitizedQuizQuestion {
  id: string;
  rankTrack: RankTrack;
  domain: PromoDomain;
  domainLabel: string;
  difficulty: PromoQuestion["difficulty"];
  citation: string;
  prompt: string;
  choices: [string, string, string, string];
  estimatedSeconds: number;
}

export interface GeneratedMockQuiz {
  quizId: string;
  rankTrack: RankTrack;
  rankLabel: string;
  domainFilter: PromoDomain | "all";
  timeLimitSeconds: number;
  questionCount: number;
  questions: SanitizedQuizQuestion[];
  generatedAt: string;
}

export interface GradedQuestionResult {
  questionId: string;
  domain: PromoDomain;
  domainLabel: string;
  citation: string;
  prompt: string;
  choices: [string, string, string, string];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  rationale: string;
}

export interface QuizGradeResult {
  attemptId: string;
  rankTrack: RankTrack;
  scorePercent: number;
  correctCount: number;
  totalCount: number;
  passedCutScore: boolean;
  isCompetitive: boolean;
  elapsedSeconds: number;
  domainSummary: Array<{
    domain: PromoDomain;
    label: string;
    correct: number;
    total: number;
    scorePercent: number;
  }>;
  results: GradedQuestionResult[];
  updatedReadiness: PromoReadinessReport;
  nextStudyFocus: string;
}

export const DEMO_OFFICER_KEY = "demo-officer";

const DOMAIN_WEAKEST_DEFAULT: Record<PromoDomain, string> = {
  texas_penal_code: "Texas Penal Code § 38.04(b)(2)(A)",
  code_of_criminal_procedure: "Texas CCP Art. 14.03(a)(4) & Art. 18.01(c)",
  constitutional_law: "Arizona v. Gant (2009) & Riley v. California (2014)",
  supervision_leadership: "TX Gov't Code Ch. 614 Subchapter B & Garrity",
  use_of_force: "Texas PC § 9.51(c) & CCP Art. 2.1387 Duty to Intervene",
};

interface PromoStoreState {
  profiles: Map<string, OfficerProfile>;
  approvals: ApprovalQueueItem[];
  receipts: AuditReceipt[];
}

function sha256Short(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 16);
}

function clampScore(val: number): number {
  return Math.max(20, Math.min(100, Math.round(val)));
}

function createInitialStoreState(): PromoStoreState {
  const profiles = new Map<string, OfficerProfile>();

  const demoProfile: OfficerProfile = {
    officerKey: DEMO_OFFICER_KEY,
    officerName: "Ofc. Marcus Vance",
    badgeNumber: "#4418",
    academyName: "Classen-Buck Regional Training Academy",
    defaultTrack: "sergeant",
    streakDays: 9,
    domainScores: {
      texas_penal_code: {
        score: 86,
        attempts: 14,
        delta: 4,
        weakestCitation: "Texas Penal Code § 30.02(c)(2) Habitation Enhancements",
      },
      code_of_criminal_procedure: {
        score: 74,
        attempts: 11,
        delta: -2,
        weakestCitation: "Texas CCP Art. 18.01(c) Evidentiary Search Warrants",
      },
      constitutional_law: {
        score: 81,
        attempts: 12,
        delta: 3,
        weakestCitation: "Arizona v. Gant (2009) Vehicle Search Incident to Arrest",
      },
      supervision_leadership: {
        score: 79,
        attempts: 9,
        delta: 5,
        weakestCitation: "TX Gov't Code §§ 614.022–614.023 Written Complaint Rules",
      },
      use_of_force: {
        score: 88,
        attempts: 10,
        delta: 6,
        weakestCitation: "Texas CCP Art. 2.1387 Duty to Intervene & Report",
      },
    },
    recentAttempts: [
      {
        id: "att-seed-01",
        officerKey: DEMO_OFFICER_KEY,
        rankTrack: "sergeant",
        scorePercent: 80,
        correctCount: 4,
        totalCount: 5,
        elapsedSeconds: 312,
        domainScores: {
          texas_penal_code: 100,
          code_of_criminal_procedure: 60,
          constitutional_law: 80,
          supervision_leadership: 80,
          use_of_force: 100,
        },
        source: "web_quiz",
        createdAt: "2026-12-08T15:40:00Z",
      },
      {
        id: "att-seed-02",
        officerKey: DEMO_OFFICER_KEY,
        rankTrack: "sergeant",
        scorePercent: 85,
        correctCount: 17,
        totalCount: 20,
        elapsedSeconds: 1190,
        domainScores: {
          texas_penal_code: 90,
          code_of_criminal_procedure: 75,
          constitutional_law: 85,
          supervision_leadership: 80,
          use_of_force: 95,
        },
        source: "web_quiz",
        createdAt: "2026-12-06T19:15:00Z",
      },
    ],
    oralBoardDrills: [
      {
        id: "ob-rec-01",
        scenarioId: "ob-sgt-02",
        scenarioTitle: "BWC Failure & Suspected Excessive Force Report",
        rankTrack: "sergeant",
        scorePercent: 80,
        checkedRubricIds: ["ob-sgt-02-cmd", "ob-sgt-02-saf", "ob-sgt-02-deesc", "ob-sgt-02-doc"],
        selfNotes: "Remember to explicitly cite TX Gov't Code Ch. 614 and Fourth Amendment cell-phone seizure limits.",
        createdAt: "2026-12-07T21:10:00Z",
      },
    ],
  };

  profiles.set(DEMO_OFFICER_KEY, demoProfile);

  const approvals: ApprovalQueueItem[] = [
    {
      id: "apr-101",
      actionType: "agency_readiness_digest",
      title: "Publish Weekly Sergeant Cohort Readiness Digest",
      summary:
        "Send aggregate 5-domain promotional readiness breakdown for 42 Classen-Buck Sergeant candidates to Training Coordinator Capt. D. Morales (zero individual PII unless officer opted in).",
      requestedBy: "AMOS Promo Coach Agent",
      targetAgency: "Classen-Buck Regional Training Academy",
      riskLevel: "medium",
      status: "pending",
      createdAt: "2026-12-09T14:20:00Z",
    },
    {
      id: "apr-102",
      actionType: "remediation_assignment",
      title: "Assign CCP Art. 18.01 Evidentiary Warrant Remediation Pack",
      summary:
        "Cohort average in Code of Criminal Procedure dipped to 74% (below 80% promotional target). Queue a 15-minute mandatory refresher drill inside Nuvola Academy.",
      requestedBy: "AMOS Promo Coach Agent",
      targetAgency: "Lubbock PD / CLEAT Promo Cohort",
      riskLevel: "high",
      status: "pending",
      createdAt: "2026-12-09T16:05:00Z",
    },
    {
      id: "apr-100",
      actionType: "roster_export",
      title: "Export TCOLE Proficiency Study Completion Ledger",
      summary:
        "Generated signed 80/20 Nuvola add-on participation summary for AACOG quarterly training audit.",
      requestedBy: "AMOS Promo Coach Agent",
      targetAgency: "AACOG Law Enforcement Academy",
      riskLevel: "medium",
      status: "approved",
      createdAt: "2026-12-08T11:00:00Z",
      resolvedAt: "2026-12-08T11:18:00Z",
      resolvedBy: "Sgt. R. Delgado (Training Admin)",
      receiptHash: sha256Short("apr-100:approved:2026-12-08T11:18:00Z"),
    },
  ];

  const receipts: AuditReceipt[] = [
    {
      id: "rcpt-9001",
      action: "roster_export",
      actor: "Sgt. R. Delgado (Training Admin)",
      target: "AACOG Law Enforcement Academy",
      outcome: "approved",
      hash: sha256Short("apr-100:approved:2026-12-08T11:18:00Z"),
      timestamp: "2026-12-08T11:18:00Z",
      details: "Approved quarterly TCOLE promotional study completion export with Nuvola 80/20 payout verification.",
    },
    {
      id: "rcpt-9002",
      action: "quiz_attempt_recorded",
      actor: "Ofc. Marcus Vance (#4418)",
      target: "Sergeant Track — Timed Statutory Drill",
      outcome: "recorded",
      hash: sha256Short("att-seed-01:80:2026-12-08T15:40:00Z"),
      timestamp: "2026-12-08T15:40:00Z",
      details: "Scored 80% (4/5). Weakest domain flagged: Code of Criminal Procedure (CCP Art. 14.03 / 18.01).",
    },
  ];

  return { profiles, approvals, receipts };
}

const globalForPromo = globalThis as typeof globalThis & {
  __NUVOLA_PROMO_STORE__?: PromoStoreState;
};

function getStore(): PromoStoreState {
  if (!globalForPromo.__NUVOLA_PROMO_STORE__) {
    globalForPromo.__NUVOLA_PROMO_STORE__ = createInitialStoreState();
  }
  return globalForPromo.__NUVOLA_PROMO_STORE__;
}

export function ensureOfficerProfile(
  officerKey: string,
  meta?: { officerName?: string; academyName?: string; badgeNumber?: string }
): OfficerProfile {
  const store = getStore();
  const existing = store.profiles.get(officerKey);
  if (existing) {
    if (meta?.officerName) existing.officerName = meta.officerName;
    if (meta?.academyName) existing.academyName = meta.academyName;
    return existing;
  }

  const profile: OfficerProfile = {
    officerKey,
    officerName: meta?.officerName ?? "Nuvola Academy Officer",
    badgeNumber: meta?.badgeNumber ?? `#${Math.floor(1000 + Math.random() * 8999)}`,
    academyName: meta?.academyName ?? "Nuvola Partner Academy",
    defaultTrack: "sergeant",
    streakDays: 3,
    domainScores: {
      texas_penal_code: {
        score: 78,
        attempts: 3,
        delta: 2,
        weakestCitation: DOMAIN_WEAKEST_DEFAULT.texas_penal_code,
      },
      code_of_criminal_procedure: {
        score: 71,
        attempts: 2,
        delta: 0,
        weakestCitation: DOMAIN_WEAKEST_DEFAULT.code_of_criminal_procedure,
      },
      constitutional_law: {
        score: 76,
        attempts: 3,
        delta: 1,
        weakestCitation: DOMAIN_WEAKEST_DEFAULT.constitutional_law,
      },
      supervision_leadership: {
        score: 74,
        attempts: 2,
        delta: 3,
        weakestCitation: DOMAIN_WEAKEST_DEFAULT.supervision_leadership,
      },
      use_of_force: {
        score: 82,
        attempts: 3,
        delta: 4,
        weakestCitation: DOMAIN_WEAKEST_DEFAULT.use_of_force,
      },
    },
    recentAttempts: [],
    oralBoardDrills: [],
  };

  store.profiles.set(officerKey, profile);
  return profile;
}

export function getOfficerReadiness(
  officerKey = DEMO_OFFICER_KEY,
  rankTrackInput?: string,
  meta?: { officerName?: string; academyName?: string }
): PromoReadinessReport {
  const profile = ensureOfficerProfile(officerKey, meta);
  const rankTrack: RankTrack = isValidRankTrack(rankTrackInput) ? rankTrackInput : profile.defaultTrack;
  const trackMeta = getRankTrackMeta(rankTrack);

  const domains: DomainReadiness[] = PROMO_DOMAINS.map((metaItem) => {
    const stat = profile.domainScores[metaItem.id];
    const status: DomainReadiness["status"] =
      stat.score >= trackMeta.competitiveScore
        ? "exam_ready"
        : stat.score >= trackMeta.cutScore
          ? "competitive"
          : "needs_drill";

    return {
      domain: metaItem.id,
      label: metaItem.label,
      shortLabel: metaItem.shortLabel,
      statuteScope: metaItem.statuteScope,
      score: stat.score,
      attempts: stat.attempts,
      delta: stat.delta,
      status,
      weakestCitation: stat.weakestCitation,
    };
  });

  const weightedTotal = PROMO_DOMAINS.reduce((acc, d) => {
    const score = profile.domainScores[d.id].score;
    return acc + score * (d.weightPercent / 100);
  }, 0);
  const overallReadiness = Math.round(weightedTotal);

  const weakestDomain = [...domains].sort((a, b) => a.score - b.score)[0];

  const readinessBand: PromoReadinessReport["readinessBand"] =
    overallReadiness >= trackMeta.competitiveScore
      ? "Competitive (Top Quartile)"
      : overallReadiness >= trackMeta.cutScore
        ? "Passing — Push for Cut-Score Buffer"
        : "Remediation Focus Needed";

  const nextStudyFocus = `Focus next 15-minute timed drill on ${weakestDomain.label} (${weakestDomain.score}%) — specifically ${weakestDomain.weakestCitation} — to move ${trackMeta.shortLabel} readiness above ${trackMeta.competitiveScore}%.`;

  return {
    officerKey: profile.officerKey,
    officerName: profile.officerName,
    badgeNumber: profile.badgeNumber,
    academyName: profile.academyName,
    rankTrack,
    rankLabel: trackMeta.label,
    overallReadiness,
    cutScore: trackMeta.cutScore,
    competitiveScore: trackMeta.competitiveScore,
    readinessBand,
    streakDays: profile.streakDays,
    totalAttempts: profile.recentAttempts.length,
    domains,
    weakestDomain,
    nextStudyFocus,
    recentAttempts: profile.recentAttempts.slice(0, 8),
    oralBoardDrills: profile.oralBoardDrills.slice(0, 6),
  };
}

export function generateMockQuiz(options: {
  rankTrack?: string;
  domain?: string;
  count?: number;
  officerKey?: string;
}): GeneratedMockQuiz {
  const rankTrack: RankTrack = isValidRankTrack(options.rankTrack) ? options.rankTrack : "sergeant";
  const domainFilter: PromoDomain | "all" =
    options.domain && options.domain !== "all" && isValidPromoDomain(options.domain) ? options.domain : "all";
  const requestedCount = Math.max(1, Math.min(10, Number(options.count) || 5));

  const trackQuestions = PROMO_QUESTIONS.filter((q) => q.rankTrack === rankTrack);
  const otherQuestions = PROMO_QUESTIONS.filter((q) => q.rankTrack !== rankTrack);

  let pool: PromoQuestion[];
  if (domainFilter !== "all") {
    const exact = trackQuestions.filter((q) => q.domain === domainFilter);
    const crossTrackDomain = otherQuestions.filter((q) => q.domain === domainFilter);
    pool = [...exact, ...crossTrackDomain];
  } else {
    // Prioritize track-matched questions first, then supplement with cross-track statutory items if requestedCount > 5
    pool = [...trackQuestions, ...otherQuestions];
  }

  // If officer has weak domain and no explicit domain filter, bubble weakest domain question to top
  if (options.officerKey && domainFilter === "all") {
    const readiness = getOfficerReadiness(options.officerKey, rankTrack);
    const weakDomain = readiness.weakestDomain.domain;
    pool.sort((a, b) => {
      const aMatchTrack = a.rankTrack === rankTrack ? 0 : 1;
      const bMatchTrack = b.rankTrack === rankTrack ? 0 : 1;
      if (aMatchTrack !== bMatchTrack) return aMatchTrack - bMatchTrack;
      const aWeak = a.domain === weakDomain ? 0 : 1;
      const bWeak = b.domain === weakDomain ? 0 : 1;
      return aWeak - bWeak;
    });
  }

  const selected = pool.slice(0, requestedCount);
  const domainLabelMap = new Map(PROMO_DOMAINS.map((d) => [d.id, d.label]));

  const sanitized: SanitizedQuizQuestion[] = selected.map((q) => ({
    id: q.id,
    rankTrack: q.rankTrack,
    domain: q.domain,
    domainLabel: domainLabelMap.get(q.domain) ?? q.domain,
    difficulty: q.difficulty,
    citation: q.citation,
    prompt: q.prompt,
    choices: q.choices,
    estimatedSeconds: q.estimatedSeconds,
  }));

  const timeLimitSeconds = sanitized.reduce((sum, q) => sum + q.estimatedSeconds, 0);

  return {
    quizId: `quiz-${randomUUID().slice(0, 8)}`,
    rankTrack,
    rankLabel: getRankTrackMeta(rankTrack).label,
    domainFilter,
    timeLimitSeconds,
    questionCount: sanitized.length,
    questions: sanitized,
    generatedAt: new Date().toISOString(),
  };
}

export function gradeQuizSubmission(input: {
  officerKey?: string;
  officerName?: string;
  academyName?: string;
  rankTrack?: string;
  answers: Array<{ questionId: string; selectedIndex: number }>;
  elapsedSeconds?: number;
}): QuizGradeResult {
  const officerKey = input.officerKey || DEMO_OFFICER_KEY;
  const rankTrack: RankTrack = isValidRankTrack(input.rankTrack) ? input.rankTrack : "sergeant";
  const elapsedSeconds = Math.max(1, Math.round(Number(input.elapsedSeconds) || 120));

  const questionMap = new Map(PROMO_QUESTIONS.map((q) => [q.id, q]));
  const domainLabelMap = new Map(PROMO_DOMAINS.map((d) => [d.id, d.label]));

  const results: GradedQuestionResult[] = [];
  const domainTallies = new Map<PromoDomain, { correct: number; total: number; missedCitations: string[] }>();

  for (const ans of input.answers) {
    const q = questionMap.get(ans.questionId);
    if (!q) continue;
    const isCorrect = Number(ans.selectedIndex) === q.correctIndex;
    results.push({
      questionId: q.id,
      domain: q.domain,
      domainLabel: domainLabelMap.get(q.domain) ?? q.domain,
      citation: q.citation,
      prompt: q.prompt,
      choices: q.choices,
      selectedIndex: Number(ans.selectedIndex),
      correctIndex: q.correctIndex,
      isCorrect,
      rationale: q.rationale,
    });

    const tally = domainTallies.get(q.domain) ?? { correct: 0, total: 0, missedCitations: [] };
    tally.total += 1;
    if (isCorrect) {
      tally.correct += 1;
    } else {
      tally.missedCitations.push(q.citation);
    }
    domainTallies.set(q.domain, tally);
  }

  const totalCount = results.length;
  const correctCount = results.filter((r) => r.isCorrect).length;
  const scorePercent = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;

  const domainScores: Partial<Record<PromoDomain, number>> = {};
  const missedCitationsByDomain: Partial<Record<PromoDomain, string>> = {};
  const domainSummary: QuizGradeResult["domainSummary"] = [];

  for (const [domain, tally] of domainTallies.entries()) {
    const pct = Math.round((tally.correct / tally.total) * 100);
    domainScores[domain] = pct;
    if (tally.missedCitations.length > 0) {
      missedCitationsByDomain[domain] = tally.missedCitations[0];
    }
    domainSummary.push({
      domain,
      label: domainLabelMap.get(domain) ?? domain,
      correct: tally.correct,
      total: tally.total,
      scorePercent: pct,
    });
  }

  const { attempt, updatedReadiness } = recordExamAttempt({
    officerKey,
    officerName: input.officerName,
    academyName: input.academyName,
    rankTrack,
    scorePercent,
    correctCount,
    totalCount,
    elapsedSeconds,
    domainScores,
    missedCitationsByDomain,
    source: "web_quiz",
  });

  const trackMeta = getRankTrackMeta(rankTrack);

  return {
    attemptId: attempt.id,
    rankTrack,
    scorePercent,
    correctCount,
    totalCount,
    passedCutScore: scorePercent >= trackMeta.cutScore,
    isCompetitive: scorePercent >= trackMeta.competitiveScore,
    elapsedSeconds,
    domainSummary,
    results,
    updatedReadiness,
    nextStudyFocus: updatedReadiness.nextStudyFocus,
  };
}

export function recordExamAttempt(input: {
  officerKey?: string;
  officerName?: string;
  academyName?: string;
  rankTrack?: string;
  scorePercent: number;
  correctCount?: number;
  totalCount?: number;
  elapsedSeconds?: number;
  domainScores?: Partial<Record<PromoDomain, number>>;
  weakTopicDomain?: string;
  weakTopicCitation?: string;
  missedCitationsByDomain?: Partial<Record<PromoDomain, string>>;
  source?: "web_quiz" | "mcp_agent" | "oral_board";
}): {
  attempt: ExamAttemptRecord;
  updatedReadiness: PromoReadinessReport;
  receipt: AuditReceipt;
} {
  const store = getStore();
  const officerKey = input.officerKey || DEMO_OFFICER_KEY;
  const profile = ensureOfficerProfile(officerKey, {
    officerName: input.officerName,
    academyName: input.academyName,
  });
  const rankTrack: RankTrack = isValidRankTrack(input.rankTrack) ? input.rankTrack : profile.defaultTrack;
  const scorePercent = clampScore(input.scorePercent);
  const totalCount = Math.max(1, Math.round(Number(input.totalCount) || 5));
  const correctCount =
    input.correctCount !== undefined
      ? Math.max(0, Math.min(totalCount, Math.round(input.correctCount)))
      : Math.round((scorePercent / 100) * totalCount);
  const elapsedSeconds = Math.max(1, Math.round(Number(input.elapsedSeconds) || 240));

  const effectiveDomainScores: Partial<Record<PromoDomain, number>> = { ...(input.domainScores ?? {}) };
  if (input.weakTopicDomain && isValidPromoDomain(input.weakTopicDomain)) {
    if (effectiveDomainScores[input.weakTopicDomain] === undefined) {
      effectiveDomainScores[input.weakTopicDomain] = scorePercent;
    }
  }

  // If no explicit domain breakdown provided, blend attempt score across all 5 domains gently
  const targetDomains: PromoDomain[] =
    Object.keys(effectiveDomainScores).length > 0
      ? (Object.keys(effectiveDomainScores).filter(isValidPromoDomain) as PromoDomain[])
      : PROMO_DOMAINS.map((d) => d.id);

  for (const domain of targetDomains) {
    const observed = effectiveDomainScores[domain] ?? scorePercent;
    const current = profile.domainScores[domain];
    const nextScore = clampScore(current.score * 0.65 + observed * 0.35);
    const delta = nextScore - current.score;
    current.score = nextScore;
    current.delta = delta;
    current.attempts += 1;
    if (input.missedCitationsByDomain?.[domain]) {
      current.weakestCitation = input.missedCitationsByDomain[domain]!;
    } else if (input.weakTopicDomain === domain && input.weakTopicCitation) {
      current.weakestCitation = input.weakTopicCitation;
    }
  }

  const timestamp = new Date().toISOString();
  const attempt: ExamAttemptRecord = {
    id: `att-${randomUUID().slice(0, 8)}`,
    officerKey,
    rankTrack,
    scorePercent,
    correctCount,
    totalCount,
    elapsedSeconds,
    domainScores: effectiveDomainScores,
    source: input.source ?? "web_quiz",
    createdAt: timestamp,
  };

  profile.recentAttempts.unshift(attempt);
  if (profile.recentAttempts.length > 25) {
    profile.recentAttempts = profile.recentAttempts.slice(0, 25);
  }

  const receipt: AuditReceipt = {
    id: `rcpt-${randomUUID().slice(0, 8)}`,
    action: input.source === "mcp_agent" ? "mcp_record_exam_attempt" : "quiz_attempt_recorded",
    actor: profile.officerName,
    target: `${getRankTrackMeta(rankTrack).shortLabel} Track (${correctCount}/${totalCount})`,
    outcome: input.source === "mcp_agent" ? "mcp_call" : "recorded",
    hash: sha256Short(`${attempt.id}:${officerKey}:${scorePercent}:${timestamp}`),
    timestamp,
    details: `Recorded ${scorePercent}% promotional exam attempt via ${attempt.source}.`,
  };
  store.receipts.unshift(receipt);
  if (store.receipts.length > 50) {
    store.receipts = store.receipts.slice(0, 50);
  }

  const updatedReadiness = getOfficerReadiness(officerKey, rankTrack);
  return { attempt, updatedReadiness, receipt };
}

export function listOralBoardScenarios(rankTrack?: string): OralBoardScenario[] {
  if (rankTrack && isValidRankTrack(rankTrack)) {
    const exact = ORAL_BOARD_SCENARIOS.filter((s) => s.rankTrack === rankTrack);
    return exact.length > 0 ? exact : ORAL_BOARD_SCENARIOS;
  }
  return ORAL_BOARD_SCENARIOS;
}

export function recordOralBoardDrill(input: {
  officerKey?: string;
  officerName?: string;
  academyName?: string;
  scenarioId: string;
  checkedRubricIds: string[];
  selfNotes?: string;
  requestSupervisorReview?: boolean;
}): {
  drill: OralBoardDrillRecord;
  updatedReadiness: PromoReadinessReport;
  approvalCreated?: ApprovalQueueItem;
} {
  const store = getStore();
  const scenario = ORAL_BOARD_SCENARIOS.find((s) => s.id === input.scenarioId);
  if (!scenario) {
    throw new Error(`Unknown oral-board scenario: ${input.scenarioId}`);
  }

  const officerKey = input.officerKey || DEMO_OFFICER_KEY;
  const profile = ensureOfficerProfile(officerKey, {
    officerName: input.officerName,
    academyName: input.academyName,
  });

  const validIds = new Set(scenario.rubric.map((r) => r.id));
  const checked = Array.from(new Set(input.checkedRubricIds.filter((id) => validIds.has(id))));
  const earnedPoints = scenario.rubric
    .filter((r) => checked.includes(r.id))
    .reduce((sum, r) => sum + r.points, 0);
  const totalPoints = scenario.rubric.reduce((sum, r) => sum + r.points, 0) || 100;
  const scorePercent = Math.round((earnedPoints / totalPoints) * 100);

  const drill: OralBoardDrillRecord = {
    id: `ob-${randomUUID().slice(0, 8)}`,
    scenarioId: scenario.id,
    scenarioTitle: scenario.title,
    rankTrack: scenario.rankTrack,
    scorePercent,
    checkedRubricIds: checked,
    selfNotes: (input.selfNotes ?? "").trim().slice(0, 1000),
    createdAt: new Date().toISOString(),
  };

  profile.oralBoardDrills.unshift(drill);

  // Blend score into use_of_force and supervision_leadership domains
  recordExamAttempt({
    officerKey,
    rankTrack: scenario.rankTrack,
    scorePercent,
    correctCount: checked.length,
    totalCount: scenario.rubric.length,
    elapsedSeconds: scenario.timeLimitMinutes * 60,
    domainScores: {
      use_of_force: scorePercent,
      supervision_leadership: scorePercent,
    },
    source: "oral_board",
  });

  let approvalCreated: ApprovalQueueItem | undefined;
  if (input.requestSupervisorReview) {
    approvalCreated = createApprovalRequest({
      actionType: "oral_board_review_request",
      title: `Oral Board Coaching Review: ${scenario.title}`,
      summary: `${profile.officerName} completed "${scenario.title}" (${scorePercent}% rubric score) and requested Training Sergeant feedback before publishing to agency coaching log.`,
      requestedBy: profile.officerName,
      targetAgency: profile.academyName,
      riskLevel: "medium",
    });
  }

  // Ensure store is referenced
  void store;

  return {
    drill,
    updatedReadiness: getOfficerReadiness(officerKey, scenario.rankTrack),
    approvalCreated,
  };
}

export function listGovernanceState(): {
  approvals: ApprovalQueueItem[];
  receipts: AuditReceipt[];
} {
  const store = getStore();
  return {
    approvals: [...store.approvals],
    receipts: [...store.receipts],
  };
}

export function createApprovalRequest(input: {
  actionType: ApprovalQueueItem["actionType"];
  title: string;
  summary: string;
  requestedBy: string;
  targetAgency: string;
  riskLevel?: "medium" | "high";
}): ApprovalQueueItem {
  const store = getStore();
  const item: ApprovalQueueItem = {
    id: `apr-${randomUUID().slice(0, 6)}`,
    actionType: input.actionType,
    title: input.title,
    summary: input.summary,
    requestedBy: input.requestedBy,
    targetAgency: input.targetAgency,
    riskLevel: input.riskLevel ?? "medium",
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  store.approvals.unshift(item);
  return item;
}

export function resolveApprovalRequest(
  id: string,
  decision: "approved" | "rejected",
  reviewer = "Training Coordinator (Human-in-the-Loop)"
): { approval: ApprovalQueueItem; receipt: AuditReceipt } {
  const store = getStore();
  const item = store.approvals.find((a) => a.id === id);
  if (!item) {
    throw new Error(`Approval item not found: ${id}`);
  }
  const timestamp = new Date().toISOString();
  const hash = sha256Short(`${item.id}:${decision}:${reviewer}:${timestamp}`);
  item.status = decision;
  item.resolvedAt = timestamp;
  item.resolvedBy = reviewer;
  item.receiptHash = hash;

  const receipt: AuditReceipt = {
    id: `rcpt-${randomUUID().slice(0, 8)}`,
    action: item.actionType,
    actor: reviewer,
    target: item.targetAgency,
    outcome: decision,
    hash,
    timestamp,
    details: `${decision === "approved" ? "Approved" : "Rejected"} "${item.title}" — ${item.summary}`,
  };
  store.receipts.unshift(receipt);
  return { approval: item, receipt };
}
