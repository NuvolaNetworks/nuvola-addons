import { cookies } from "next/headers";
import RollCallWorkspace, { type SupervisorContext } from "../components/RollCallWorkspace.tsx";
import {
  getStoreStats,
  listAttendance,
  listBriefings,
  listReceipts,
} from "../lib/briefings/store.ts";
import {
  NUVOLA_SESSION_COOKIE,
  verifyNuvolaSessionToken,
} from "../lib/nuvola/token.ts";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const rawSessionCookie = cookieStore.get(NUVOLA_SESSION_COOKIE)?.value;

  let supervisor: SupervisorContext = {
    authenticated: false,
    mode: "demo_supervisor",
    user_name: "Sgt. Elena Morales (Demo Mode)",
    user_email: "emorales@classenpd.example.gov",
    corporation_name: "Classen Police Department (Preview)",
    membership: "supervisor",
    granted_scopes: ["courses.read", "members.read", "member_data.write"],
  };

  if (rawSessionCookie) {
    try {
      const claims = verifyNuvolaSessionToken(decodeURIComponent(rawSessionCookie));
      supervisor = {
        authenticated: true,
        mode: "nuvola_sso",
        user_name: claims.user_name,
        user_email: claims.user_email,
        corporation_name: claims.corporation_name,
        membership: claims.membership,
        granted_scopes: claims.granted_scopes,
      };
    } catch {
      // Invalid or expired session cookie falls back cleanly to Preview / Demo Supervisor Mode
    }
  }

  return (
    <RollCallWorkspace
      initialSupervisor={supervisor}
      initialBriefings={listBriefings()}
      initialAttendance={listAttendance()}
      initialReceipts={listReceipts(40)}
      initialStats={getStoreStats()}
    />
  );
}
