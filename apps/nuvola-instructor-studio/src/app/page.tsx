import { cookies } from "next/headers";
import InstructorStudioApp from "../components/InstructorStudioApp";
import { listDemandRadar, listDrafts, listReceipts } from "../lib/domain/store.ts";
import { NUVOLA_SESSION_COOKIE, verifyNuvolaSessionToken } from "../lib/nuvola/token.ts";
import type { StudioSessionView } from "../lib/domain/types.ts";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const rawSession = cookieStore.get(NUVOLA_SESSION_COOKIE)?.value;

  let session: StudioSessionView = {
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

  if (rawSession) {
    const verified = verifyNuvolaSessionToken(rawSession);
    if (verified.ok) {
      const c = verified.claims;
      session = {
        authenticated: true,
        mode: "nuvola_sso",
        academyId: c.academy_id,
        academyName: c.academy_name,
        agencyName: c.agency_name,
        instructorName: c.user_name,
        instructorEmail: c.user_email,
        role: c.role,
        poolStatus: c.pool_status,
        scopes: c.scopes,
      };
    }
  }

  const demandGaps = listDemandRadar();
  const drafts = listDrafts();
  const receipts = listReceipts();

  return (
    <InstructorStudioApp
      initialSession={session}
      initialDemandGaps={demandGaps}
      initialDrafts={drafts}
      initialReceipts={receipts}
    />
  );
}
