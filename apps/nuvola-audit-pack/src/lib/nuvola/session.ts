import { cookies } from "next/headers";
import {
  NUVOLA_SESSION_COOKIE,
  verifyNuvolaSessionToken,
  type NuvolaSessionClaims,
} from "./token.ts";
import {
  NUVOLA_SANDBOX_COOKIE,
  extractCanonicalTenantKey,
  sanitizeSandboxSid,
} from "./runtime.ts";

export async function getServerNuvolaSession(): Promise<{
  mode: "authenticated" | "sandbox";
  session: NuvolaSessionClaims | null;
  tenantKey: string | null;
  sandboxSid: string | null;
}> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(NUVOLA_SESSION_COOKIE)?.value;
  if (raw) {
    const verified = verifyNuvolaSessionToken(raw);
    if (verified.ok) {
      const tenantKey = extractCanonicalTenantKey(verified.claims);
      if (tenantKey) {
        return {
          mode: "authenticated",
          session: verified.claims,
          tenantKey,
          sandboxSid: null,
        };
      }
    }
  }

  const sandboxSid = sanitizeSandboxSid(cookieStore.get(NUVOLA_SANDBOX_COOKIE)?.value);
  return {
    mode: "sandbox",
    session: null,
    tenantKey: null,
    sandboxSid,
  };
}
