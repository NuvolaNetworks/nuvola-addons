import {
  NUVOLA_SESSION_COOKIE,
  buildSessionCookieHeader,
  createNuvolaSessionToken,
  verifyNuvolaLaunchToken,
} from "../../../../lib/nuvola/token.ts";

function sanitizeReturnTo(raw: string | null): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/";
  }
  return trimmed;
}

function exchangeLaunchToken(
  token: string,
  requestUrl: string,
  responseKind: "redirect" | "json",
  returnToRaw: string | null
): Response {
  const verified = verifyNuvolaLaunchToken(token);
  if (!verified.ok) {
    return Response.json(
      {
        ok: false,
        error: verified.error,
        code: verified.code,
      },
      { status: verified.status }
    );
  }

  const { token: sessionToken, claims } = createNuvolaSessionToken(verified.claims);
  const secure = requestUrl.startsWith("https://") || process.env.NODE_ENV === "production";
  const setCookie = buildSessionCookieHeader(sessionToken, { secure });
  const redirectPath = sanitizeReturnTo(returnToRaw);

  if (responseKind === "redirect") {
    const location = new URL(redirectPath, requestUrl).toString();
    return new Response(null, {
      status: 302,
      headers: {
        Location: location,
        "Set-Cookie": setCookie,
        "Cache-Control": "no-store",
      },
    });
  }

  return Response.json(
    {
      ok: true,
      mode: "authenticated",
      redirectTo: redirectPath,
      session: {
        academy_id: claims.academy_id,
        academy_slug: claims.academy_slug,
        academy_name: claims.academy_name,
        agency_id: claims.agency_id,
        agency_name: claims.agency_name,
        user_name: claims.user_name,
        role: claims.role,
        scopes: claims.scopes,
        exp: claims.exp,
      },
    },
    {
      status: 200,
      headers: {
        "Set-Cookie": setCookie,
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? url.searchParams.get("nuvola_token") ?? "";
  const returnTo = url.searchParams.get("returnTo");

  if (!token) {
    return Response.json(
      {
        ok: false,
        error: "Missing 'token' query parameter for Nuvola SSO launch.",
        code: "token_missing",
      },
      { status: 401 }
    );
  }

  return exchangeLaunchToken(token, request.url, "redirect", returnTo);
}

export async function POST(request: Request): Promise<Response> {
  const contentType = request.headers.get("content-type") ?? "";
  let token = "";
  let returnTo: string | null = null;

  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as {
        token?: unknown;
        nuvola_token?: unknown;
        returnTo?: unknown;
      };
      token =
        typeof body.token === "string"
          ? body.token
          : typeof body.nuvola_token === "string"
            ? body.nuvola_token
            : "";
      returnTo = typeof body.returnTo === "string" ? body.returnTo : null;
    } else if (contentType.includes("application/x-www-form-urlencoded")) {
      const form = await request.formData();
      token = String(form.get("token") ?? form.get("nuvola_token") ?? "");
      const rawReturn = form.get("returnTo");
      returnTo = typeof rawReturn === "string" ? rawReturn : null;
    } else {
      const url = new URL(request.url);
      token = url.searchParams.get("token") ?? url.searchParams.get("nuvola_token") ?? "";
      returnTo = url.searchParams.get("returnTo");
    }
  } catch {
    return Response.json(
      { ok: false, error: "Invalid launch request body.", code: "invalid_body" },
      { status: 400 }
    );
  }

  if (!token) {
    return Response.json(
      { ok: false, error: "Missing Nuvola launch token.", code: "token_missing" },
      { status: 401 }
    );
  }

  return exchangeLaunchToken(token, request.url, "json", returnTo);
}

export async function DELETE(): Promise<Response> {
  return Response.json(
    { ok: true, mode: "sandbox" },
    {
      status: 200,
      headers: {
        "Set-Cookie": `${NUVOLA_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
        "Cache-Control": "no-store",
      },
    }
  );
}
