import {
  authErrorResponse,
  jsonWithRuntime,
  resolveRequestRuntime,
} from "../../../../lib/nuvola/runtime.ts";
import { buildClearSessionCookieHeader } from "../../../../lib/nuvola/token.ts";

export async function GET(request?: Request) {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return authErrorResponse(err);
  }

  return jsonWithRuntime(ctx, {
    authenticated: ctx.authenticated,
    supervisor: {
      user_id: ctx.userId,
      user_name: ctx.userName,
      user_email: ctx.userEmail,
      corporation_id: ctx.corporationId,
      corporation_name: ctx.corporationName,
      membership: ctx.membership,
      access_source: ctx.accessSource,
      granted_scopes: ctx.grantedScopes,
    },
    addons_marketplace_url: "https://classen.nuvolaacademy.com/addons",
  });
}

export async function DELETE() {
  return Response.json(
    { ok: true, cleared: true, mode: "sandbox" },
    {
      headers: {
        "Set-Cookie": buildClearSessionCookieHeader(),
        "Cache-Control": "no-store",
      },
    }
  );
}
