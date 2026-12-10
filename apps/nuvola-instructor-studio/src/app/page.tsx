import { cookies } from "next/headers";
import InstructorStudioApp from "../components/InstructorStudioApp";
import {
  getSandboxSeedPreview,
  listDemandRadar,
  listDrafts,
  listReceipts,
} from "../lib/domain/store.ts";
import {
  SANDBOX_COOKIE_NAME,
  isValidSandboxSid,
  resolveSsrRuntimeFromCookies,
} from "../lib/nuvola/runtime.ts";
import { NUVOLA_SESSION_COOKIE } from "../lib/nuvola/token.ts";
import type { StudioSessionView } from "../lib/domain/types.ts";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const rawSession = cookieStore.get(NUVOLA_SESSION_COOKIE)?.value;
  const rawSandbox = cookieStore.get(SANDBOX_COOKIE_NAME)?.value;

  const ctx = resolveSsrRuntimeFromCookies({
    rawSessionCookie: rawSession,
    rawSandboxCookie: rawSandbox,
  });

  const session: StudioSessionView = {
    authenticated: ctx.authenticated,
    mode: ctx.mode,
    academyId: ctx.academyId,
    academyName: ctx.academyName,
    agencyName: ctx.agencyName,
    instructorName: ctx.instructorName,
    instructorEmail: ctx.instructorEmail,
    role: ctx.role,
    poolStatus: ctx.poolStatus,
    scopes: ctx.scopes,
  };

  if (!ctx.authenticated && !isValidSandboxSid(rawSandbox)) {
    const preview = getSandboxSeedPreview();
    return (
      <InstructorStudioApp
        initialSession={session}
        initialDemandGaps={preview.demandGaps}
        initialDrafts={preview.drafts}
        initialReceipts={preview.receipts}
      />
    );
  }

  return (
    <InstructorStudioApp
      initialSession={session}
      initialDemandGaps={listDemandRadar(ctx.partitionKey)}
      initialDrafts={listDrafts(ctx.partitionKey)}
      initialReceipts={listReceipts(ctx.partitionKey)}
    />
  );
}
