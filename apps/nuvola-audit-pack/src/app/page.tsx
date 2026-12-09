import { AuditPackDashboard } from "@/components/AuditPackDashboard";
import {
  DEFAULT_AGENCY_ID,
  getAgencyComplianceSummary,
  listAgencyNudges,
  listAgencyReceipts,
  listSeedAgencies,
} from "@/lib/audit/store";
import { getServerNuvolaSession } from "@/lib/nuvola/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getServerNuvolaSession();
  const mode = session ? "verified_sso" : "demo";
  const agencyId = session?.agency_id ?? DEFAULT_AGENCY_ID;
  const agencyName = session?.agency_name;

  const summary = getAgencyComplianceSummary(agencyId, agencyName);
  const nudges = listAgencyNudges(summary.agency.id);
  const receipts = listAgencyReceipts(summary.agency.id);
  const agencies = mode === "demo" ? listSeedAgencies() : [];

  return (
    <AuditPackDashboard
      initialMode={mode}
      initialSession={
        session
          ? {
              academy_id: session.academy_id,
              academy_name: session.academy_name,
              agency_id: session.agency_id,
              agency_name: session.agency_name,
              user_name: session.user_name,
              role: session.role,
              scopes: session.scopes,
            }
          : null
      }
      initialAgencies={agencies}
      initialSummary={summary}
      initialNudges={nudges}
      initialReceipts={receipts}
    />
  );
}
