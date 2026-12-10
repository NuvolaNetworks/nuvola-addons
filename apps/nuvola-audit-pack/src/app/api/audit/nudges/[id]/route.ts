import { approveAndSendNudge, rejectNudge } from "../../../../../lib/audit/store.ts";
import {
  emitOrganismEpisode,
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../../../lib/nuvola/runtime.ts";

async function handleNudgeResolution(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const { id } = await context.params;
    let body: {
      action?: string;
      decision?: string;
      actor?: string;
      reason?: string;
      rationale?: string;
      subject?: string;
      body?: string;
      editedPayload?: Record<string, unknown> | null;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const actor = body.actor?.trim() || ctx.actorName;
    const rawAction = body.action ?? body.decision;

    const domainEdits: Record<string, unknown> = {};
    if (typeof body.subject === "string") domainEdits.subject = body.subject;
    if (typeof body.body === "string") domainEdits.body = body.body;

    const effectiveEditedPayload =
      body.editedPayload != null
        ? { ...domainEdits, ...body.editedPayload }
        : Object.keys(domainEdits).length > 0
          ? domainEdits
          : null;

    if (rawAction === "approve" || rawAction === "approved") {
      const rationale = body.rationale?.trim() || "Approved & dispatched by Training Coordinator";
      const result = approveAndSendNudge({
        partitionKey: ctx.partitionKey,
        nudgeId: id,
        approvedBy: actor,
        rationale,
        editedPayload: effectiveEditedPayload,
      });
      if (!result.ok) {
        return jsonWithNuvolaContext(
          ctx,
          { ok: false, error: result.error },
          { status: result.status }
        );
      }

      const episode = emitOrganismEpisode({
        mode: ctx.mode,
        requestHeaders: ctx.requestHeaders,
        appSlug: "nuvola-audit-pack",
        episodeKey: `nuvola-audit-pack:${ctx.partitionKey}:${result.nudge.id}:approved`,
        taskFamily: "tcole_compliance_nudge",
        objective: `TCOLE compliance reminder for ${result.nudge.officerRank} ${result.nudge.officerName} (PID #${result.nudge.officerPid})`,
        initialDraft: result.nudge.initialDraft,
        finalOutput: result.nudge.finalOutput,
        wasEdited: Boolean(result.nudge.wasEdited),
        decision: "approved",
        rationale,
        citedProcedures: result.nudge.citedProcedures,
        receiptHash: result.receipt.sha256,
      });

      return jsonWithNuvolaContext(ctx, {
        ok: true,
        nudge: result.nudge,
        receipt: result.receipt,
        episode,
      });
    }

    if (rawAction === "reject" || rawAction === "rejected") {
      const rationale =
        body.reason?.trim() || body.rationale?.trim() || "Dismissed by Training Coordinator";
      const result = rejectNudge({
        partitionKey: ctx.partitionKey,
        nudgeId: id,
        rejectedBy: actor,
        reason: rationale,
        editedPayload: effectiveEditedPayload,
      });
      if (!result.ok) {
        return jsonWithNuvolaContext(
          ctx,
          { ok: false, error: result.error },
          { status: result.status }
        );
      }

      const episode = emitOrganismEpisode({
        mode: ctx.mode,
        requestHeaders: ctx.requestHeaders,
        appSlug: "nuvola-audit-pack",
        episodeKey: `nuvola-audit-pack:${ctx.partitionKey}:${result.nudge.id}:rejected`,
        taskFamily: "tcole_compliance_nudge",
        objective: `TCOLE compliance reminder for ${result.nudge.officerRank} ${result.nudge.officerName} (PID #${result.nudge.officerPid})`,
        initialDraft: result.nudge.initialDraft,
        finalOutput: result.nudge.finalOutput,
        wasEdited: Boolean(result.nudge.wasEdited),
        decision: "rejected",
        rationale,
        citedProcedures: result.nudge.citedProcedures,
        receiptHash: result.receipt.sha256,
      });

      return jsonWithNuvolaContext(ctx, {
        ok: true,
        nudge: result.nudge,
        receipt: result.receipt,
        episode,
      });
    }

    return jsonWithNuvolaContext(
      ctx,
      { ok: false, error: "Invalid action. Expected 'approve' or 'reject'." },
      { status: 400 }
    );
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Failed to resolve nudge" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  return handleNudgeResolution(request, context);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  return handleNudgeResolution(request, context);
}
