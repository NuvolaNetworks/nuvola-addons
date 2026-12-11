import { createHmac, timingSafeEqual } from "node:crypto";

export const NUVOLA_PLUGIN_SLUG = "nuvola-instructor-studio" as const;
export const NUVOLA_LAUNCH_PURPOSE = "nuvola:plugin:launch" as const;
export const NUVOLA_CALL_PURPOSE = "nuvola:plugin:call" as const;
export const NUVOLA_SESSION_PURPOSE = "nuvola:addon:session" as const;
export const NUVOLA_SESSION_COOKIE = "nuvola_addon_session" as const;

export const DEFAULT_SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours
export const CLOCK_SKEW_TOLERANCE_SECONDS = 30;

export interface NuvolaBaseClaims {
  sub?: string;
  iss?: string;
  aud?: string | string[];
  iat: number;
  exp: number;
  nbf?: number;
  purpose: string;
  plugin_slug?: string;
  corporation_id?: string | number;
  corporation_name?: string;
  academy_id?: string | number;
  academy_slug?: string;
  academy_name?: string;
  agency_id?: string | number;
  agency_name?: string;
  user_id?: string | number;
  user_name?: string;
  user_email?: string;
  role?: string;
  pool_status?: string;
  scopes?: string[];
  granted_scopes?: string[];
  [key: string]: unknown;
}

export interface NuvolaLaunchClaims extends NuvolaBaseClaims {
  purpose: typeof NUVOLA_LAUNCH_PURPOSE;
  academy_id: string;
  scopes: string[];
}

export interface NuvolaCallClaims extends NuvolaBaseClaims {
  purpose: typeof NUVOLA_CALL_PURPOSE;
  academy_id: string;
  scopes: string[];
}

export interface NuvolaSessionClaims extends NuvolaBaseClaims {
  purpose: typeof NUVOLA_SESSION_PURPOSE;
  sub: string;
  plugin_slug: typeof NUVOLA_PLUGIN_SLUG;
  academy_id: string;
  academy_slug: string;
  academy_name: string;
  agency_id: string;
  agency_name: string;
  user_name: string;
  user_email: string;
  role: string;
  pool_status: "active_pool_sme" | "pro_instructor";
  scopes: string[];
}

export type TokenVerificationResult<T extends NuvolaBaseClaims> =
  | { ok: true; claims: T }
  | { ok: false; error: string; code: string; status: number };

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(segment: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    return null;
  }
  const padded = segment + "=".repeat((4 - (segment.length % 4)) % 4);
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  try {
    return Buffer.from(base64, "base64");
  } catch {
    return null;
  }
}

/**
 * A token whose `plugin_slug` claim is absent/empty is accepted (it defaults to
 * this plugin). A token that DOES carry a `plugin_slug` must match this app's
 * slug, otherwise it was minted for a different Nuvola app and is rejected with
 * HTTP 401.
 */
function ensurePluginSlug<T extends NuvolaBaseClaims>(result: TokenVerificationResult<T>): TokenVerificationResult<T> {
  if (!result.ok) {
    return result;
  }
  const raw = result.claims.plugin_slug;
  if (raw === undefined || raw === null || raw === "") {
    return result;
  }
  if (typeof raw !== "string" || raw !== NUVOLA_PLUGIN_SLUG) {
    return {
      ok: false,
      error: "Token plugin_slug does not match this app.",
      code: "plugin_slug_mismatch",
      status: 401,
    };
  }
  return result;
}

export function getNuvolaSigningSecret(overrideSecret?: string): string {
  return (overrideSecret ?? process.env.NUVOLA_PLUGIN_SIGNING_SECRET ?? "").trim();
}

export function signNuvolaToken(
  claims: Record<string, unknown>,
  options?: { secret?: string; ttlSeconds?: number; nowSeconds?: number }
): string {
  const secret = getNuvolaSigningSecret(options?.secret);
  if (!secret) {
    throw new Error("NUVOLA_PLUGIN_SIGNING_SECRET is not configured");
  }

  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? 300;

  const header = {
    alg: "HS256",
    typ: "JWT",
  };

  const payload: Record<string, unknown> = {
    iat: now,
    exp: now + ttl,
    ...claims,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const signature = createHmac("sha256", secret).update(signingInput).digest();
  const encodedSignature = base64UrlEncode(signature);

  return `${signingInput}.${encodedSignature}`;
}

function normalizeScopes(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim());
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw
      .split(/[\s,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

export function verifyHs256Token<T extends NuvolaBaseClaims>(
  token: string,
  expectedPurpose: string,
  options?: { secret?: string; nowSeconds?: number }
): TokenVerificationResult<T> {
  const secret = getNuvolaSigningSecret(options?.secret);
  if (!secret) {
    return {
      ok: false,
      error: "Server signing secret (NUVOLA_PLUGIN_SIGNING_SECRET) is not configured.",
      code: "signing_secret_missing",
      status: 500,
    };
  }

  if (!token || typeof token !== "string") {
    return {
      ok: false,
      error: "Missing JWT token.",
      code: "token_missing",
      status: 401,
    };
  }

  const parts = token.trim().split(".");
  if (parts.length !== 3) {
    return {
      ok: false,
      error: "Malformed JWT: expected 3 dot-separated segments.",
      code: "token_malformed",
      status: 401,
    };
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const headerBytes = base64UrlDecode(encodedHeader);
  const payloadBytes = base64UrlDecode(encodedPayload);
  const sigBytes = base64UrlDecode(encodedSignature);

  if (!headerBytes || !payloadBytes || !sigBytes) {
    return {
      ok: false,
      error: "Malformed JWT: invalid base64url encoding.",
      code: "token_malformed",
      status: 401,
    };
  }

  let header: { alg?: unknown; typ?: unknown };
  try {
    header = JSON.parse(headerBytes.toString("utf8")) as { alg?: unknown; typ?: unknown };
  } catch {
    return {
      ok: false,
      error: "Malformed JWT header JSON.",
      code: "header_invalid",
      status: 401,
    };
  }

  if (header.alg !== "HS256") {
    return {
      ok: false,
      error: `Unsupported JWT alg '${String(header.alg ?? "")}'; expected HS256.`,
      code: "alg_unsupported",
      status: 401,
    };
  }

  if (header.typ !== undefined && header.typ !== "JWT") {
    return {
      ok: false,
      error: `Unsupported JWT typ '${String(header.typ)}'.`,
      code: "typ_unsupported",
      status: 401,
    };
  }

  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const expectedSig = createHmac("sha256", secret).update(signingInput).digest();

  if (sigBytes.length !== expectedSig.length || !timingSafeEqual(sigBytes, expectedSig)) {
    return {
      ok: false,
      error: "Invalid JWT signature.",
      code: "signature_invalid",
      status: 401,
    };
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(payloadBytes.toString("utf8")) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      error: "Malformed JWT payload JSON.",
      code: "payload_invalid",
      status: 401,
    };
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      ok: false,
      error: "JWT payload must be a JSON object.",
      code: "payload_invalid",
      status: 401,
    };
  }

  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    return {
      ok: false,
      error: "JWT is missing numeric exp claim.",
      code: "exp_missing",
      status: 401,
    };
  }

  if (now - CLOCK_SKEW_TOLERANCE_SECONDS >= payload.exp) {
    return {
      ok: false,
      error: "JWT has expired.",
      code: "token_expired",
      status: 401,
    };
  }

  if (typeof payload.nbf === "number" && now + CLOCK_SKEW_TOLERANCE_SECONDS < payload.nbf) {
    return {
      ok: false,
      error: "JWT is not active yet (nbf).",
      code: "token_not_active",
      status: 401,
    };
  }

  if (payload.purpose !== expectedPurpose) {
    return {
      ok: false,
      error: `Invalid token purpose '${String(payload.purpose ?? "")}'; expected '${expectedPurpose}'.`,
      code: "purpose_mismatch",
      status: 401,
    };
  }

  const scopes = normalizeScopes(payload.scopes ?? payload.granted_scopes ?? payload.scope);
  const normalizedClaims = {
    ...payload,
    scopes,
  } as unknown as T;

  return { ok: true, claims: normalizedClaims };
}

function resolveCanonicalAcademyOrCorpId(claims: Record<string, unknown>): string {
  const candidates = [
    claims.corporation_id,
    claims.academy_id,
    claims.academy_slug,
    claims.agency_id,
  ];
  for (const raw of candidates) {
    if (typeof raw === "number" && Number.isFinite(raw)) {
      return String(raw);
    }
    if (typeof raw === "string" && raw.trim().length > 0) {
      return raw.trim();
    }
  }
  return "";
}

export function verifyNuvolaLaunchToken(
  token: string,
  options?: { secret?: string; nowSeconds?: number }
): TokenVerificationResult<NuvolaLaunchClaims> {
  const result = verifyHs256Token<NuvolaLaunchClaims>(token, NUVOLA_LAUNCH_PURPOSE, options);
  if (!result.ok) {
    return result;
  }
  const slugCheck = ensurePluginSlug(result);
  if (!slugCheck.ok) {
    return slugCheck as TokenVerificationResult<NuvolaLaunchClaims>;
  }

  const academyId = resolveCanonicalAcademyOrCorpId(
    result.claims as unknown as Record<string, unknown>
  );

  if (!academyId) {
    return {
      ok: false,
      error: "Launch token is missing required corporation_id / academy_id claim.",
      code: "academy_missing",
      status: 401,
    };
  }

  return {
    ok: true,
    claims: {
      ...result.claims,
      academy_id: academyId,
    },
  };
}

export function verifyNuvolaCallToken(
  token: string,
  options?: { secret?: string; nowSeconds?: number }
): TokenVerificationResult<NuvolaCallClaims> {
  const result = verifyHs256Token<NuvolaCallClaims>(token, NUVOLA_CALL_PURPOSE, options);
  if (!result.ok) {
    return result;
  }
  const slugCheck = ensurePluginSlug(result);
  if (!slugCheck.ok) {
    return slugCheck as TokenVerificationResult<NuvolaCallClaims>;
  }

  const academyId = resolveCanonicalAcademyOrCorpId(
    result.claims as unknown as Record<string, unknown>
  );

  if (!academyId) {
    return {
      ok: false,
      error: "Call token is missing required corporation_id / academy_id claim.",
      code: "academy_missing",
      status: 401,
    };
  }

  return {
    ok: true,
    claims: {
      ...result.claims,
      academy_id: academyId,
    },
  };
}

export function createNuvolaSessionToken(
  launchClaims: NuvolaLaunchClaims,
  options?: { secret?: string; ttlSeconds?: number; nowSeconds?: number }
): { token: string; claims: NuvolaSessionClaims } {
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? DEFAULT_SESSION_TTL_SECONDS;

  const academyId = resolveCanonicalAcademyOrCorpId(
    launchClaims as unknown as Record<string, unknown>
  ) || String(launchClaims.academy_id);
  const academySlug =
    typeof launchClaims.academy_slug === "string" && launchClaims.academy_slug.trim()
      ? launchClaims.academy_slug.trim()
      : academyId;
  const academyName =
    typeof launchClaims.academy_name === "string" && launchClaims.academy_name.trim()
      ? launchClaims.academy_name.trim()
      : typeof launchClaims.corporation_name === "string" && launchClaims.corporation_name.trim()
        ? launchClaims.corporation_name.trim()
        : "Nuvola Law Enforcement Academy";
  const agencyId =
    typeof launchClaims.agency_id === "string" && launchClaims.agency_id.trim()
      ? launchClaims.agency_id.trim()
      : typeof launchClaims.agency_id === "number" && Number.isFinite(launchClaims.agency_id)
        ? String(launchClaims.agency_id)
        : academySlug;
  const agencyName =
    typeof launchClaims.agency_name === "string" && launchClaims.agency_name.trim()
      ? launchClaims.agency_name.trim()
      : academyName;
  const userName =
    typeof launchClaims.user_name === "string" && launchClaims.user_name.trim()
      ? launchClaims.user_name.trim()
      : "Sgt. Jordan Ramirez (TCOLE SME)";
  const userEmail =
    typeof launchClaims.user_email === "string" && launchClaims.user_email.trim()
      ? launchClaims.user_email.trim()
      : "instructor@nuvolaacademy.com";
  const role =
    typeof launchClaims.role === "string" && launchClaims.role.trim()
      ? launchClaims.role.trim()
      : "pool_instructor";
  const poolStatus =
    launchClaims.pool_status === "pro_instructor" ? "pro_instructor" : "active_pool_sme";
  const sub =
    typeof launchClaims.sub === "string" && launchClaims.sub.trim()
      ? launchClaims.sub.trim()
      : launchClaims.user_id !== undefined && String(launchClaims.user_id).trim()
        ? String(launchClaims.user_id).trim()
        : `${academyId}:${role}`;

  const sessionClaims: NuvolaSessionClaims = {
    sub,
    purpose: NUVOLA_SESSION_PURPOSE,
    plugin_slug: NUVOLA_PLUGIN_SLUG,
    ...(launchClaims.corporation_id !== undefined
      ? { corporation_id: launchClaims.corporation_id }
      : {}),
    academy_id: academyId,
    academy_slug: academySlug,
    academy_name: academyName,
    agency_id: agencyId,
    agency_name: agencyName,
    user_name: userName,
    user_email: userEmail,
    role,
    pool_status: poolStatus,
    scopes: launchClaims.scopes ?? [],
    iat: now,
    exp: now + ttl,
  };

  const token = signNuvolaToken(sessionClaims, {
    secret: options?.secret,
    ttlSeconds: ttl,
    nowSeconds: now,
  });

  return { token, claims: sessionClaims };
}

export function verifyNuvolaSessionToken(
  token: string,
  options?: { secret?: string; nowSeconds?: number }
): TokenVerificationResult<NuvolaSessionClaims> {
  const result = verifyHs256Token<NuvolaSessionClaims>(token, NUVOLA_SESSION_PURPOSE, options);
  if (!result.ok) {
    return result;
  }
  const slugCheck = ensurePluginSlug(result);
  if (!slugCheck.ok) {
    return slugCheck as TokenVerificationResult<NuvolaSessionClaims>;
  }
  return { ok: true, claims: slugCheck.claims as NuvolaSessionClaims };
}

export function hasScopes(
  granted: readonly string[] | undefined,
  required: readonly string[]
): boolean {
  if (required.length === 0) {
    return true;
  }
  if (!granted || granted.length === 0) {
    return false;
  }
  const grantedSet = new Set(granted.map((scope) => scope.trim()));
  if (grantedSet.has("*")) {
    return true;
  }
  return required.every((scope) => grantedSet.has(scope));
}

export function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  return match ? match[1].trim() : null;
}

export function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }
  const cookies: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function buildSessionCookieHeader(
  sessionToken: string,
  options?: { maxAgeSeconds?: number; secure?: boolean }
): string {
  const maxAge = options?.maxAgeSeconds ?? DEFAULT_SESSION_TTL_SECONDS;
  const isProd = options?.secure ?? process.env.NODE_ENV === "production";
  const parts = [
    `${NUVOLA_SESSION_COOKIE}=${encodeURIComponent(sessionToken)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (isProd) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(options?: { secure?: boolean }): string {
  const isProd = options?.secure ?? process.env.NODE_ENV === "production";
  const parts = [
    `${NUVOLA_SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isProd) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function resolveSessionFromRequest(
  request: Request
): { authenticated: true; session: NuvolaSessionClaims } | { authenticated: false } {
  const cookies = parseCookieHeader(request.headers.get("cookie"));
  const raw = cookies[NUVOLA_SESSION_COOKIE];
  if (!raw) {
    return { authenticated: false };
  }
  const verified = verifyNuvolaSessionToken(raw);
  if (!verified.ok) {
    return { authenticated: false };
  }
  return { authenticated: true, session: verified.claims };
}
