import {
  buildOfficerKey,
  readSessionFromRequest,
} from "../../../lib/nuvola/token.ts";
import {
  DEMO_OFFICER_KEY,
  getOfficerReadiness,
  listGovernanceState,
  listOralBoardScenarios,
} from "../../../lib/promo/store.ts";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const rankTrack = url.searchParams.get("rankTrack") ?? undefined;
  const session = readSessionFromRequest(request);

  const officerKey = session
    ? buildOfficerKey(session.corporation_id, session.user_id)
    : DEMO_OFFICER_KEY;

  const readiness = getOfficerReadiness(officerKey, rankTrack, session
    ? { officerName: session.user_name, academyName: session.corporation_name }
    : undefined);

  const scenarios = listOralBoardScenarios(readiness.rankTrack);
  const governance = listGovernanceState();

  return Response.json({
    ok: true,
    mode: session ? "nuvola_sso" : "demo",
    session: session
      ? {
          officerKey,
          user_name: session.user_name,
          user_email: session.user_email,
          corporation_name: session.corporation_name,
          membership: session.membership,
          access_source: session.access_source,
          granted_scopes: session.granted_scopes,
        }
      : null,
    readiness,
    oralBoardScenarios: scenarios,
    governance,
  });
}
