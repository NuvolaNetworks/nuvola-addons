import { cookies } from "next/headers";
import PassportWorkspace from "../components/PassportWorkspace.tsx";
import {
  NUVOLA_SESSION_COOKIE,
  verifyNuvolaSessionToken,
} from "../lib/nuvola/token.ts";
import { evaluateReciprocity } from "../lib/reciprocity/engine.ts";
import {
  APPROVAL_ROUTE_LABELS,
  STATE_POST_RULES,
  SUPPORTED_STATE_CODES,
} from "../lib/reciprocity/states.ts";
import {
  DEMO_OFFICER_PROFILE,
  listApprovals,
  listCertificates,
  listPackets,
  listReceipts,
} from "../lib/reciprocity/store.ts";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const rawSession = cookieStore.get(NUVOLA_SESSION_COOKIE)?.value;

  let sessionMode: "verified_nuvola_sso" | "demo_officer_preview" =
    "demo_officer_preview";
  let session = {
    memberId: DEMO_OFFICER_PROFILE.memberId,
    officerName: DEMO_OFFICER_PROFILE.officerName,
    memberEmail: DEMO_OFFICER_PROFILE.memberEmail,
    badgeNumber: DEMO_OFFICER_PROFILE.badgeNumber,
    tcolePid: DEMO_OFFICER_PROFILE.tcolePid,
    agencyName: DEMO_OFFICER_PROFILE.originatingAgency,
    homeState: DEMO_OFFICER_PROFILE.homeState,
    academyName: DEMO_OFFICER_PROFILE.academyName,
    academySlug: DEMO_OFFICER_PROFILE.academySlug,
    scopes: ["members.read", "courses.read", "compliance.read"],
    returnUrl: "https://classen.nuvolaacademy.com/addons",
  };

  if (rawSession) {
    try {
      const verified = verifyNuvolaSessionToken(rawSession);
      sessionMode = "verified_nuvola_sso";
      session = {
        memberId: verified.memberId,
        officerName: verified.memberName,
        memberEmail: verified.memberEmail,
        badgeNumber: verified.badgeNumber,
        tcolePid: verified.tcolePid,
        agencyName: verified.agencyName,
        homeState: verified.homeState,
        academyName: verified.academyName,
        academySlug: verified.academySlug,
        scopes: verified.scopes,
        returnUrl: verified.returnUrl,
      };
    } catch {
      // Fall back cleanly to demo preview mode if cookie expired or secret rotated
    }
  }

  const certificates = listCertificates();
  const initialState = "MO" as const;
  const initialAnalysis = evaluateReciprocity(certificates, initialState);
  const statesOverview = SUPPORTED_STATE_CODES.map((code) => {
    const evaluated = evaluateReciprocity(certificates, code);
    const rule = STATE_POST_RULES[code];
    return {
      code,
      name: rule.name,
      postAuthority: rule.postAuthority,
      requiredHours: rule.requiredHours,
      cycleLabel: rule.cycleLabel,
      acceptedRoutes: rule.acceptedRoutes,
      preferredRoute: rule.preferredRoute,
      preferredRouteLabel: APPROVAL_ROUTE_LABELS[rule.preferredRoute],
      projectedAcceptedHours: evaluated.projectedAcceptedHours,
      readinessPercent: evaluated.readinessPercent,
      missingTopicCount: evaluated.missingTopics.length,
      status: evaluated.status,
    };
  });

  return (
    <PassportWorkspace
      initialSessionMode={sessionMode}
      initialSession={session}
      initialState={initialState}
      initialAnalysis={initialAnalysis}
      initialStatesOverview={statesOverview}
      initialRouteLabels={APPROVAL_ROUTE_LABELS}
      initialPackets={listPackets()}
      initialApprovals={listApprovals()}
      initialReceipts={listReceipts()}
    />
  );
}
