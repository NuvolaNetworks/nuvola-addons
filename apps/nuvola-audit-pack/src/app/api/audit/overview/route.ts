import {
  getAgencyComplianceSummary,
  listAgencyNudges,
  listAgencyReceipts,
  listSeedAgencies,
} from "../../../../lib/audit/store.ts";
import { resolveRequestContext } from "../../../../lib/nuvola/request-context.ts";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const requestedAgency = url.searchParams.get("agencyId");
  const ctx = resolveRequestContext(request, requestedAgency);

  const summary = getAgencyComplianceSummary(ctx.agencyId, ctx.agencyName);
  const nudges = listAgencyNudges(summary.agency.id);
  const receipts = listAgencyReceipts(summary.agency.id);

  return Response.json({
    ok: true,
    mode: ctx.mode,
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
    agencies: ctx.mode === "demo" ? listSeedAgencies() : [],
    summary,
    nudges,
    receipts,
  });
}
