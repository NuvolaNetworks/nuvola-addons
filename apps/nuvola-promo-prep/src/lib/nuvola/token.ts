import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const NUVOLA_LAUNCH_PURPOSE = "nuvola:plugin:launch" as const;
export const NUVOLA_CALL_PURPOSE = "nuvola:plugin:call" as const;
export const NUVOLA_SESSION_PURPOSE = "nuvola:addon:session" as const;
export const NUVOLA_SESSION_COOKIE = "nuvola_addon_session" as const;

export const PLUGIN_SLUG = "nuvola-promo-prep" as const;

/**
 * A token whose `plugin_slug` claim is absent/empty is accepted (it defaults to
 * this plugin). A token that DOES carry a `plugin_slug` must match this app's
 * slug, otherwise it was minted for a different Nuvola app and is rejected with
 * HTTP 401.
 */
function ensurePluginSlug(claims: { plugin_slug?: string }): void {
  const raw = claims.plugin_slug;
  if (raw === undefined || raw === null || raw === "") {
    return;
  }
  if (typeof raw !== "string" || raw !== PLUGIN_SLUG) {
    throw new NuvolaAuthError(
      "Token plugin_slug does not match this app.",
      401,
      "plugin_slug_mismatch"
    );
  }
}

export interface NuvolaLaunchClaims {
  purpose: typeof NUVOLA_LAUNCH_PURPOSE;
  jti: string;
  plugin_listing_id: string | number;
  plugin_slug: string;
  corporation_id: string | number;
  corporation_name: string;
  academy_id?: string | number;
  agency_id?: string | number;
  user_id: string | number;
  user_name: string;
  user_email: string;
  membership: string;
  access_source: string;
  granted_scopes: string[];
  scopes?: string[];
  iat: number;
  exp: number;
  [key: string]: unknown;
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
  user_name?: string;
  corporation_name?: string;
  membership: string;
  granted_scopes: string[];
  scopes?: string[];
  iat: number;
  exp: number;
  [key: string]: unknown;
}

export interface NuvolaSessionClaims {
  purpose: typeof NUVOLA_SESSION_PURPOSE;
  jti: string;
  plugin_listing_id: string | number;
  plugin_slug: string;
  corporation_id: string | number;
  corporation_name: string;
  academy_id?: string | number;
  agency_id?: string | number;
  user_id: string | number;
  user_name: string;
  user_email: string;
  membership: string;
  access_source: string;
  granted_scopes: string[];
  iat: number;
  exp: number;
  [key: string]: unknown;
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

function normalizeScopesClaim(claims: Record<string, unknown>): string[] {
  const raw = claims.granted_scopes ?? claims.scopes ?? claims.scope;
  if (Array.isArray(raw) && raw.every((s) => typeof s === "string")) {
    return raw.map((s) => s.trim()).filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    return raw
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  throw new NuvolaAuthError("Missing or malformed granted_scopes claim", 401, "INVALID_SCOPES");
}

export function extractTenantIdClaim(claims: Record<string, unknown>): string {
  const raw = claims.corporation_id || claims.academy_id || claims.agency_id;
  if (raw === undefined || raw === null) return "";
  return String(raw).trim();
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

  const iat = typeof claims.iat === "number" && Number.isFinite(claims.iat) ? claims.iat : nowSec;
  if (iat > nowSec + CLOCK_SKEW_SECONDS) {
    throw new NuvolaAuthError("Nuvola token issued in the future", 401, "INVALID_IAT_FUTURE");
  }

  const grantedScopes = normalizeScopesClaim(claims);
  claims.iat = iat;
  claims.granted_scopes = grantedScopes;

  return claims as unknown as T;
}

export function verifyNuvolaLaunchToken(token: string, secret?: string, nowSec?: number): NuvolaLaunchClaims {
  const claims = verifyHs256Jwt<NuvolaLaunchClaims>(token, NUVOLA_LAUNCH_PURPOSE, secret, nowSec);
  ensurePluginSlug(claims);
  const tenantId = extractTenantIdClaim(claims);
  const userId = claims.user_id ?? claims.sub ?? claims.member_id;
  if (!tenantId || !userId) {
    throw new NuvolaAuthError("Launch token missing required identity claims", 401, "INCOMPLETE_LAUNCH_CLAIMS");
  }
  return {
    ...claims,
    jti: String(claims.jti || randomUUID()),
    plugin_listing_id: claims.plugin_listing_id ?? PLUGIN_SLUG,
    plugin_slug: String(claims.plugin_slug || PLUGIN_SLUG),
    corporation_id: claims.corporation_id ?? tenantId,
    corporation_name: String(
      claims.corporation_name || claims.academy_name || claims.agency_name || `Agency ${tenantId}`
    ),
    user_id: userId as string | number,
    user_name: String(claims.user_name || claims.member_name || "Nuvola Academy Officer"),
    user_email: String(claims.user_email || claims.member_email || "officer@nuvolaacademy.com"),
    membership: String(claims.membership || "member_monthly"),
    access_source: String(claims.access_source || "nuvola_addons"),
  };
}

export function verifyNuvolaCallToken(token: string, secret?: string, nowSec?: number): NuvolaCallClaims {
  const claims = verifyHs256Jwt<NuvolaCallClaims>(token, NUVOLA_CALL_PURPOSE, secret, nowSec);
  ensurePluginSlug(claims);
  const tenantId = extractTenantIdClaim(claims);
  const userId = claims.user_id ?? claims.sub ?? claims.member_id ?? `${tenantId}:agent`;
  if (!tenantId) {
    throw new NuvolaAuthError("Call token missing required tenant claims", 401, "INCOMPLETE_CALL_CLAIMS");
  }
  return {
    ...claims,
    plugin_call_id: String(claims.plugin_call_id || claims.jti || "call-default"),
    plugin_listing_id: claims.plugin_listing_id ?? PLUGIN_SLUG,
    plugin_slug: String(claims.plugin_slug || PLUGIN_SLUG),
    corporation_id: claims.corporation_id ?? tenantId,
    user_id: userId as string | number,
    membership: String(claims.membership || "agency"),
  };
}

export function signNuvolaSessionToken(
  launchClaims: NuvolaLaunchClaims,
  secret?: string,
  ttlSeconds = 8 * 3600,
  nowSec = Math.floor(Date.now() / 1000)
): string {
  const resolvedSecret = getNuvolaSigningSecret(secret);
  const tenantId = extractTenantIdClaim(launchClaims);
  const sessionPayload: NuvolaSessionClaims = {
    purpose: NUVOLA_SESSION_PURPOSE,
    jti: randomUUID(),
    plugin_listing_id: launchClaims.plugin_listing_id ?? PLUGIN_SLUG,
    plugin_slug: launchClaims.plugin_slug || PLUGIN_SLUG,
    corporation_id: launchClaims.corporation_id ?? tenantId,
    corporation_name: launchClaims.corporation_name || `Agency ${tenantId}`,
    ...(launchClaims.academy_id !== undefined ? { academy_id: launchClaims.academy_id } : {}),
    ...(launchClaims.agency_id !== undefined ? { agency_id: launchClaims.agency_id } : {}),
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
  ensurePluginSlug(claims);
  const tenantId = extractTenantIdClaim(claims);
  const userId = claims.user_id ?? claims.sub ?? claims.member_id;
  if (!userId || !tenantId) {
    throw new NuvolaAuthError("Session token missing officer identity claims", 401, "INCOMPLETE_SESSION_CLAIMS");
  }
  return {
    ...claims,
    corporation_id: claims.corporation_id ?? tenantId,
    user_id: userId as string | number,
  };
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
      // A malformed percent-escape (e.g. a bare '%') makes decodeURIComponent
      // throw URIError. Swallow it so a bad cookie never crashes request parsing.
      const raw = pair.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

export function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.trim().match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function buildOfficerKey(corporationId: string | number, userId: string | number): string {
  return `corp:${String(corporationId)}:user:${String(userId)}`;
}

export function readSessionFromRequest(request: Request): NuvolaSessionClaims | null {
  const cookieVal = parseCookieHeader(request.headers.get("cookie"), NUVOLA_SESSION_COOKIE);
  if (!cookieVal) return null;
  try {
    return verifyNuvolaSessionToken(cookieVal);
  } catch {
    return null;
  }
}
