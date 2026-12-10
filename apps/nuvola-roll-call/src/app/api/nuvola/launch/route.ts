import {
  NuvolaAuthError,
  buildSessionCookieHeader,
  signNuvolaSessionToken,
  verifyNuvolaLaunchToken,
} from "../../../../lib/nuvola/token.ts";

function exchangeTokenToResponse(token: string, request: Request, preferJson: boolean): Response {
  try {
    const claims = verifyNuvolaLaunchToken(token);
    const sessionToken = signNuvolaSessionToken(claims);
    const cookieHeader = buildSessionCookieHeader(sessionToken);

    if (preferJson) {
      return Response.json(
        {
          ok: true,
          mode: "authenticated",
          redirect_to: "/",
          supervisor: {
            user_id: claims.user_id,
            user_name: claims.user_name,
            user_email: claims.user_email,
            corporation_id: claims.corporation_id,
            corporation_name: claims.corporation_name,
            membership: claims.membership,
            access_source: claims.access_source,
            granted_scopes: claims.granted_scopes,
          },
        },
        {
          status: 200,
          headers: {
            "Set-Cookie": cookieHeader,
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const origin = new URL(request.url).origin;
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/`,
        "Set-Cookie": cookieHeader,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof NuvolaAuthError) {
      return Response.json(
        { ok: false, error: err.message, code: err.code },
        { status: err.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    return Response.json(
      { ok: false, error: "Unable to verify Nuvola launch token", code: "LAUNCH_ERROR" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? url.searchParams.get("launch_token") ?? "";
  if (!token) {
    return Response.json(
      { ok: false, error: "Missing launch token query parameter", code: "MISSING_TOKEN" },
      { status: 400 }
    );
  }
  const accept = request.headers.get("accept") ?? "";
  const preferJson = url.searchParams.get("format") === "json" || accept.includes("application/json");
  return exchangeTokenToResponse(token, request, preferJson);
}

export async function POST(request: Request) {
  let token = "";
  const contentType = request.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { token?: string; launch_token?: string };
      token = body.token ?? body.launch_token ?? "";
    } else if (contentType.includes("application/x-www-form-urlencoded")) {
      const text = await request.text();
      const params = new URLSearchParams(text);
      token = params.get("token") ?? params.get("launch_token") ?? "";
    } else {
      const url = new URL(request.url);
      token = url.searchParams.get("token") ?? "";
    }
  } catch {
    return Response.json(
      { ok: false, error: "Malformed request body", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }

  if (!token) {
    return Response.json(
      { ok: false, error: "Missing Nuvola launch token", code: "MISSING_TOKEN" },
      { status: 400 }
    );
  }

  const accept = request.headers.get("accept") ?? "";
  const preferJson = contentType.includes("application/json") || accept.includes("application/json");
  return exchangeTokenToResponse(token, request, preferJson);
}
