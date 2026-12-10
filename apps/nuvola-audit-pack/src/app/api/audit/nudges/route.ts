import {
  draftOfficerNudgeWithQwen,
  listAgencyNudges,
} from "../../../../lib/audit/store.ts";
import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../../lib/nuvola/runtime.ts";

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    return jsonWithNuvolaContext(ctx, {
      ok: true,
      agencyId: ctx.agencyId,
      nudges: listAgencyNudges(ctx.partitionKey),
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Failed to list nudges" }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    let body: { officerId?: string; customNote?: string; draftedBy?: string };
    try {
      body = (await request.json()) as {
        officerId?: string;
        customNote?: string;
        draftedBy?: string;
      };
    } catch {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const officerId = typeof body.officerId === "string" ? body.officerId.trim() : "";
    if (!officerId) {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: "officerId is required." },
        { status: 400 }
      );
    }

    const result = await draftOfficerNudgeWithQwen({
      partitionKey: ctx.partitionKey,
      mode: ctx.mode,
      requestHeaders: ctx.requestHeaders,
      officerId,
      agencyId: ctx.agencyId,
      agencyName: ctx.agencyName,
      customNote: body.customNote,
      draftedBy: body.draftedBy?.trim() || ctx.actorName,
      source: "ui",
    });

    if (!result.ok) {
      return jsonWithNuvolaContext(ctx, { ok: false, error: result.error }, { status: result.status });
    }

    return jsonWithNuvolaContext(
      ctx,
      {
        ok: true,
        autoSent: false,
        nudge: result.nudge,
        receipt: result.receipt,
      },
      { status: 201 }
    );
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Failed to draft officer nudge" }, { status: 500 });
  }
}
