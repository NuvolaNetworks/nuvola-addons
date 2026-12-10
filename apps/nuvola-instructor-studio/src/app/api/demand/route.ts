import {
  createDemandSubmission,
  getStudioSummary,
  listDemandRadar,
} from "../../../lib/domain/store.ts";
import {
  jsonWithRuntime,
  resolveRequestRuntime,
  runtimeAuthErrorResponse,
} from "../../../lib/nuvola/runtime.ts";
import type { DemandUrgency } from "../../../lib/domain/types.ts";

export async function GET(request?: Request): Promise<Response> {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return runtimeAuthErrorResponse(err);
  }

  const url = request ? new URL(request.url) : new URL("http://localhost:3000/api/demand");
  const subjectArea = url.searchParams.get("subjectArea") ?? undefined;
  const urgency = url.searchParams.get("urgency") ?? undefined;
  const minScoreParam = url.searchParams.get("minDemandScore");
  const minDemandScore = minScoreParam ? Number(minScoreParam) : undefined;

  const gaps = listDemandRadar(ctx.partitionKey, { subjectArea, urgency, minDemandScore });
  const summary = getStudioSummary(ctx.partitionKey);

  return jsonWithRuntime(ctx, {
    ok: true,
    poolRevenueSharePct: 15,
    gaps,
    summary,
  });
}

export async function POST(request: Request): Promise<Response> {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return runtimeAuthErrorResponse(err);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonWithRuntime(ctx, { ok: false, error: "Invalid JSON body." }, 400);
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return jsonWithRuntime(
      ctx,
      { ok: false, error: "Demand submission 'title' is required." },
      400
    );
  }

  const gap = createDemandSubmission(ctx.partitionKey, {
    title,
    tcoleSubjectArea:
      typeof body.tcoleSubjectArea === "string" ? body.tcoleSubjectArea : undefined,
    targetCeHours: typeof body.targetCeHours === "number" ? body.targetCeHours : undefined,
    urgency:
      body.urgency === "critical" || body.urgency === "high" || body.urgency === "rising"
        ? (body.urgency as DemandUrgency)
        : undefined,
    targetAudience: typeof body.targetAudience === "string" ? body.targetAudience : undefined,
    statutoryHooks: Array.isArray(body.statutoryHooks)
      ? body.statutoryHooks.filter((v): v is string => typeof v === "string")
      : undefined,
    learnerPainPoints: Array.isArray(body.learnerPainPoints)
      ? body.learnerPainPoints.filter((v): v is string => typeof v === "string")
      : undefined,
  });

  return jsonWithRuntime(
    ctx,
    {
      ok: true,
      gap,
      summary: getStudioSummary(ctx.partitionKey),
    },
    201
  );
}
