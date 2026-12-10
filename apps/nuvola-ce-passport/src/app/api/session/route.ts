import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../lib/nuvola/runtime.ts";
import { DEMO_OFFICER_PROFILE } from "../../../lib/reciprocity/store.ts";

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    if (ctx.mode === "authenticated" && ctx.verified) {
      return jsonWithNuvolaContext(ctx, {
        ok: true,
        tenantKey: ctx.tenantKey,
        session: {
          memberId: ctx.verified.memberId,
          officerName: ctx.verified.memberName,
          memberEmail: ctx.verified.memberEmail,
          badgeNumber: ctx.verified.badgeNumber,
          tcolePid: ctx.verified.tcolePid,
          agencyName: ctx.verified.agencyName,
          homeState: ctx.verified.homeState,
          academyName: ctx.verified.academyName,
          academySlug: ctx.verified.academySlug,
          scopes: ctx.verified.scopes,
          returnUrl: ctx.verified.returnUrl,
        },
      });
    }

    return jsonWithNuvolaContext(ctx, {
      ok: true,
      sandboxSessionId: ctx.sandboxSid,
      session: {
        memberId: DEMO_OFFICER_PROFILE.memberId,
        officerName: DEMO_OFFICER_PROFILE.officerName,
        memberEmail: DEMO_OFFICER_PROFILE.memberEmail,
        badgeNumber: DEMO_OFFICER_PROFILE.badgeNumber,
        tcolePid: DEMO_OFFICER_PROFILE.tcolePid,
        agencyName: DEMO_OFFICER_PROFILE.originatingAgency,
        homeState: DEMO_OFFICER_PROFILE.homeState,
        academyName: DEMO_OFFICER_PROFILE.academyName,
        academySlug: DEMO_OFFICER_PROFILE.academySlug,
        scopes: ["members.read", "courses.read", "compliance.read"],
        returnUrl: "https://classen.nuvolaacademy.com/addons",
      },
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "session_failed" }, { status: 500 });
  }
}
