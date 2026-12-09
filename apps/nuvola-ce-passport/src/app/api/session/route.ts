import { getVerifiedSessionFromCookieHeader } from "../../../lib/nuvola/token.ts";
import { DEMO_OFFICER_PROFILE } from "../../../lib/reciprocity/store.ts";

export async function GET(request: Request): Promise<Response> {
  const verified = getVerifiedSessionFromCookieHeader(
    request.headers.get("cookie")
  );

  if (verified) {
    return Response.json({
      ok: true,
      mode: "verified_nuvola_sso",
      session: {
        memberId: verified.memberId,
        officerName: verified.memberName,
        memberEmail: verified.memberEmail,
        badgeNumber: verified.badgeNumber,
        tcolePid: verified.tcolePid,
        agencyName: verified.agencyName,
        homeState: verified.homeState,
        academyName: verified.academyName,
        academySlug: verified.academySlug,
        scopes: verified.scopes,
        returnUrl: verified.returnUrl,
      },
    });
  }

  return Response.json({
    ok: true,
    mode: "demo_officer_preview",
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
}
