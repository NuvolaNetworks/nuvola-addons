import {
  jsonWithRuntime,
  resolveRequestRuntime,
  runtimeAuthErrorResponse,
} from "../../../../lib/nuvola/runtime.ts";
import { buildClearSessionCookieHeader } from "../../../../lib/nuvola/token.ts";
import type { StudioSessionView } from "../../../../lib/domain/types.ts";

export async function GET(request?: Request): Promise<Response> {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return runtimeAuthErrorResponse(err);
  }

  const view: StudioSessionView = {
    authenticated: ctx.authenticated,
    mode: ctx.mode,
    academyId: ctx.academyId,
    academyName: ctx.academyName,
    agencyName: ctx.agencyName,
    instructorName: ctx.instructorName,
    instructorEmail: ctx.instructorEmail,
    role: ctx.role,
    poolStatus: ctx.poolStatus,
    scopes: ctx.scopes,
  };

  return jsonWithRuntime(ctx, { ok: true, session: view });
}

export async function DELETE(): Promise<Response> {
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
