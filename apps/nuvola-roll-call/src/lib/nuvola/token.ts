import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const NUVOLA_LAUNCH_PURPOSE = "nuvola:plugin:launch" as const;
export const NUVOLA_CALL_PURPOSE = "nuvola:plugin:call" as const;
export const NUVOLA_SESSION_PURPOSE = "nuvola:addon:session" as const;
export const NUVOLA_SESSION_COOKIE = "nuvola_addon_session" as const;

export const PLUGIN_SLUG = "nuvola-roll-call" as const;

export interface NuvolaLaunchClaims {
  purpose: typeof NUVOLA_LAUNCH_PURPOSE;
  jti: string;
  plugin_listing_id: string | number;
  plugin_slug: string;
  corporation_id: string | number;
  academy_id?: string | number;
  agency_id?: string | number;
  corporation_name: string;
  user_id: string | number;
  user_name: string;
  user_email: string;
  membership: string;
  access_source: string;
  granted_scopes: string[];
  iat: number;
  exp: number;
}

export interface NuvolaCallClaims {
  purpose: typeof NUVOLA_CALL_PURPOSE;
  plugin_call_id: string;
  plugin_listing_id: string | number;
  plugin_slug: string;
  corporation_id: string | number;
  academy_id?: string | number;
  agency_id?: string | number;
  user_id: string | number;
  membership: string;
  granted_scopes: string[];
  iat: number;
  exp: number;
}

export interface NuvolaSessionClaims {
  purpose: typeof NUVOLA_SESSION_PURPOSE;
  jti: string;
  plugin_listing_id: string | number;
  plugin_slug: string;
  corporation_id: string | number;
  academy_id?: string | number;
  agency_id?: string | number;
  corporation_name: string;
  user_id: string | number;
  user_name: string;
  user_email: string;
  membership: string;
  access_source: string;
  granted_scopes: string[];
  iat: number;
  exp: number;
}

export class NuvolaAuthError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 401, code = "UNAUTHORIZED") {
    super(message);
    this.name = "NuvolaAuthError";
    this.status = status;
    this.code = code;
  }
}

const CLOCK_SKEW_SECONDS = 60;

function assertPluginSlug(claims: { plugin_slug?: unknown }): void {
  if (claims.plugin_slug !== PLUGIN_SLUG) {
    throw new NuvolaAuthError(
      `Token plugin_slug does not match this plugin (${PLUGIN_SLUG})`,
      401,
      "INVALID_PLUGIN_SLUG"
    );
  }
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64url");
}

function base64UrlDecodeToBuffer(segment: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new NuvolaAuthError("Malformed base64url JWT segment", 401, "INVALID_TOKEN_ENCODING");
  }
  return Buffer.from(segment, "base64url");
}

function base64UrlDecodeJson<T>(segment: string): T {
  try {
    const raw = base64UrlDecodeToBuffer(segment).toString("utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("JWT segment must decode to a JSON object");
    }
    return parsed as T;
  } catch (err) {
    if (err instanceof NuvolaAuthError) throw err;
    throw new NuvolaAuthError("Invalid JSON in JWT segment", 401, "INVALID_TOKEN_JSON");
  }
}

export function getNuvolaSigningSecret(explicitSecret?: string): string {
  const secret = (explicitSecret ?? process.env.NUVOLA_PLUGIN_SIGNING_SECRET ?? "").trim();
  if (!secret) {
    throw new NuvolaAuthError(
      "NUVOLA_PLUGIN_SIGNING_SECRET is not configured on this server",
      503,
      "SIGNING_SECRET_UNCONFIGURED"
    );
  }
  return secret;
}

export function signHs256Jwt(payload: Record<string, unknown>, secret: string): string {
  if (!secret || !secret.trim()) {
    throw new NuvolaAuthError("Cannot sign JWT with an empty secret", 503, "SIGNING_SECRET_UNCONFIGURED");
  }
  const headerSegment = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadSegment = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = createHmac("sha256", secret).update(signingInput).digest();
  const signatureSegment = base64UrlEncode(signature);
  return `${signingInput}.${signatureSegment}`;
}

export function verifyHs256Jwt<T extends { purpose: string; iat: number; exp: number; granted_scopes: string[] }>(
  token: string,
  expectedPurpose: string,
  secret?: string,
  nowSec = Math.floor(Date.now() / 1000)
): T {
  if (!token || typeof token !== "string") {
    throw new NuvolaAuthError("Missing Nuvola JWT", 401, "MISSING_TOKEN");
  }

  const trimmed = token.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3) {
    throw new NuvolaAuthError("Invalid JWT structure", 401, "MALFORMED_TOKEN");
  }

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const header = base64UrlDecodeJson<{ alg?: unknown; typ?: unknown }>(headerSegment);

  if (header.alg !== "HS256") {
    throw new NuvolaAuthError("Unsupported JWT algorithm; HS256 required", 401, "INVALID_ALGORITHM");
  }

  const resolvedSecret = getNuvolaSigningSecret(secret);
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const expectedSig = createHmac("sha256", resolvedSecret).update(signingInput).digest();
  const providedSig = base64UrlDecodeToBuffer(signatureSegment);

  if (expectedSig.length !== providedSig.length || !timingSafeEqual(expectedSig, providedSig)) {
    throw new NuvolaAuthError("Invalid JWT signature", 401, "INVALID_SIGNATURE");
  }

  const claims = base64UrlDecodeJson<Record<string, unknown>>(payloadSegment);

  if (claims.purpose !== expectedPurpose) {
    throw new NuvolaAuthError(
      `Invalid token purpose: expected ${expectedPurpose}`,
      401,
      "INVALID_PURPOSE"
    );
  }

  if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp)) {
    throw new NuvolaAuthError("Missing or invalid exp claim", 401, "INVALID_EXP");
  }
  if (nowSec >= claims.exp + CLOCK_SKEW_SECONDS) {
    throw new NuvolaAuthError("Nuvola token has expired", 401, "TOKEN_EXPIRED");
  }

  if (typeof claims.iat !== "number" || !Number.isFinite(claims.iat)) {
    throw new NuvolaAuthError("Missing or invalid iat claim", 401, "INVALID_IAT");
  }
  if (claims.iat > nowSec + CLOCK_SKEW_SECONDS) {
    throw new NuvolaAuthError("Nuvola token issued in the future", 401, "INVALID_IAT_FUTURE");
  }

  const rawScopes = claims.granted_scopes ?? claims.scopes;
  if (!Array.isArray(rawScopes) || !rawScopes.every((s) => typeof s === "string")) {
    throw new NuvolaAuthError("Missing or malformed granted_scopes claim", 401, "INVALID_SCOPES");
  }
  claims.granted_scopes = rawScopes;

  return claims as unknown as T;
}

export function verifyNuvolaLaunchToken(token: string, secret?: string, nowSec?: number): NuvolaLaunchClaims {
  const claims = verifyHs256Jwt<NuvolaLaunchClaims>(token, NUVOLA_LAUNCH_PURPOSE, secret, nowSec);
  assertPluginSlug(claims);
  const orgId = claims.corporation_id || claims.academy_id || claims.agency_id;
  if (!claims.jti || !claims.user_id || !orgId || !claims.plugin_slug) {
    throw new NuvolaAuthError("Launch token missing required identity claims", 401, "INCOMPLETE_LAUNCH_CLAIMS");
  }
  claims.corporation_id = orgId;
  return claims;
}

export function verifyNuvolaCallToken(token: string, secret?: string, nowSec?: number): NuvolaCallClaims {
  const claims = verifyHs256Jwt<NuvolaCallClaims>(token, NUVOLA_CALL_PURPOSE, secret, nowSec);
  assertPluginSlug(claims);
  const orgId = claims.corporation_id || claims.academy_id || claims.agency_id;
  if (!claims.plugin_call_id || !claims.user_id || !orgId || !claims.plugin_slug) {
    throw new NuvolaAuthError("Call token missing required call claims", 401, "INCOMPLETE_CALL_CLAIMS");
  }
  claims.corporation_id = orgId;
  return claims;
}

export function signNuvolaSessionToken(
  launchClaims: NuvolaLaunchClaims,
  secret?: string,
  ttlSeconds = 8 * 3600,
  nowSec = Math.floor(Date.now() / 1000)
): string {
  const resolvedSecret = getNuvolaSigningSecret(secret);
  const orgId = launchClaims.corporation_id || launchClaims.academy_id || launchClaims.agency_id;
  if (!orgId) {
    throw new NuvolaAuthError(
      "Cannot sign session token without corporation_id / academy_id",
      401,
      "INCOMPLETE_LAUNCH_CLAIMS"
    );
  }
  const sessionPayload: NuvolaSessionClaims = {
    purpose: NUVOLA_SESSION_PURPOSE,
    jti: randomUUID(),
    plugin_listing_id: launchClaims.plugin_listing_id,
    plugin_slug: launchClaims.plugin_slug || PLUGIN_SLUG,
    corporation_id: orgId,
    ...(launchClaims.academy_id !== undefined ? { academy_id: launchClaims.academy_id } : {}),
    ...(launchClaims.agency_id !== undefined ? { agency_id: launchClaims.agency_id } : {}),
    corporation_name: launchClaims.corporation_name,
    user_id: launchClaims.user_id,
    user_name: launchClaims.user_name,
    user_email: launchClaims.user_email,
    membership: launchClaims.membership,
    access_source: launchClaims.access_source,
    granted_scopes: [...launchClaims.granted_scopes],
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  return signHs256Jwt(sessionPayload as unknown as Record<string, unknown>, resolvedSecret);
}

export function verifyNuvolaSessionToken(token: string, secret?: string, nowSec?: number): NuvolaSessionClaims {
  const claims = verifyHs256Jwt<NuvolaSessionClaims>(token, NUVOLA_SESSION_PURPOSE, secret, nowSec);
  assertPluginSlug(claims);
  const orgId = claims.corporation_id || claims.academy_id || claims.agency_id;
  if (!claims.user_id || !orgId) {
    throw new NuvolaAuthError("Session token missing supervisor identity claims", 401, "INCOMPLETE_SESSION_CLAIMS");
  }
  claims.corporation_id = orgId;
  return claims;
}

export function hasScopes(granted: readonly string[], required: readonly string[]): boolean {
  if (required.length === 0) return true;
  const grantedSet = new Set(granted.map((s) => s.trim()));
  if (grantedSet.has("*")) return true;
  return required.every((scope) => grantedSet.has(scope));
}

export function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex === -1) continue;
    const key = pair.slice(0, eqIndex).trim();
    if (key === name) {
      try {
        return decodeURIComponent(pair.slice(eqIndex + 1).trim());
      } catch {
        // Malformed percent-encoding (e.g. stray '%'): treat as no usable cookie.
        return null;
      }
    }
  }
  return null;
}

export function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function readSessionFromRequest(request: Request, secret?: string): NuvolaSessionClaims | null {
  const cookieVal = parseCookieHeader(request.headers.get("cookie"), NUVOLA_SESSION_COOKIE);
  if (!cookieVal) return null;
  try {
    return verifyNuvolaSessionToken(cookieVal, secret);
  } catch {
    return null;
  }
}

export function buildSessionCookieHeader(sessionToken: string, maxAgeSeconds = 8 * 3600): string {
  const parts = [
    `${NUVOLA_SESSION_COOKIE}=${encodeURIComponent(sessionToken)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (process.env.NODE_ENV === "production") {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(): string {
  return `${NUVOLA_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
