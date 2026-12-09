import {
  NUVOLA_SESSION_COOKIE,
  parseCookieHeader,
  verifyNuvolaSessionToken,
  type NuvolaSessionClaims,
} from "./token.ts";
import { DEFAULT_AGENCY_ID } from "../audit/store.ts";

export interface ResolvedRequestContext {
  mode: "verified_sso" | "demo";
  session: NuvolaSessionClaims | null;
  agencyId: string;
  agencyName?: string;
  actorName: string;
}

export function resolveRequestContext(
  request: Request,
  explicitAgencyId?: string | null
): ResolvedRequestContext {
  const cookies = parseCookieHeader(request.headers.get("cookie"));
  const rawSession = cookies[NUVOLA_SESSION_COOKIE];

  if (rawSession) {
    const verified = verifyNuvolaSessionToken(rawSession);
    if (verified.ok) {
      return {
        mode: "verified_sso",
        session: verified.claims,
        agencyId: verified.claims.agency_id,
        agencyName: verified.claims.agency_name,
        actorName: verified.claims.user_name,
      };
    }
  }

  const demoAgencyId = (explicitAgencyId ?? "").trim() || DEFAULT_AGENCY_ID;
  return {
    mode: "demo",
    session: null,
    agencyId: demoAgencyId,
    actorName: "Lt. Hannah Whitaker (Demo Coordinator)",
  };
}
