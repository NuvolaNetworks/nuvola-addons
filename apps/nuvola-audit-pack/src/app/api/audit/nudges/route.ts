import { draftOfficerNudge, listAgencyNudges } from "../../../../lib/audit/store.ts";
import { resolveRequestContext } from "../../../../lib/nuvola/request-context.ts";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const ctx = resolveRequestContext(request, url.searchParams.get("agencyId"));
  return Response.json({
    ok: true,
    agencyId: ctx.agencyId,
    nudges: listAgencyNudges(ctx.agencyId),
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: { officerId?: string; agencyId?: string; customNote?: string; draftedBy?: string };
  try {
    body = (await request.json()) as {
      officerId?: string;
      agencyId?: string;
      customNote?: string;
      draftedBy?: string;
    };
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  const officerId = typeof body.officerId === "string" ? body.officerId.trim() : "";
  if (!officerId) {
    return Response.json({ ok: false, error: "officerId is required." }, { status: 400 });
  }

  const ctx = resolveRequestContext(request, body.agencyId);
  const result = draftOfficerNudge({
    officerId,
    agencyId: ctx.agencyId,
    agencyName: ctx.agencyName,
    customNote: body.customNote,
    draftedBy: body.draftedBy?.trim() || ctx.actorName,
    source: "ui",
  });

  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: result.status });
  }

  return Response.json(
    {
      ok: true,
      autoSent: false,
      nudge: result.nudge,
      receipt: result.receipt,
    },
    { status: 201 }
  );
}
