import {
  NUVOLA_SESSION_COOKIE,
  NuvolaAuthError,
  buildOfficerKey,
  extractTenantIdClaim,
  signNuvolaSessionToken,
  verifyNuvolaLaunchToken,
} from "../../../../lib/nuvola/token.ts";
import { ensureOfficerProfile } from "../../../../lib/promo/store.ts";

function buildSessionCookieHeader(token: string, maxAgeSeconds = 8 * 3600): string {
  const parts = [
    `${NUVOLA_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (process.env.NODE_ENV === "production") {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export async function POST(request: Request): Promise<Response> {
  try {
    let rawToken: string | null = null;
    const url = new URL(request.url);
    rawToken = url.searchParams.get("nuvola_token") || url.searchParams.get("token");

    if (!rawToken) {
      const contentType = request.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const body = (await request.json().catch(() => null)) as
          | { token?: unknown; nuvola_token?: unknown }
          | null;
        if (typeof body?.nuvola_token === "string") {
          rawToken = body.nuvola_token;
        } else if (typeof body?.token === "string") {
          rawToken = body.token;
        }
      }
    }

    if (!rawToken || !rawToken.trim()) {
      return Response.json(
        { ok: false, error: "Missing nuvola_token launch credential", code: "MISSING_TOKEN" },
        { status: 400 }
      );
    }

    const launchClaims = verifyNuvolaLaunchToken(rawToken);
    const sessionToken = signNuvolaSessionToken(launchClaims);
    const tenantKey = extractTenantIdClaim(launchClaims);
    const partitionKey = `tenant:${tenantKey}`;

    const officerKey = buildOfficerKey(tenantKey, launchClaims.user_id);
    ensureOfficerProfile(partitionKey, officerKey, {
      officerName: launchClaims.user_name,
      academyName: launchClaims.corporation_name,
    });

    const headers = new Headers({
      "Content-Type": "application/json",
      "Set-Cookie": buildSessionCookieHeader(sessionToken),
      "Cache-Control": "no-store",
    });

    return new Response(
      JSON.stringify({
        ok: true,
        mode: "authenticated",
        redirectTo: "/",
        session: {
          officerKey,
          tenantKey,
          user_id: launchClaims.user_id,
          user_name: launchClaims.user_name,
          user_email: launchClaims.user_email,
          corporation_id: launchClaims.corporation_id,
          corporation_name: launchClaims.corporation_name,
          membership: launchClaims.membership,
          access_source: launchClaims.access_source,
          granted_scopes: launchClaims.granted_scopes,
          plugin_slug: launchClaims.plugin_slug,
        },
      }),
      { status: 200, headers }
    );
  } catch (err) {
    if (err instanceof NuvolaAuthError) {
      return Response.json(
        { ok: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return Response.json(
      { ok: false, error: "Unexpected error verifying Nuvola launch token", code: "LAUNCH_FAILED" },
      { status: 500 }
    );
  }
}

export async function DELETE(): Promise<Response> {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Set-Cookie": `${NUVOLA_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    "Cache-Control": "no-store",
  });
  return new Response(JSON.stringify({ ok: true, mode: "sandbox" }), { status: 200, headers });
}
