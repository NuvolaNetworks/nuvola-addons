import {
  buildClearSessionCookieHeader,
  readSessionFromRequest,
} from "../../../../lib/nuvola/token.ts";

export async function GET(request: Request) {
  const session = readSessionFromRequest(request);
  if (!session) {
    return Response.json(
      {
        authenticated: false,
        mode: "demo_supervisor",
        supervisor: {
          user_id: "demo-sgt-01",
          user_name: "Sgt. Elena Morales (Demo Mode)",
          user_email: "emorales@classenpd.example.gov",
          corporation_id: "agency-classen-pd",
          corporation_name: "Classen Police Department (Preview)",
          membership: "supervisor",
          access_source: "preview",
          granted_scopes: ["courses.read", "members.read", "member_data.write"],
        },
        addons_marketplace_url: "https://classen.nuvolaacademy.com/addons",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  return Response.json(
    {
      authenticated: true,
      mode: "nuvola_sso",
      supervisor: {
        user_id: session.user_id,
        user_name: session.user_name,
        user_email: session.user_email,
        corporation_id: session.corporation_id,
        corporation_name: session.corporation_name,
        membership: session.membership,
        access_source: session.access_source,
        granted_scopes: session.granted_scopes,
      },
      addons_marketplace_url: "https://classen.nuvolaacademy.com/addons",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE() {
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
