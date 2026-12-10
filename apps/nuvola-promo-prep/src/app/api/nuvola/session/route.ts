import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../../lib/nuvola/runtime.ts";
import { DEMO_OFFICER_KEY, ensureOfficerProfile } from "../../../../lib/promo/store.ts";

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    if (ctx.mode === "authenticated") {
      return jsonWithNuvolaContext(ctx, {
        authenticated: true,
        tenantKey: ctx.tenantKey,
        session: {
          officerKey: ctx.officerKey,
          user_id: ctx.sessionClaims?.user_id ?? ctx.userId,
          user_name: ctx.userName,
          user_email: ctx.userEmail,
          corporation_id: ctx.sessionClaims?.corporation_id ?? ctx.tenantKey,
          corporation_name: ctx.corporationName,
          membership: ctx.membership,
          access_source: ctx.accessSource,
          granted_scopes: ctx.grantedScopes,
          plugin_slug: ctx.sessionClaims?.plugin_slug ?? "nuvola-promo-prep",
        },
      });
    }

    const demo = ensureOfficerProfile(ctx.partitionKey, DEMO_OFFICER_KEY);
    return jsonWithNuvolaContext(ctx, {
      authenticated: false,
      sandboxSessionId: ctx.sandboxSid,
      demoOfficer: {
        officerKey: demo.officerKey,
        user_name: demo.officerName,
        badge_number: demo.badgeNumber,
        corporation_name: demo.academyName,
        membership: "Live Sandbox · Isolated Session",
        granted_scopes: ["members.read", "courses.read", "member_data.write"],
      },
      launchPortalUrl: "https://classen.nuvolaacademy.com/addons",
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Session inspection failed" }, { status: 500 });
  }
}
