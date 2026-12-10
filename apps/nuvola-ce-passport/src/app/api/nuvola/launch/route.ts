import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  NuvolaTokenError,
  signNuvolaSessionToken,
  verifyNuvolaLaunchToken,
} from "../../../../lib/nuvola/token.ts";

function extractTokenFromUrl(request: Request): string | null {
  const url = new URL(request.url);
  return url.searchParams.get("token") || url.searchParams.get("nuvola_token");
}

function exchangeLaunchToken(token: string) {
  const verified = verifyNuvolaLaunchToken(token);
  const sessionJwt = signNuvolaSessionToken({
    sub: verified.sub,
    tenantKey: verified.tenantKey,
    corporationId: verified.corporationId,
    agencyId: verified.agencyId,
    academyId: verified.academyId,
    academySlug: verified.academySlug,
    academyName: verified.academyName,
    memberId: verified.memberId,
    memberName: verified.memberName,
    memberEmail: verified.memberEmail,
    badgeNumber: verified.badgeNumber,
    agencyName: verified.agencyName,
    homeState: verified.homeState,
    tcolePid: verified.tcolePid,
    scopes: verified.scopes,
    returnUrl: verified.returnUrl,
  });

  return {
    verified,
    sessionJwt,
    cookieHeader: buildSessionCookieHeader(sessionJwt),
  };
}

export async function GET(request: Request): Promise<Response> {
  const token = extractTokenFromUrl(request);
  if (!token) {
    return Response.json(
      {
        ok: false,
        error: "missing_launch_token",
        message: "Missing signed Nuvola launch token (?token=...).",
      },
      { status: 401 }
    );
  }

  try {
    const { cookieHeader } = exchangeLaunchToken(token);
    const redirectUrl = new URL("/", request.url);
    return new Response(null, {
      status: 302,
      headers: {
        Location: redirectUrl.toString(),
        "Set-Cookie": cookieHeader,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const isTokenErr = err instanceof NuvolaTokenError;
    const status = isTokenErr && err.code === "MISSING_SECRET" ? 500 : 401;
    return Response.json(
      {
        ok: false,
        error: isTokenErr ? err.code : "INVALID_LAUNCH_TOKEN",
        message: err instanceof Error ? err.message : "Launch token verification failed.",
      },
      { status }
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  let token = extractTokenFromUrl(request);
  if (!token) {
    try {
      const body = (await request.json()) as { token?: string; nuvola_token?: string };
      token = body.token ?? body.nuvola_token ?? null;
    } catch {
      token = null;
    }
  }

  if (!token) {
    return Response.json(
      {
        ok: false,
        error: "missing_launch_token",
        message: "Missing signed Nuvola launch token.",
      },
      { status: 401 }
    );
  }

  try {
    const { verified, cookieHeader } = exchangeLaunchToken(token);
    return Response.json(
      {
        ok: true,
        mode: "authenticated",
        redirectTo: "/",
        session: {
          mode: "authenticated",
          tenantKey: verified.tenantKey,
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
      },
      {
        status: 200,
        headers: {
          "Set-Cookie": cookieHeader,
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    const isTokenErr = err instanceof NuvolaTokenError;
    const status = isTokenErr && err.code === "MISSING_SECRET" ? 500 : 401;
    return Response.json(
      {
        ok: false,
        error: isTokenErr ? err.code : "INVALID_LAUNCH_TOKEN",
        message: err instanceof Error ? err.message : "Launch token verification failed.",
      },
      { status }
    );
  }
}

export async function DELETE(): Promise<Response> {
  return Response.json(
    { ok: true, mode: "sandbox" },
    {
      status: 200,
      headers: {
        "Set-Cookie": buildClearSessionCookieHeader(),
        "Cache-Control": "no-store",
      },
    }
  );
}
