import { AuditPackDashboard } from "@/components/AuditPackDashboard";
import {
  createReadOnlySandboxPreview,
  getAgencyComplianceSummary,
  listAgencyNudges,
  listAgencyReceipts,
} from "@/lib/audit/store";
import { getServerNuvolaSession } from "@/lib/nuvola/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { mode, session, tenantKey, sandboxSid } = await getServerNuvolaSession();

  if (mode === "authenticated" && session && tenantKey) {
    const partitionKey = `tenant:${tenantKey}`;
    const summary = getAgencyComplianceSummary(
      partitionKey,
      session.agency_id || tenantKey,
      session.agency_name
    );
    const nudges = listAgencyNudges(partitionKey);
    const receipts = listAgencyReceipts(partitionKey);

    return (
      <AuditPackDashboard
        initialMode="authenticated"
        initialSession={{
          academy_id: session.academy_id,
          academy_name: session.academy_name,
          agency_id: session.agency_id,
          agency_name: session.agency_name,
          user_name: session.user_name,
          role: session.role,
          scopes: session.scopes,
        }}
        initialSummary={summary}
        initialNudges={nudges}
        initialReceipts={receipts}
      />
    );
  }

  const preview = createReadOnlySandboxPreview(sandboxSid);

  return (
    <AuditPackDashboard
      initialMode="sandbox"
      initialSession={null}
      initialSummary={preview.summary}
      initialNudges={preview.nudges}
      initialReceipts={preview.receipts}
    />
  );
}
