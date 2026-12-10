import {
  getAgencyComplianceSummary,
  listAgencyNudges,
  listAgencyReceipts,
} from "../../../../lib/audit/store.ts";
import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../../lib/nuvola/runtime.ts";

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const summary = getAgencyComplianceSummary(ctx.partitionKey, ctx.agencyId, ctx.agencyName);
    const nudges = listAgencyNudges(ctx.partitionKey);
    const receipts = listAgencyReceipts(ctx.partitionKey);

    return jsonWithNuvolaContext(ctx, {
      ok: true,
      tenantKey: ctx.tenantKey,
      sandboxSessionId: ctx.sandboxSid,
      session: ctx.session
        ? {
            academy_id: ctx.session.academy_id,
            academy_name: ctx.session.academy_name,
            agency_id: ctx.session.agency_id,
            agency_name: ctx.session.agency_name,
            user_name: ctx.session.user_name,
            role: ctx.session.role,
            scopes: ctx.session.scopes,
          }
        : null,
      agencies: [],
      summary,
      nudges,
      receipts,
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Failed to load compliance overview" }, { status: 500 });
  }
}
