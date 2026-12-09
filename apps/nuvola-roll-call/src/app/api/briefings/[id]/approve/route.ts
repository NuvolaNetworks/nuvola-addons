import { readSessionFromRequest } from "../../../../../lib/nuvola/token.ts";
import { getStoreStats, reviewBriefing } from "../../../../../lib/briefings/store.ts";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    const raw = await request.text();
    if (raw.trim()) {
      body = JSON.parse(raw) as Record<string, unknown>;
    }
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const action = body.action === "reject" ? "reject" : "approve";
  const session = readSessionFromRequest(request);
  const reviewerName =
    session?.user_name ??
    (typeof body.reviewerName === "string" && body.reviewerName.trim()
      ? body.reviewerName.trim()
      : "Sgt. Elena Morales (Demo Mode)");

  try {
    const { briefing, receipt } = reviewBriefing({
      briefingId: id,
      action,
      reviewerName,
      reviewerRole: session?.membership ?? "supervisor",
    });

    return Response.json({
      ok: true,
      briefing,
      receipt,
      stats: getStoreStats(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Briefing review failed";
    return Response.json({ ok: false, error: message }, { status: 404 });
  }
}
