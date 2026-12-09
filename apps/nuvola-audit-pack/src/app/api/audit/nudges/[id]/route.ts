import { approveAndSendNudge, rejectNudge } from "../../../../../lib/audit/store.ts";
import { resolveRequestContext } from "../../../../../lib/nuvola/request-context.ts";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await context.params;
  let body: { action?: string; actor?: string; reason?: string };
  try {
    body = (await request.json()) as { action?: string; actor?: string; reason?: string };
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  const ctx = resolveRequestContext(request);
  const actor = body.actor?.trim() || ctx.actorName;

  if (body.action === "approve") {
    const result = approveAndSendNudge({ nudgeId: id, approvedBy: actor });
    if (!result.ok) {
      return Response.json({ ok: false, error: result.error }, { status: result.status });
    }
    return Response.json({ ok: true, nudge: result.nudge, receipt: result.receipt });
  }

  if (body.action === "reject") {
    const result = rejectNudge({ nudgeId: id, rejectedBy: actor, reason: body.reason });
    if (!result.ok) {
      return Response.json({ ok: false, error: result.error }, { status: result.status });
    }
    return Response.json({ ok: true, nudge: result.nudge, receipt: result.receipt });
  }

  return Response.json(
    { ok: false, error: "Invalid action. Expected 'approve' or 'reject'." },
    { status: 400 }
  );
}
