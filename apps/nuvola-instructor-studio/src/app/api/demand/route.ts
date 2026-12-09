import { getStudioSummary, listDemandRadar } from "../../../lib/domain/store.ts";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const subjectArea = url.searchParams.get("subjectArea") ?? undefined;
  const urgency = url.searchParams.get("urgency") ?? undefined;
  const minScoreParam = url.searchParams.get("minDemandScore");
  const minDemandScore = minScoreParam ? Number(minScoreParam) : undefined;

  const gaps = listDemandRadar({ subjectArea, urgency, minDemandScore });
  const summary = getStudioSummary();

  return Response.json({
    ok: true,
    poolRevenueSharePct: 15,
    gaps,
    summary,
  });
}
