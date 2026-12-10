import {
  generateWithAmosQwen,
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../lib/nuvola/runtime.ts";
import { ORAL_BOARD_SCENARIOS } from "../../../lib/promo/catalog.ts";
import {
  listOralBoardScenarios,
  recordOralBoardDrill,
} from "../../../lib/promo/store.ts";

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const url = new URL(request.url);
    const rankTrack = url.searchParams.get("rankTrack") ?? undefined;
    const scenarios = listOralBoardScenarios(rankTrack);
    return jsonWithNuvolaContext(ctx, { ok: true, scenarios });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Failed to list scenarios" }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const body = (await request.json().catch(() => null)) as {
      scenarioId?: string;
      checkedRubricIds?: string[];
      selfNotes?: string;
      requestSupervisorReview?: boolean;
    } | null;

    if (!body || typeof body.scenarioId !== "string" || !Array.isArray(body.checkedRubricIds)) {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: "scenarioId and checkedRubricIds array are required" },
        { status: 400 }
      );
    }

    const scenario = ORAL_BOARD_SCENARIOS.find((s) => s.id === body.scenarioId);
    const missedDimensions = scenario
      ? scenario.rubric
          .filter((r) => !body.checkedRubricIds!.includes(r.id))
          .map((r) => r.categoryLabel)
      : [];

    const deterministicCoaching =
      missedDimensions.length === 0
        ? `Strong 5-dimension board command on "${scenario?.title ?? body.scenarioId}". Keep anchoring tactical tempo in explicit Texas statutory and constitutional citations.`
        : `Tighten ${missedDimensions.join(" & ")} on your next mock board for "${scenario?.title ?? body.scenarioId}" before transitioning to follow-through documentation.`;

    const coaching = await generateWithAmosQwen<string>({
      appSlug: "nuvola-promo-prep",
      taskFamily: "promo_oral_board_coaching",
      mode: ctx.mode,
      requestHeaders: ctx.requestHeaders,
      systemPrompt:
        "You are a Texas law enforcement promotional assessment-center assessor. Provide a concise 2-sentence oral-board coaching debrief focused on missed rubric dimensions and statutory citations.",
      userPrompt: `Scenario: ${scenario?.title ?? body.scenarioId}. Missed dimensions: ${missedDimensions.join(", ") || "None"}. Candidate notes: ${body.selfNotes ?? "N/A"}.`,
      fallback: () => deterministicCoaching,
    });

    const result = recordOralBoardDrill({
      partitionKey: ctx.partitionKey,
      officerKey: ctx.officerKey,
      officerName: ctx.mode === "authenticated" ? ctx.userName : undefined,
      academyName: ctx.mode === "authenticated" ? ctx.corporationName : undefined,
      scenarioId: body.scenarioId,
      checkedRubricIds: body.checkedRubricIds,
      selfNotes: body.selfNotes,
      requestSupervisorReview: Boolean(body.requestSupervisorReview),
      coachingFeedback: coaching.output,
      coachingSource: coaching.source,
      citedProcedures: coaching.citedProcedures,
    });

    return jsonWithNuvolaContext(ctx, { ok: true, ...result });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    const message = err instanceof Error ? err.message : "Failed to save oral-board drill";
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
