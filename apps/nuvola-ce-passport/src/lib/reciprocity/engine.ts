import {
  APPROVAL_ROUTE_LABELS,
  getStateRule,
} from "./states.ts";
import type {
  ApprovalRouteId,
  CompletedCertificate,
  CrosswalkRow,
  FilingPacket,
  MissingTopicWarning,
  ReciprocityAnalysis,
  TargetStateCode,
} from "./types.ts";

function classifyTargetCategory(tags: string[]): string {
  const set = new Set(tags.map((t) => t.toLowerCase()));
  if (set.has("legal") || set.has("constitutional-law") || set.has("search-seizure")) {
    return "Legal Studies & Constitutional Law";
  }
  if (set.has("mental-health") || set.has("crisis-intervention") || set.has("de-escalation")) {
    return "Interpersonal / Crisis & De-Escalation";
  }
  if (set.has("racial-profiling") || set.has("bias") || set.has("cultural-diversity")) {
    return "Bias-Free Policing & Cultural Competency";
  }
  if (set.has("human-trafficking") || set.has("investigations")) {
    return "Technical / Specialized Investigations";
  }
  if (set.has("wellness") || set.has("interpersonal")) {
    return "Officer Wellness & Peer Support";
  }
  if (set.has("duty-to-intervene") || set.has("ethics")) {
    return "Professional Ethics & Duty to Intervene";
  }
  if (set.has("firearms") || set.has("tactics") || set.has("evoc")) {
    return "Skill Development / Perishable Skills";
  }
  return "General Law Enforcement Continuing Education";
}

export function evaluateReciprocity(
  certificates: CompletedCertificate[],
  targetStateCode: TargetStateCode
): ReciprocityAnalysis {
  const state = getStateRule(targetStateCode);

  const crosswalk: CrosswalkRow[] = certificates.map((cert) => {
    const matchedMandatoryTopics = state.mandatoryTopics
      .filter((topic) =>
        topic.acceptedTags.some((tag) => cert.topicTags.includes(tag))
      )
      .map((topic) => topic.label);

    const targetCategory = classifyTargetCategory(cert.topicTags);

    if (cert.txStateSpecificOnly) {
      return {
        certificate: cert,
        eligibility: "ineligible",
        mappedCreditHours: 0,
        targetCategory: "Non-Transferable State Statute Update",
        recommendedRoute: state.preferredRoute,
        rationale: `Texas-specific statutory update (${cert.courseCode}) does not transfer for ${state.name} POST credit.`,
        matchedMandatoryTopics: [],
      };
    }

    if (cert.iadlestNcp && state.acceptsIadlestNcp) {
      return {
        certificate: cert,
        eligibility: "eligible",
        mappedCreditHours: cert.hours,
        targetCategory,
        recommendedRoute: "iadlest_ncp",
        rationale: `IADLEST NCP certified (${cert.iadlestId ?? "NCP-Verified"}) — directly recognized by ${state.postAuthority}.`,
        matchedMandatoryTopics,
      };
    }

    if (
      state.acceptedRoutes.includes("out_of_state_filing") &&
      cert.syllabusSummary.length > 0
    ) {
      const isDirect = !state.requiresAgencyChiefSignature || cert.hours <= 4;
      if (isDirect && state.preferredRoute !== "agency_head_approval") {
        return {
          certificate: cert,
          eligibility: "eligible",
          mappedCreditHours: cert.hours,
          targetCategory,
          recommendedRoute: "out_of_state_filing",
          rationale: `Eligible for ${state.name} Out-of-State CE Filing with attached Nuvola/TCOLE syllabus & instructor credentials.`,
          matchedMandatoryTopics,
        };
      }
    }

    return {
      certificate: cert,
      eligibility: "conditional",
      mappedCreditHours: cert.hours,
      targetCategory,
      recommendedRoute: state.acceptedRoutes.includes("agency_head_approval")
        ? "agency_head_approval"
        : "direct_post_approval",
      rationale: state.requiresAgencyChiefSignature
        ? `Transferable upon ${state.name} employing agency Chief/Training Coordinator sign-off & syllabus verification.`
        : `Requires direct ${state.postAuthority} syllabus review before credit posting.`,
      matchedMandatoryTopics,
    };
  });

  const totalCompletedHours = certificates.reduce((sum, c) => sum + c.hours, 0);
  const transferableHours = crosswalk
    .filter((row) => row.eligibility === "eligible")
    .reduce((sum, row) => sum + row.mappedCreditHours, 0);
  const conditionalHours = crosswalk
    .filter((row) => row.eligibility === "conditional")
    .reduce((sum, row) => sum + row.mappedCreditHours, 0);
  const ineligibleHours = crosswalk
    .filter((row) => row.eligibility === "ineligible")
    .reduce((sum, row) => sum + row.certificate.hours, 0);

  const projectedAcceptedHours = transferableHours + conditionalHours;
  const remainingHoursNeeded = Math.max(
    0,
    state.requiredHours - projectedAcceptedHours
  );
  const readinessPercent = Math.min(
    100,
    Math.round((projectedAcceptedHours / state.requiredHours) * 100)
  );

  const missingTopics: MissingTopicWarning[] = [];
  for (const topic of state.mandatoryTopics) {
    const coveredHours = crosswalk
      .filter(
        (row) =>
          row.eligibility !== "ineligible" &&
          topic.acceptedTags.some((tag) =>
            row.certificate.topicTags.includes(tag)
          )
      )
      .reduce((sum, row) => sum + row.mappedCreditHours, 0);

    if (coveredHours < topic.requiredHours) {
      missingTopics.push({
        topicId: topic.id,
        label: topic.label,
        requiredHours: topic.requiredHours,
        coveredHours,
        missingHours: Number((topic.requiredHours - coveredHours).toFixed(1)),
        recommendedNuvolaCourse: topic.recommendedNuvolaCourse,
      });
    }
  }

  const hasIadlestMatches = crosswalk.some(
    (row) => row.recommendedRoute === "iadlest_ncp"
  );
  const recommendedRoute: ApprovalRouteId =
    hasIadlestMatches && state.acceptsIadlestNcp && state.preferredRoute === "iadlest_ncp"
      ? "iadlest_ncp"
      : state.preferredRoute;

  let status: ReciprocityAnalysis["status"] = "ready_to_file";
  if (remainingHoursNeeded > 0 || missingTopics.length > 0) {
    status = "hours_or_topics_missing";
  } else if (conditionalHours > 0 && transferableHours < state.requiredHours) {
    status = "needs_agency_signoff";
  }

  return {
    targetState: state,
    totalCompletedHours,
    transferableHours,
    conditionalHours,
    ineligibleHours,
    projectedAcceptedHours,
    requiredHours: state.requiredHours,
    remainingHoursNeeded,
    readinessPercent,
    recommendedRoute,
    recommendedRouteLabel: APPROVAL_ROUTE_LABELS[recommendedRoute],
    crosswalk,
    missingTopics,
    status,
  };
}

export function buildDeterministicCoverSummary(params: {
  officerName: string;
  badgeNumber: string;
  originatingAgency: string;
  targetAgency: string;
  analysis: ReciprocityAnalysis;
  approvalRouteLabel: string;
}): string {
  const { analysis } = params;
  const state = analysis.targetState;
  const totalClaimed = analysis.transferableHours + analysis.conditionalHours;
  const gapNote =
    analysis.missingTopics.length > 0
      ? ` Note: ${analysis.missingTopics.length} state-mandated topic(s) (${analysis.missingTopics.map((t) => t.label).join(", ")}) remain scheduled for supplemental completion.`
      : ` All mandatory ${state.name} POST topic categories are satisfied by verified Nuvola / TCOLE coursework.`;

  return `${params.officerName} (Badge ${params.badgeNumber}, ${params.originatingAgency}) submits ${totalClaimed} continuing education credit hours (${analysis.transferableHours}h direct / IADLEST NCP + ${analysis.conditionalHours}h agency-verified) toward ${state.postAuthority} (${state.cycleLabel}) via ${params.approvalRouteLabel} for receiving agency ${params.targetAgency}.${gapNote}`;
}

export function buildPacketMarkdown(packet: Omit<FilingPacket, "markdown">): string {
  const crosswalkLines = packet.crosswalkSummary
    .map(
      (item) =>
        `| ${item.courseCode} | ${item.title} | ${item.certificateNumber} | ${item.hours}h | ${item.mappedCreditHours}h | ${item.eligibility.toUpperCase()} | ${item.targetCategory} | ${item.iadlestNcp ? "Yes" : "No"} |`
    )
    .join("\n");

  const signatures = packet.requiredSignatures
    .map((sig) => `- [ ] **${sig}** — Signature: ______________________  Date: ____________`)
    .join("\n");

  const checklist = packet.submissionChecklist
    .map((step, i) => `${i + 1}. [ ] ${step}`)
    .join("\n");

  return `# ${packet.targetState} POST Out-of-State Continuing Education Reciprocity Packet

> **Packet ID:** \`${packet.id}\`
> **Generated:** ${packet.coverSheet.preparedDate}
> **Status:** ${packet.status.replaceAll("_", " ").toUpperCase()}
> **Governance Guardrail:** Prepared by Nuvola CE Passport. Requires explicit Officer sign-off before external submission to ${packet.postAuthority}.

---

## 1. Officer & Transfer Cover Sheet

${packet.coverSummary}

| Field | Value |
| --- | --- |
| Officer Name | ${packet.coverSheet.officerName} |
| Badge / License # | ${packet.coverSheet.badgeNumber} |
| Home State / TCOLE PID | ${packet.homeState} · PID #${packet.coverSheet.tcolePid} |
| Originating Agency | ${packet.coverSheet.originatingAgency} |
| Receiving / Target Agency | ${packet.coverSheet.targetAgency} |
| Target POST Board | ${packet.postAuthority} |
| Filing Route | ${packet.approvalRouteLabel} |
| Submission Destination | ${packet.submissionEmail} (${packet.portalUrl}) |
| Transferable / Claimed Hours | ${packet.transferableHours}h direct + ${packet.conditionalHours}h agency-verified (Required: ${packet.requiredHours}h) |
| Nuvola Plan / Filing Tier | ${packet.pricingTier} |

---

## 2. Course Syllabus & Credit Hour Crosswalk

| Course Code | Course Title | Cert # | Completed | Claimed | Eligibility | Target POST Category | IADLEST NCP |
| --- | --- | --- | ---: | ---: | --- | --- | --- |
${crosswalkLines}

---

## 3. Required Officer & Agency Signatures

${signatures}

---

## 4. Submission Checklist (${packet.targetState} POST)

${checklist}

---

*Generated via Multi-State Lateral & Out-of-State CE Passport (\`nuvola-ce-passport\`) · Nuvola Academy Add-on Ecosystem.*
`;
}

export function buildFilingPacketDraft(params: {
  id: string;
  approvalQueueId: string;
  nowIso: string;
  memberId: string;
  officerName: string;
  badgeNumber: string;
  tcolePid: string;
  homeState: string;
  originatingAgency: string;
  targetAgency: string;
  targetState: TargetStateCode;
  approvalRoute?: ApprovalRouteId;
  pricingTier?: "$9/mo member" | "$29 one-time filing packet";
  coverSummary?: string;
  draftSource?: "amos_qwen4" | "deterministic_fallback";
  citedProcedures?: string[];
  analysis: ReciprocityAnalysis;
}): FilingPacket {
  const { analysis } = params;
  const state = analysis.targetState;
  const chosenRoute =
    params.approvalRoute && state.acceptedRoutes.includes(params.approvalRoute)
      ? params.approvalRoute
      : analysis.recommendedRoute;
  const approvalRouteLabel = APPROVAL_ROUTE_LABELS[chosenRoute];

  const includedRows = analysis.crosswalk.filter(
    (row) => row.eligibility !== "ineligible"
  );

  const requiredSignatures = [
    `Requesting Peace Officer (${params.officerName}, Badge ${params.badgeNumber})`,
  ];
  if (state.requiresAgencyChiefSignature) {
    requiredSignatures.push(
      `Receiving Agency Chief / Sheriff or Training Coordinator (${params.targetAgency})`
    );
  }
  requiredSignatures.push(
    "Nuvola Academy / Classen-Buck Registrar Attestation (Included Electronically)"
  );

  const submissionChecklist = [
    `Verify all ${includedRows.length} transferable completion certificates match officer legal name and PID #${params.tcolePid}.`,
    state.requiresCourseSyllabus
      ? `Attach Nuvola / Classen-Buck course syllabi and instructor biographies for ${state.postAuthority} review.`
      : `Retain Nuvola / Classen-Buck course syllabi in agency training file for ${state.name} POST audit readiness.`,
    state.requiresAgencyChiefSignature
      ? `Obtain Chief / Training Coordinator signature from ${params.targetAgency}.`
      : "Confirm individual officer attestation signature on cover sheet.",
    `Submit completed packet to ${state.submissionEmail} or upload via ${state.portalUrl} (typical review: ${state.turnaroundDays}).`,
  ];

  if (analysis.missingTopics.length > 0) {
    submissionChecklist.push(
      `Note ${analysis.missingTopics.length} remaining mandatory ${state.name} topic(s): ${analysis.missingTopics.map((t) => t.label).join("; ")}.`
    );
  }

  const coverSummary =
    params.coverSummary?.trim() ||
    buildDeterministicCoverSummary({
      officerName: params.officerName,
      badgeNumber: params.badgeNumber,
      originatingAgency: params.originatingAgency,
      targetAgency: params.targetAgency,
      analysis,
      approvalRouteLabel,
    });

  const basePacket: Omit<FilingPacket, "markdown"> = {
    id: params.id,
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
    memberId: params.memberId,
    officerName: params.officerName,
    badgeNumber: params.badgeNumber,
    tcolePid: params.tcolePid,
    homeState: params.homeState,
    originatingAgency: params.originatingAgency,
    targetAgency: params.targetAgency,
    targetState: state.code,
    postAuthority: state.postAuthority,
    submissionEmail: state.submissionEmail,
    portalUrl: state.portalUrl,
    approvalRoute: chosenRoute,
    approvalRouteLabel,
    pricingTier: params.pricingTier ?? "$9/mo member",
    status: "awaiting_officer_approval",
    transferableHours: analysis.transferableHours,
    conditionalHours: analysis.conditionalHours,
    requiredHours: state.requiredHours,
    missingTopicCount: analysis.missingTopics.length,
    certificateIds: includedRows.map((r) => r.certificate.id),
    requiredSignatures,
    submissionChecklist,
    coverSummary,
    draftSource: params.draftSource ?? "deterministic_fallback",
    citedProcedures: [...(params.citedProcedures ?? [])],
    coverSheet: {
      packetId: params.id,
      preparedDate: params.nowIso.slice(0, 10),
      officerName: params.officerName,
      badgeNumber: params.badgeNumber,
      tcolePid: params.tcolePid,
      originatingAgency: params.originatingAgency,
      targetAgency: params.targetAgency,
      targetPostBoard: state.postAuthority,
      filingRoute: approvalRouteLabel,
      totalHoursClaimed: analysis.projectedAcceptedHours,
      cycleRequirement: state.cycleLabel,
      coverSummary,
    },
    crosswalkSummary: includedRows.map((row) => ({
      courseCode: row.certificate.courseCode,
      title: row.certificate.title,
      provider: row.certificate.provider,
      certificateNumber: row.certificate.certificateNumber,
      hours: row.certificate.hours,
      mappedCreditHours: row.mappedCreditHours,
      eligibility: row.eligibility,
      targetCategory: row.targetCategory,
      iadlestNcp: row.certificate.iadlestNcp,
    })),
    approvalQueueId: params.approvalQueueId,
  };

  return {
    ...basePacket,
    markdown: buildPacketMarkdown(basePacket),
  };
}
