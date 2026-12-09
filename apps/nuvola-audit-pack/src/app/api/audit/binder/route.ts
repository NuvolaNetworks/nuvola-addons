import { generateInspectionBinder } from "../../../../lib/audit/store.ts";
import { resolveRequestContext } from "../../../../lib/nuvola/request-context.ts";

export async function POST(request: Request): Promise<Response> {
  let body: { agencyId?: string; requestedBy?: string } = {};
  try {
    body = (await request.json()) as { agencyId?: string; requestedBy?: string };
  } catch {
    body = {};
  }

  const ctx = resolveRequestContext(request, body.agencyId);
  const { binder, receipt } = generateInspectionBinder({
    agencyId: ctx.agencyId,
    agencyName: ctx.agencyName,
    requestedBy: body.requestedBy?.trim() || ctx.actorName,
    source: "ui",
  });

  return Response.json({
    ok: true,
    binder,
    receipt,
  });
}
