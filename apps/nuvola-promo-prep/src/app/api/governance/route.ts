import {
  emitOrganismEpisode,
  generateWithAmosQwen,
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../lib/nuvola/runtime.ts";
import {
  createApprovalRequest,
  listGovernanceState,
  resolveApprovalRequest,
} from "../../../lib/promo/store.ts";

export async function GET(request?: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const state = listGovernanceState(ctx.partitionKey);
    return jsonWithNuvolaContext(ctx, { ok: true, ...state });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Failed to load governance state" }, { status: 500 });
  }
}

async function handleGovernanceMutation(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const body = (await request.json().catch(() => null)) as {
      operation?: "create" | "resolve";
      id?: string;
      decision?: "approved" | "rejected";
      rationale?: string;
      editedPayload?: Record<string, unknown> | null;
      actionType?:
        | "agency_readiness_digest"
        | "remediation_assignment"
        | "oral_board_review_request"
        | "roster_export";
      title?: string;
      summary?: string;
      explanation?: string;
      targetAgency?: string;
      riskLevel?: "medium" | "high";
    } | null;

    if (!body) {
      return jsonWithNuvolaContext(ctx, { ok: false, error: "Invalid JSON payload" }, { status: 400 });
    }

    const actorName =
      ctx.mode === "authenticated" ? ctx.userName : "Sgt. R. Delgado (Training Admin)";

    const isResolve = body.operation === "resolve" || request.method === "PATCH";

    if (isResolve) {
      if (!body.id || (body.decision !== "approved" && body.decision !== "rejected")) {
        return jsonWithNuvolaContext(
          ctx,
          { ok: false, error: "Resolve requires id and decision ('approved' | 'rejected')" },
          { status: 400 }
        );
      }

      const domainEdits: Record<string, unknown> = {};
      if (typeof body.title === "string") domainEdits.title = body.title;
      if (typeof body.summary === "string") domainEdits.summary = body.summary;
      if (typeof body.explanation === "string") domainEdits.explanation = body.explanation;
      if (typeof body.targetAgency === "string") domainEdits.targetAgency = body.targetAgency;

      const effectiveEditedPayload =
        body.editedPayload != null
          ? { ...domainEdits, ...body.editedPayload }
          : Object.keys(domainEdits).length > 0
            ? domainEdits
            : null;

      const resolved = resolveApprovalRequest({
        partitionKey: ctx.partitionKey,
        id: body.id,
        decision: body.decision,
        reviewer: actorName,
        rationale: body.rationale,
        editedPayload: effectiveEditedPayload,
      });

      const episode = emitOrganismEpisode({
        mode: ctx.mode,
        requestHeaders: ctx.requestHeaders,
        appSlug: "nuvola-promo-prep",
        episodeKey: `nuvola-promo-prep:${ctx.partitionKey}:${resolved.approval.id}:${body.decision}`,
        taskFamily: resolved.approval.actionType,
        objective: resolved.approval.initialDraft.title,
        initialDraft: resolved.approval.initialDraft,
        finalOutput: resolved.approval.finalOutput,
        wasEdited: Boolean(resolved.approval.wasEdited),
        decision: body.decision,
        rationale:
          body.rationale?.trim() ||
          (body.decision === "approved"
            ? "Approved by Training Coordinator in AMOS Governance Queue"
            : "Rejected by Training Coordinator in AMOS Governance Queue"),
        citedProcedures: resolved.approval.citedProcedures,
        receiptHash: resolved.receipt.hash,
      });

      return jsonWithNuvolaContext(ctx, {
        ok: true,
        ...resolved,
        episode,
        governance: listGovernanceState(ctx.partitionKey),
      });
    }

    if (!body.title || !body.summary) {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: "Create requires title and summary" },
        { status: 400 }
      );
    }

    const targetAgency =
      ctx.mode === "authenticated"
        ? ctx.corporationName
        : body.targetAgency ?? "Classen-Buck Regional Training Academy";

    const drafted = await generateWithAmosQwen<string>({
      appSlug: "nuvola-promo-prep",
      taskFamily: "promo_governance_brief",
      mode: ctx.mode,
      requestHeaders: ctx.requestHeaders,
      systemPrompt:
        "You are an AMOS promotional readiness governance drafter for Texas law enforcement academies. Refine the executive summary concisely without inventing individual officer PII.",
      userPrompt: `Title: ${body.title}\nAgency: ${targetAgency}\nDraft Summary: ${body.summary}`,
      fallback: () => body.summary!,
    });

    const created = createApprovalRequest({
      partitionKey: ctx.partitionKey,
      actionType: body.actionType ?? "agency_readiness_digest",
      title: body.title,
      summary: drafted.output,
      explanation: body.explanation,
      requestedBy: actorName,
      targetAgency,
      riskLevel: body.riskLevel ?? "medium",
      citedProcedures: drafted.citedProcedures,
    });

    return jsonWithNuvolaContext(
      ctx,
      { ok: true, approval: created, governance: listGovernanceState(ctx.partitionKey) },
      { status: 201 }
    );
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    const message = err instanceof Error ? err.message : "Governance action failed";
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleGovernanceMutation(request);
}

export async function PATCH(request: Request): Promise<Response> {
  return handleGovernanceMutation(request);
}
