import { cookies } from "next/headers";
import {
  NUVOLA_SESSION_COOKIE,
  verifyNuvolaSessionToken,
  type NuvolaSessionClaims,
} from "./token.ts";

export async function getServerNuvolaSession(): Promise<NuvolaSessionClaims | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(NUVOLA_SESSION_COOKIE)?.value;
  if (!raw) {
    return null;
  }
  const verified = verifyNuvolaSessionToken(raw);
  if (!verified.ok) {
    return null;
  }
  return verified.claims;
}
