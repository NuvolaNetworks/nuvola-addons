import { cookies } from "next/headers";
import RollCallWorkspace, { type SupervisorContext } from "../components/RollCallWorkspace.tsx";
import {
  getSandboxSeedPreview,
  getStoreStats,
  listAttendance,
  listBriefings,
  listReceipts,
} from "../lib/briefings/store.ts";
import {
  SANDBOX_COOKIE_NAME,
  isValidSandboxSid,
  resolveSsrRuntimeFromCookies,
} from "../lib/nuvola/runtime.ts";
import { NUVOLA_SESSION_COOKIE } from "../lib/nuvola/token.ts";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const rawSessionCookie = cookieStore.get(NUVOLA_SESSION_COOKIE)?.value;
  const rawSandboxCookie = cookieStore.get(SANDBOX_COOKIE_NAME)?.value;

  const ctx = resolveSsrRuntimeFromCookies({
    rawSessionCookie,
    rawSandboxCookie,
  });

  const supervisor: SupervisorContext = {
    authenticated: ctx.authenticated,
    mode: ctx.mode,
    user_name: ctx.userName,
    user_email: ctx.userEmail,
    corporation_name: ctx.corporationName,
    membership: ctx.membership,
    granted_scopes: ctx.grantedScopes,
  };

  // Avoid allocating an LRU slot for un-cookied initial SSR probes; once browser hydrates,
  // nuvola_sandbox_sid is bound and persisted across reloads.
  if (!ctx.authenticated && !isValidSandboxSid(rawSandboxCookie)) {
    const preview = getSandboxSeedPreview();
    return (
      <RollCallWorkspace
        initialSupervisor={supervisor}
        initialBriefings={preview.briefings}
        initialAttendance={preview.attendance}
        initialReceipts={preview.receipts}
        initialStats={preview.stats}
      />
    );
  }

  return (
    <RollCallWorkspace
      initialSupervisor={supervisor}
      initialBriefings={listBriefings(ctx.partitionKey)}
      initialAttendance={listAttendance(ctx.partitionKey)}
      initialReceipts={listReceipts(ctx.partitionKey, 40)}
      initialStats={getStoreStats(ctx.partitionKey)}
    />
  );
}
