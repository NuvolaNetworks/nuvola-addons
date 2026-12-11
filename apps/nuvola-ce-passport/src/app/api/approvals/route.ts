import {
  emitOrganismEpisode,
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../lib/nuvola/runtime.ts";
import {
  decideApproval,
  listApprovals,
  listReceipts,
} from "../../../lib/reciprocity/store.ts";

export async function GET(request?: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    return jsonWithNuvolaContext(ctx, {
      ok: true,
      approvals: listApprovals(ctx.partitionKey),
      receipts: listReceipts(ctx.partitionKey),
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "approvals_list_failed" }, { status: 500 });
  }
}

async function handleApprovalDecisionRoute(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (
        parsed === null ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        return jsonWithNuvolaContext(
          ctx,
          {
            ok: false,
            error: "invalid_json",
            message: "Request body must be a JSON object.",
          },
          { status: 400 }
        );
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: "invalid_json", message: "Request body must be valid JSON." },
        { status: 400 }
      );
    }

    const approvalId = String(body.approvalId ?? body.id ?? "").trim();
    const rawAction = body.action ?? body.decision;
    const action =
      rawAction === "reject" || rawAction === "rejected"
        ? "reject"
        : rawAction === "approve" || rawAction === "approved"
          ? "approve"
          : null;

    if (!approvalId || !action) {
      return jsonWithNuvolaContext(
        ctx,
        {
          ok: false,
          error: "invalid_request",
          message: "approvalId and action ('approve' | 'reject') are required.",
        },
        { status: 400 }
      );
    }

    const verified = ctx.verified;
    const domainEdits: Record<string, unknown> = {};
    if (typeof body.summary === "string") domainEdits.summary = body.summary;
    if (typeof body.targetAgency === "string") domainEdits.targetAgency = body.targetAgency;
    if (typeof body.coverSummary === "string") domainEdits.coverSummary = body.coverSummary;
    if (typeof body.destination === "string") domainEdits.destination = body.destination;

    const rawEditedPayload =
      body.editedPayload && typeof body.editedPayload === "object" && !Array.isArray(body.editedPayload)
        ? (body.editedPayload as Record<string, unknown>)
        : null;

    const effectiveEditedPayload =
      rawEditedPayload != null
        ? { ...domainEdits, ...rawEditedPayload }
        : Object.keys(domainEdits).length > 0
          ? domainEdits
          : null;

    try {
      const decided = decideApproval({
        partitionKey: ctx.partitionKey,
        approvalId,
        action,
        decidedBy:
          typeof body.decidedBy === "string" && body.decidedBy.trim()
            ? body.decidedBy
            : verified
              ? `${verified.memberName} (Badge ${verified.badgeNumber})`
              : undefined,
        officerNote: typeof body.officerNote === "string" ? body.officerNote : undefined,
        rationale: typeof body.rationale === "string" ? body.rationale : undefined,
        editedPayload: effectiveEditedPayload,
      });

      const decisionNormalized = action === "approve" ? "approved" : "rejected";
      const episode = emitOrganismEpisode({
        mode: ctx.mode,
        requestHeaders: ctx.requestHeaders,
        appSlug: "nuvola-ce-passport",
        episodeKey: `nuvola-ce-passport:${ctx.partitionKey}:${decided.approval.id}:${decisionNormalized}`,
        taskFamily: "post_reciprocity_packet",
        objective: `${decided.packet.targetState} POST reciprocity packet filing (${decided.packet.id})`,
        initialDraft: decided.approval.initialDraft,
        finalOutput: decided.approval.finalOutput,
        wasEdited: Boolean(decided.approval.wasEdited),
        decision: decisionNormalized,
        rationale: decided.approval.officerNote ?? "",
        citedProcedures: decided.approval.citedProcedures,
        receiptHash: decided.receipt.sha256,
      });

      return jsonWithNuvolaContext(ctx, {
        ok: true,
        ...decided,
        episode,
      });
    } catch (err) {
      return jsonWithNuvolaContext(
        ctx,
        {
          ok: false,
          error: "approval_not_found",
          message: err instanceof Error ? err.message : "Approval decision failed.",
        },
        { status: 404 }
      );
    }
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "approval_failed" }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleApprovalDecisionRoute(request);
}

export async function PATCH(request: Request): Promise<Response> {
  return handleApprovalDecisionRoute(request);
}
