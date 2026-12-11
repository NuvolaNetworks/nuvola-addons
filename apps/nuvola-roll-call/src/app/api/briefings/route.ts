import {
  authErrorResponse,
  jsonWithRuntime,
  resolveRequestRuntime,
} from "../../../lib/nuvola/runtime.ts";
import {
  VALID_TOPICS,
  generateRollCallBriefing,
  getStoreStats,
  listAttendance,
  listBriefings,
  listReceipts,
  type BriefingTopic,
} from "../../../lib/briefings/store.ts";

export async function GET(request?: Request) {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return authErrorResponse(err);
  }

  const url = request ? new URL(request.url) : new URL("http://localhost:3000/api/briefings");
  const topic = url.searchParams.get("topic");
  const status = url.searchParams.get("status");
  const search = url.searchParams.get("search");

  return jsonWithRuntime(ctx, {
    briefings: listBriefings(ctx.partitionKey, { topic, status, search }),
    attendance: listAttendance(ctx.partitionKey),
    receipts: listReceipts(ctx.partitionKey, 40),
    stats: getStoreStats(ctx.partitionKey),
  });
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return authErrorResponse(err);
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonWithRuntime(
        ctx,
        { ok: false, error: "Request body must be a JSON object" },
        400
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonWithRuntime(ctx, { ok: false, error: "Invalid JSON body" }, 400);
  }

  const rawTopic = typeof body.topic === "string" ? body.topic : "legislative_update";
  const focusArea =
    typeof body.focusArea === "string"
      ? body.focusArea.trim()
      : typeof body.focus_area === "string"
        ? body.focus_area.trim()
        : "";

  if (!VALID_TOPICS.includes(rawTopic as BriefingTopic)) {
    return jsonWithRuntime(
      ctx,
      { ok: false, error: `Invalid topic. Expected one of: ${VALID_TOPICS.join(", ")}` },
      400
    );
  }

  if (!focusArea) {
    return jsonWithRuntime(
      ctx,
      { ok: false, error: "focusArea is required to generate a 5-minute roll-call briefing" },
      400
    );
  }

  const createdBy = ctx.authenticated
    ? ctx.userName
    : typeof body.createdBy === "string" && body.createdBy.trim()
      ? body.createdBy.trim()
      : ctx.userName;

  const { briefing, receipt } = await generateRollCallBriefing(ctx.partitionKey, {
    topic: rawTopic as BriefingTopic,
    focusArea,
    title: typeof body.title === "string" ? body.title : undefined,
    jurisdiction: typeof body.jurisdiction === "string" ? body.jurisdiction : undefined,
    statutoryFocus:
      typeof body.statutoryFocus === "string"
        ? body.statutoryFocus
        : typeof body.statutory_focus === "string"
          ? body.statutory_focus
          : undefined,
    targetShifts: Array.isArray(body.targetShifts)
      ? body.targetShifts.filter((s): s is string => typeof s === "string")
      : undefined,
    createdBy,
    source: "ai_generated",
    // NEVER allow query params or request body to override authenticated corporation_id
    agencyId: ctx.authenticated ? ctx.tenantKey : ctx.partitionKey,
    runtime: ctx,
  });

  return jsonWithRuntime(
    ctx,
    {
      ok: true,
      briefing,
      receipt,
      stats: getStoreStats(ctx.partitionKey),
    },
    201
  );
}
