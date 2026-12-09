import {
  buildOfficerKey,
  readSessionFromRequest,
} from "../../../../lib/nuvola/token.ts";
import { DEMO_OFFICER_KEY, ensureOfficerProfile } from "../../../../lib/promo/store.ts";

export async function GET(request: Request): Promise<Response> {
  const session = readSessionFromRequest(request);
  if (session) {
    const officerKey = buildOfficerKey(session.corporation_id, session.user_id);
    return Response.json({
      authenticated: true,
      mode: "nuvola_sso",
      session: {
        officerKey,
        user_id: session.user_id,
        user_name: session.user_name,
        user_email: session.user_email,
        corporation_id: session.corporation_id,
        corporation_name: session.corporation_name,
        membership: session.membership,
        access_source: session.access_source,
        granted_scopes: session.granted_scopes,
        plugin_slug: session.plugin_slug,
      },
    });
  }

  const demo = ensureOfficerProfile(DEMO_OFFICER_KEY);
  return Response.json({
    authenticated: false,
    mode: "demo",
    demoOfficer: {
      officerKey: demo.officerKey,
      user_name: demo.officerName,
      badge_number: demo.badgeNumber,
      corporation_name: demo.academyName,
      membership: "Preview / Officer Demo Mode",
      granted_scopes: ["members.read", "courses.read", "member_data.write"],
    },
    launchPortalUrl: "https://classen.nuvolaacademy.com/addons",
  });
}
