import {
  buildOfficerKey,
  readSessionFromRequest,
} from "../../../lib/nuvola/token.ts";
import {
  DEMO_OFFICER_KEY,
  listOralBoardScenarios,
  recordOralBoardDrill,
} from "../../../lib/promo/store.ts";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const rankTrack = url.searchParams.get("rankTrack") ?? undefined;
  const scenarios = listOralBoardScenarios(rankTrack);
  return Response.json({ ok: true, scenarios });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json().catch(() => null)) as {
      scenarioId?: string;
      checkedRubricIds?: string[];
      selfNotes?: string;
      requestSupervisorReview?: boolean;
    } | null;

    if (!body || typeof body.scenarioId !== "string" || !Array.isArray(body.checkedRubricIds)) {
      return Response.json(
        { ok: false, error: "scenarioId and checkedRubricIds array are required" },
        { status: 400 }
      );
    }

    const session = readSessionFromRequest(request);
    const officerKey = session
      ? buildOfficerKey(session.corporation_id, session.user_id)
      : DEMO_OFFICER_KEY;

    const result = recordOralBoardDrill({
      officerKey,
      officerName: session?.user_name,
      academyName: session?.corporation_name,
      scenarioId: body.scenarioId,
      checkedRubricIds: body.checkedRubricIds,
      selfNotes: body.selfNotes,
      requestSupervisorReview: Boolean(body.requestSupervisorReview),
    });

    return Response.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save oral-board drill";
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
