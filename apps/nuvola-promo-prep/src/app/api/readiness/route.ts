import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../lib/nuvola/runtime.ts";
import {
  getOfficerReadiness,
  listGovernanceState,
  listOralBoardScenarios,
} from "../../../lib/promo/store.ts";

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const url = new URL(request.url);
    const rankTrack = url.searchParams.get("rankTrack") ?? undefined;

    const readiness = getOfficerReadiness(
      ctx.partitionKey,
      ctx.officerKey,
      rankTrack,
      ctx.mode === "authenticated"
        ? { officerName: ctx.userName, academyName: ctx.corporationName }
        : undefined
    );

    const scenarios = listOralBoardScenarios(readiness.rankTrack);
    const governance = listGovernanceState(ctx.partitionKey);

    return jsonWithNuvolaContext(ctx, {
      ok: true,
      session:
        ctx.mode === "authenticated"
          ? {
              officerKey: ctx.officerKey,
              tenantKey: ctx.tenantKey,
              user_name: ctx.userName,
              user_email: ctx.userEmail,
              corporation_name: ctx.corporationName,
              membership: ctx.membership,
              access_source: ctx.accessSource,
              granted_scopes: ctx.grantedScopes,
            }
          : null,
      readiness,
      oralBoardScenarios: scenarios,
      governance,
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Failed to load readiness state" }, { status: 500 });
  }
}
