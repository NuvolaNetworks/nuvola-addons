import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const NUVOLA_LAUNCH_PURPOSE = "nuvola:plugin:launch" as const;
export const NUVOLA_CALL_PURPOSE = "nuvola:plugin:call" as const;
export const NUVOLA_SESSION_PURPOSE = "nuvola:addon:session" as const;
export const NUVOLA_SESSION_COOKIE = "nuvola_addon_session" as const;

export type NuvolaTokenPurpose =
  | typeof NUVOLA_LAUNCH_PURPOSE
  | typeof NUVOLA_CALL_PURPOSE
  | typeof NUVOLA_SESSION_PURPOSE;

export interface NuvolaTokenClaims {
  purpose: NuvolaTokenPurpose;
  sub?: string;
  iss?: string;
  aud?: string | string[];
  iat?: number;
  exp?: number;
  nbf?: number;
  jti?: string;
  corporation_id?: string | number;
  corporation_name?: string;
  academy_id?: string;
  academy_slug?: string;
  academy_name?: string;
  agency_id?: string;
  member_id?: string;
  member_name?: string;
  member_email?: string;
  user_id?: string | number;
  user_name?: string;
  user_email?: string;
  badge_number?: string;
  agency_name?: string;
  home_state?: string;
  tcole_pid?: string;
  scopes?: string[];
  granted_scopes?: string[];
  scope?: string;
  return_url?: string;
  plugin_slug?: string;
  [key: string]: unknown;
}

export interface VerifiedNuvolaContext {
  purpose: NuvolaTokenPurpose;
  sub: string;
  tenantKey: string;
  corporationId?: string;
  agencyId?: string;
  academyId: string;
  academySlug: string;
  academyName: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  badgeNumber: string;
  agencyName: string;
  homeState: string;
  tcolePid: string;
  scopes: string[];
  returnUrl: string;
  exp: number;
  iat: number;
  raw: NuvolaTokenClaims;
}

export class NuvolaTokenError extends Error {
  readonly code:
    | "MISSING_SECRET"
    | "MALFORMED_TOKEN"
    | "UNSUPPORTED_ALG"
    | "INVALID_SIGNATURE"
    | "TOKEN_EXPIRED"
    | "TOKEN_NOT_YET_VALID"
    | "INVALID_PURPOSE"
    | "MISSING_TENANT_CLAIM"
    | "INVALID_PLUGIN_SLUG";
  readonly status: number;

  constructor(code: NuvolaTokenError["code"], message: string) {
    super(message);
    this.name = "NuvolaTokenError";
    this.code = code;
    this.status = code === "MISSING_SECRET" ? 500 : 401;
  }
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64url");
}

function base64UrlDecodeToBuffer(input: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new NuvolaTokenError("MALFORMED_TOKEN", "Invalid base64url segment.");
  }
  return Buffer.from(input, "base64url");
}

export function extractTenantIdClaim(claims: Record<string, unknown>): string {
  const raw = claims.corporation_id || claims.academy_id || claims.agency_id;
  if (raw === undefined || raw === null) return "";
  return String(raw).trim();
}

export const NUVOLA_PLUGIN_SLUG = "nuvola-ce-passport" as const;

/**
 * Trusted return destinations. Anything else (javascript:, http:, untrusted
 * external domains) is replaced with the canonical addons URL.
 */
const RETURN_URL_FALLBACK = "https://classen.nuvolaacademy.com/addons";

function isTrustedReturnHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "nuvolaacademy.com" ||
    host.endsWith(".nuvolaacademy.com") ||
    host === "amoslabs.com" ||
    host.endsWith(".amoslabs.com")
  );
}

export function sanitizeReturnUrl(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return RETURN_URL_FALLBACK;
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return RETURN_URL_FALLBACK;
  }
  if (parsed.protocol !== "https:") {
    return RETURN_URL_FALLBACK;
  }
  if (!isTrustedReturnHost(parsed.hostname)) {
    return RETURN_URL_FALLBACK;
  }
  return parsed.toString();
}

export function getSigningSecret(explicitSecret?: string): string {
  const secret = explicitSecret ?? process.env.NUVOLA_PLUGIN_SIGNING_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new NuvolaTokenError(
      "MISSING_SECRET",
      "NUVOLA_PLUGIN_SIGNING_SECRET is not configured."
    );
  }
  return secret;
}

export function normalizeScopes(scopes?: unknown): string[] {
  if (!scopes) return [];
  if (Array.isArray(scopes)) {
    return Array.from(
      new Set(
        scopes
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );
  }
  if (typeof scopes === "string") {
    return Array.from(
      new Set(
        scopes
          .split(/[\s,]+/)
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );
  }
  return [];
}

export function hasScopes(
  granted: string[] | string | undefined | null,
  required: string[]
): boolean {
  if (required.length === 0) return true;
  const grantedList = normalizeScopes(granted);
  if (grantedList.includes("*")) return true;
  const grantedSet = new Set(grantedList);
  return required.every((scope) => grantedSet.has(scope));
}

export function missingScopes(
  granted: string[] | string | undefined | null,
  required: string[]
): string[] {
  const grantedList = normalizeScopes(granted);
  if (grantedList.includes("*")) return [];
  const grantedSet = new Set(grantedList);
  return required.filter((scope) => !grantedSet.has(scope));
}

export function signNuvolaToken(
  claims: Partial<NuvolaTokenClaims> & {
    purpose: NuvolaTokenPurpose;
    sub?: string;
  },
  options?: { secret?: string; expiresInSeconds?: number }
): string {
  const secret = getSigningSecret(options?.secret);
  const now = Math.floor(Date.now() / 1000);
  const ttl = options?.expiresInSeconds ?? 300;
  const sub =
    claims.sub ??
    (claims.member_id ? String(claims.member_id) : undefined) ??
    (claims.user_id !== undefined ? String(claims.user_id) : "mem_nuvola");

  const header = { alg: "HS256", typ: "JWT" };
  const payload: NuvolaTokenClaims = {
    ...claims,
    sub,
    iat: claims.iat ?? now,
    exp: claims.exp ?? now + ttl,
    jti: claims.jti ?? randomUUID(),
    plugin_slug: claims.plugin_slug ?? NUVOLA_PLUGIN_SLUG,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac("sha256", secret).update(signingInput).digest();

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export function verifyNuvolaToken(
  token: string,
  expectedPurpose: NuvolaTokenPurpose,
  options?: { secret?: string; clockToleranceSeconds?: number; nowSeconds?: number }
): VerifiedNuvolaContext {
  const secret = getSigningSecret(options?.secret);
  const parts = token.trim().split(".");
  if (parts.length !== 3) {
    throw new NuvolaTokenError("MALFORMED_TOKEN", "JWT must contain 3 segments.");
  }

  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string; typ?: string };
  let payload: NuvolaTokenClaims;

  try {
    header = JSON.parse(base64UrlDecodeToBuffer(headerB64).toString("utf8"));
    payload = JSON.parse(base64UrlDecodeToBuffer(payloadB64).toString("utf8"));
  } catch (err) {
    if (err instanceof NuvolaTokenError) throw err;
    throw new NuvolaTokenError("MALFORMED_TOKEN", "JWT header or payload is invalid JSON.");
  }

  if (header.alg !== "HS256") {
    throw new NuvolaTokenError(
      "UNSUPPORTED_ALG",
      `Unsupported JWT alg "${String(header.alg)}". Expected HS256.`
    );
  }

  const expectedSig = createHmac("sha256", secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  const actualSig = base64UrlDecodeToBuffer(sigB64);

  if (
    expectedSig.length !== actualSig.length ||
    !timingSafeEqual(expectedSig, actualSig)
  ) {
    throw new NuvolaTokenError("INVALID_SIGNATURE", "JWT HS256 signature verification failed.");
  }

  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = options?.clockToleranceSeconds ?? 30;

  if (
    typeof payload.exp !== "number" ||
    !Number.isFinite(payload.exp) ||
    now > payload.exp + tolerance
  ) {
    throw new NuvolaTokenError("TOKEN_EXPIRED", "JWT token has expired or has an invalid exp claim.");
  }

  if (typeof payload.nbf === "number" && now + tolerance < payload.nbf) {
    throw new NuvolaTokenError("TOKEN_NOT_YET_VALID", "JWT token is not yet valid.");
  }

  if (payload.purpose !== expectedPurpose) {
    throw new NuvolaTokenError(
      "INVALID_PURPOSE",
      `Invalid JWT purpose "${String(payload.purpose)}". Expected "${expectedPurpose}".`
    );
  }

  if (
    payload.plugin_slug !== undefined &&
    payload.plugin_slug !== null &&
    String(payload.plugin_slug).trim() !== NUVOLA_PLUGIN_SLUG
  ) {
    throw new NuvolaTokenError(
      "INVALID_PLUGIN_SLUG",
      `Token was issued for a different Nuvola plugin ("${String(payload.plugin_slug)}"). Expected "${NUVOLA_PLUGIN_SLUG}".`
    );
  }

  const scopes = normalizeScopes(payload.scopes ?? payload.granted_scopes ?? payload.scope);
  const memberId = String(payload.member_id ?? payload.user_id ?? payload.sub ?? "member_unknown");
  const tenantKey = extractTenantIdClaim(payload as Record<string, unknown>);
  if (!tenantKey) {
    throw new NuvolaTokenError(
      "MISSING_TENANT_CLAIM",
      "Token is missing a required tenant claim (corporation_id, academy_id, or agency_id)."
    );
  }
  const academyId =
    payload.academy_id !== undefined && payload.academy_id !== null && String(payload.academy_id).trim()
      ? String(payload.academy_id).trim()
      : tenantKey;

  return {
    purpose: payload.purpose,
    sub: String(payload.sub ?? memberId),
    tenantKey,
    corporationId:
      payload.corporation_id !== undefined && payload.corporation_id !== null
        ? String(payload.corporation_id).trim()
        : undefined,
    agencyId:
      payload.agency_id !== undefined && payload.agency_id !== null
        ? String(payload.agency_id).trim()
        : undefined,
    academyId,
    academySlug: String(payload.academy_slug ?? tenantKey),
    academyName: String(
      payload.academy_name ??
        payload.corporation_name ??
        "Classen-Buck Law Enforcement Training"
    ),
    memberId,
    memberName: String(
      payload.member_name ?? payload.user_name ?? "Nuvola Academy Officer"
    ),
    memberEmail: String(
      payload.member_email ?? payload.user_email ?? "officer@classen.nuvolaacademy.com"
    ),
    badgeNumber: String(payload.badge_number ?? "TX-482910"),
    agencyName: String(
      payload.agency_name ?? payload.corporation_name ?? "Municipal Police Department"
    ),
    homeState: String(payload.home_state ?? "TX"),
    tcolePid: String(payload.tcole_pid ?? "482910"),
    scopes,
    returnUrl: sanitizeReturnUrl(payload.return_url),
    exp: payload.exp,
    iat: typeof payload.iat === "number" ? payload.iat : now,
    raw: payload,
  };
}

export function verifyNuvolaLaunchToken(
  token: string,
  options?: { secret?: string; clockToleranceSeconds?: number; nowSeconds?: number }
): VerifiedNuvolaContext {
  return verifyNuvolaToken(token, NUVOLA_LAUNCH_PURPOSE, options);
}

export function verifyNuvolaCallToken(
  token: string,
  options?: { secret?: string; clockToleranceSeconds?: number; nowSeconds?: number }
): VerifiedNuvolaContext {
  return verifyNuvolaToken(token, NUVOLA_CALL_PURPOSE, options);
}

export function signNuvolaSessionToken(
  context: Omit<VerifiedNuvolaContext, "purpose" | "exp" | "iat" | "raw">,
  options?: { secret?: string; expiresInSeconds?: number }
): string {
  return signNuvolaToken(
    {
      purpose: NUVOLA_SESSION_PURPOSE,
      sub: context.sub,
      iss: "nuvola-ce-passport",
      aud: "nuvola-ce-passport",
      ...(context.corporationId ? { corporation_id: context.corporationId } : {}),
      ...(context.agencyId ? { agency_id: context.agencyId } : {}),
      academy_id: context.academyId,
      academy_slug: context.academySlug,
      academy_name: context.academyName,
      member_id: context.memberId,
      member_name: context.memberName,
      member_email: context.memberEmail,
      badge_number: context.badgeNumber,
      agency_name: context.agencyName,
      home_state: context.homeState,
      tcole_pid: context.tcolePid,
      scopes: context.scopes,
      return_url: context.returnUrl,
      plugin_slug: NUVOLA_PLUGIN_SLUG,
    },
    {
      secret: options?.secret,
      expiresInSeconds: options?.expiresInSeconds ?? 60 * 60 * 8,
    }
  );
}

export function verifyNuvolaSessionToken(
  token: string,
  options?: { secret?: string; clockToleranceSeconds?: number; nowSeconds?: number }
): VerifiedNuvolaContext {
  return verifyNuvolaToken(token, NUVOLA_SESSION_PURPOSE, options);
}

export function parseBearerToken(authHeader: string | null | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function parseCookieValue(
  cookieHeader: string | null | undefined,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === cookieName) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        // Malformed percent-encoding in the cookie value is treated as absent.
        return null;
      }
    }
  }
  return null;
}

export function buildSessionCookieHeader(
  sessionJwt: string,
  maxAgeSeconds = 60 * 60 * 8
): string {
  const isProd = process.env.NODE_ENV === "production";
  const attributes = [
    `${NUVOLA_SESSION_COOKIE}=${encodeURIComponent(sessionJwt)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isProd) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}

export function buildClearSessionCookieHeader(): string {
  return `${NUVOLA_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function getVerifiedSessionFromCookieHeader(
  cookieHeader: string | null | undefined,
  secret?: string
): VerifiedNuvolaContext | null {
  const rawCookie = parseCookieValue(cookieHeader, NUVOLA_SESSION_COOKIE);
  if (!rawCookie) return null;
  try {
    return verifyNuvolaSessionToken(rawCookie, { secret });
  } catch {
    return null;
  }
}
