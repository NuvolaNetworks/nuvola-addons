import {
  buildClearSessionCookieHeader,
  resolveSessionFromRequest,
} from "../../../../lib/nuvola/token.ts";
import type { StudioSessionView } from "../../../../lib/domain/types.ts";

export async function GET(request: Request): Promise<Response> {
  const resolved = resolveSessionFromRequest(request);

  if (resolved.authenticated) {
    const s = resolved.session;
    const view: StudioSessionView = {
      authenticated: true,
      mode: "nuvola_sso",
      academyId: s.academy_id,
      academyName: s.academy_name,
      agencyName: s.agency_name,
      instructorName: s.user_name,
      instructorEmail: s.user_email,
      role: s.role,
      poolStatus: s.pool_status,
      scopes: s.scopes,
    };
    return Response.json({ ok: true, session: view }, { headers: { "Cache-Control": "no-store" } });
  }

  const preview: StudioSessionView = {
    authenticated: false,
    mode: "demo_preview",
    academyId: "classen-academy-demo",
    academyName: "Nuvola Academy (Preview Mode)",
    agencyName: "Classen Law Enforcement Training Center",
    instructorName: "Sgt. Jordan Ramirez (Demo TCOLE SME)",
    instructorEmail: "j.ramirez@nuvolaacademy.com",
    role: "pool_instructor",
    poolStatus: "demo",
    scopes: ["courses.read", "member_data.write"],
  };

  return Response.json({ ok: true, session: preview }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(): Promise<Response> {
  return Response.json(
    { ok: true, cleared: true },
    {
      headers: {
        "Set-Cookie": buildClearSessionCookieHeader(),
        "Cache-Control": "no-store",
      },
    }
  );
}
