import { generateInspectionBinder } from "../../../../lib/audit/store.ts";
import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../../lib/nuvola/runtime.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    let body: { requestedBy?: string } = {};
    try {
      body = (await request.json()) as { requestedBy?: string };
    } catch {
      body = {};
    }

    const { binder, receipt } = generateInspectionBinder({
      partitionKey: ctx.partitionKey,
      agencyId: ctx.agencyId,
      agencyName: ctx.agencyName,
      requestedBy: body.requestedBy?.trim() || ctx.actorName,
      source: "ui",
    });

    return jsonWithNuvolaContext(ctx, {
      ok: true,
      binder,
      receipt,
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Failed to generate binder" }, { status: 500 });
  }
}
