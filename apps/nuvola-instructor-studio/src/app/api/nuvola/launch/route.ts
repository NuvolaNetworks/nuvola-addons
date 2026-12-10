import {
  buildSessionCookieHeader,
  createNuvolaSessionToken,
  verifyNuvolaLaunchToken,
} from "../../../../lib/nuvola/token.ts";

function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return "/?nuvola_launched=1";
  }
  return rawNext;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get("token")?.trim() ?? "";
  const nextPath = sanitizeNextPath(url.searchParams.get("next"));

  if (!token) {
    return Response.json(
      {
        ok: false,
        code: "token_missing",
        error: "Missing Nuvola launch token query parameter (?token=...).",
      },
      { status: 401 }
    );
  }

  const verified = verifyNuvolaLaunchToken(token);
  if (!verified.ok) {
    return Response.json(
      {
        ok: false,
        code: verified.code,
        error: verified.error,
      },
      { status: verified.status }
    );
  }

  const { token: sessionToken } = createNuvolaSessionToken(verified.claims);
  const cookieHeader = buildSessionCookieHeader(sessionToken);

  return new Response(null, {
    status: 302,
    headers: {
      Location: nextPath,
      "Set-Cookie": cookieHeader,
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: { token?: unknown; next?: unknown };
  try {
    body = (await request.json()) as { token?: unknown; next?: unknown };
  } catch {
    return Response.json(
      {
        ok: false,
        code: "invalid_json",
        error: "Request body must be valid JSON with a 'token' string.",
      },
      { status: 400 }
    );
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  const nextPath = sanitizeNextPath(typeof body.next === "string" ? body.next : null);

  if (!token) {
    return Response.json(
      {
        ok: false,
        code: "token_missing",
        error: "Missing Nuvola launch token in request body.",
      },
      { status: 401 }
    );
  }

  const verified = verifyNuvolaLaunchToken(token);
  if (!verified.ok) {
    return Response.json(
      {
        ok: false,
        code: verified.code,
        error: verified.error,
      },
      { status: verified.status }
    );
  }

  const { token: sessionToken, claims } = createNuvolaSessionToken(verified.claims);
  const cookieHeader = buildSessionCookieHeader(sessionToken);

  return Response.json(
    {
      ok: true,
      mode: "authenticated",
      redirectTo: nextPath,
      session: {
        academyId: claims.academy_id,
        academyName: claims.academy_name,
        agencyName: claims.agency_name,
        instructorName: claims.user_name,
        instructorEmail: claims.user_email,
        role: claims.role,
        poolStatus: claims.pool_status,
        scopes: claims.scopes,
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
