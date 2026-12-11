import { createHash, randomUUID } from "node:crypto";
import {
  NUVOLA_SESSION_COOKIE,
  NuvolaAuthError,
  PLUGIN_SLUG,
  extractBearerToken,
  parseCookieHeader,
  verifyNuvolaCallToken,
  verifyNuvolaSessionToken,
} from "./token.ts";

export const SANDBOX_COOKIE_NAME = "nuvola_sandbox_sid" as const;
export const SANDBOX_MAX_SESSIONS = 250;
export const SANDBOX_TTL_SECONDS = 7200; // 2 hours
export const SANDBOX_TTL_MS = SANDBOX_TTL_SECONDS * 1000;

export const QWEN_MODEL_ID = "qwen4-35b-a3b-q6-128k" as const;
export const QWEN_TIMEOUT_MS = 2500;

export type RuntimeMode = "authenticated" | "sandbox";

export interface RuntimeContext {
  mode: RuntimeMode;
  authenticated: boolean;
  partitionKey: string;
  tenantKey: string;
  sandboxSid?: string;
  sandboxCookieHeader?: string;
  userId: string;
  userName: string;
  userEmail: string;
  corporationId: string;
  corporationName: string;
  membership: string;
  accessSource: string;
  grantedScopes: string[];
  forwardAuthHeader?: string;
  forwardAmosIdentity?: string;
}

export function deepClone<T>(value: T): T {
  return structuredClone(value);
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const out: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    const val = record[key];
    if (val !== undefined) {
      out[key] = canonicalizeValue(val);
    }
  }
  return out;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalizeValue(value));
}

export function sha256Canonical(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export function isValidSandboxSid(raw: string | null | undefined): raw is string {
  return typeof raw === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(raw);
}

export function buildSandboxCookieHeader(
  sid: string,
  maxAgeSeconds = SANDBOX_TTL_SECONDS
): string {
  return [
    `${SANDBOX_COOKIE_NAME}=${encodeURIComponent(sid)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Secure",
    `Max-Age=${maxAgeSeconds}`,
  ].join("; ");
}

export function extractCanonicalTenantKey(claims: Record<string, unknown>): string {
  const raw = claims.corporation_id || claims.academy_id || claims.agency_id;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(raw);
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim();
  }
  throw new NuvolaAuthError(
    "Verified Nuvola token missing corporation_id / academy_id claim",
    401,
    "MISSING_TENANT_CLAIM"
  );
}

interface SandboxEntry<T> {
  value: T;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
}

export class BoundedSandboxStore<T> {
  private readonly entries = new Map<string, SandboxEntry<T>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(maxEntries = SANDBOX_MAX_SESSIONS, ttlMs = SANDBOX_TTL_MS) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  pruneExpired(now = Date.now()): number {
    let evicted = 0;
    for (const [key, entry] of this.entries) {
      if (now >= entry.expiresAt) {
        this.entries.delete(key);
        evicted += 1;
      }
    }
    return evicted;
  }

  getOrCreate(key: string, seedFactory: () => T, now = Date.now()): T {
    this.pruneExpired(now);
    const existing = this.entries.get(key);
    if (existing && now < existing.expiresAt) {
      this.entries.delete(key);
      existing.lastAccessedAt = now;
      existing.expiresAt = now + this.ttlMs;
      this.entries.set(key, existing);
      return existing.value;
    }

    while (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }

    const fresh: SandboxEntry<T> = {
      value: seedFactory(),
      createdAt: now,
      lastAccessedAt: now,
      expiresAt: now + this.ttlMs,
    };
    this.entries.set(key, fresh);
    return fresh.value;
  }

  has(key: string, now = Date.now()): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    if (now >= entry.expiresAt) {
      this.entries.delete(key);
      return false;
    }
    return true;
  }

  getSize(now = Date.now()): number {
    this.pruneExpired(now);
    return this.entries.size;
  }

  get size(): number {
    return this.getSize();
  }

  clear(): void {
    this.entries.clear();
  }
}

function makeSandboxContext(existingSid?: string | null, forwardAmosIdentity?: string): RuntimeContext {
  const sid = isValidSandboxSid(existingSid) ? existingSid : randomUUID();
  return {
    mode: "sandbox",
    authenticated: false,
    partitionKey: `sandbox:${sid}`,
    tenantKey: `sandbox:${sid}`,
    sandboxSid: sid,
    sandboxCookieHeader: buildSandboxCookieHeader(sid),
    userId: "demo-sgt-01",
    userName: "Sgt. Elena Morales (Sandbox Mode)",
    userEmail: "emorales@classenpd.example.gov",
    corporationId: `sandbox:${sid}`,
    corporationName: "Classen Police Department (Isolated Sandbox)",
    membership: "supervisor",
    accessSource: "sandbox",
    grantedScopes: ["courses.read", "members.read", "member_data.write"],
    forwardAmosIdentity,
  };
}

export function resolveRequestRuntime(request?: Request): RuntimeContext {
  if (!request) {
    return makeSandboxContext();
  }

  const rawAuthHeader = request.headers.get("authorization");
  const amosIdentity = request.headers.get("x-amos-identity") ?? undefined;

  // Fail closed with 401 whenever an Authorization header is present
  if (rawAuthHeader !== null && rawAuthHeader.trim().length > 0) {
    const bearer = extractBearerToken(rawAuthHeader);
    if (!bearer) {
      throw new NuvolaAuthError(
        "Malformed Authorization header; expected Bearer <nuvola:plugin:call>",
        401,
        "MALFORMED_AUTH_HEADER"
      );
    }
    const callClaims = verifyNuvolaCallToken(bearer);
    const tenantKey = extractCanonicalTenantKey(callClaims as unknown as Record<string, unknown>);
    return {
      mode: "authenticated",
      authenticated: true,
      partitionKey: `tenant:${tenantKey}`,
      tenantKey,
      userId: String(callClaims.user_id),
      userName: `Nuvola User #${callClaims.user_id}`,
      userEmail: `user-${callClaims.user_id}@nuvolaacademy.com`,
      corporationId: tenantKey,
      corporationName: `Nuvola Agency #${tenantKey}`,
      membership: callClaims.membership || "supervisor",
      accessSource: "nuvola_call_jwt",
      grantedScopes: [...callClaims.granted_scopes],
      forwardAuthHeader: rawAuthHeader,
      forwardAmosIdentity: amosIdentity,
    };
  }

  const cookieHeader = request.headers.get("cookie");
  const rawSessionCookie = parseCookieHeader(cookieHeader, NUVOLA_SESSION_COOKIE);
  if (rawSessionCookie) {
    // A session cookie minted for a different plugin is refused outright,
    // not downgraded to an anonymous sandbox session.
    let sessionClaims = null;
    let foreignPluginSlug = false;
    try {
      sessionClaims = verifyNuvolaSessionToken(rawSessionCookie);
    } catch (err) {
      if (err instanceof NuvolaAuthError && err.code === "INVALID_PLUGIN_SLUG") {
        foreignPluginSlug = true;
      } else {
        sessionClaims = null;
      }
    }
    if (foreignPluginSlug) {
      throw new NuvolaAuthError(
        `Session cookie plugin_slug does not match this plugin (${PLUGIN_SLUG})`,
        401,
        "INVALID_PLUGIN_SLUG"
      );
    }
    if (sessionClaims) {
      const tenantKey = extractCanonicalTenantKey(
        sessionClaims as unknown as Record<string, unknown>
      );
      return {
        mode: "authenticated",
        authenticated: true,
        partitionKey: `tenant:${tenantKey}`,
        tenantKey,
        userId: String(sessionClaims.user_id),
        userName: sessionClaims.user_name,
        userEmail: sessionClaims.user_email,
        corporationId: tenantKey,
        corporationName: sessionClaims.corporation_name,
        membership: sessionClaims.membership,
        accessSource: sessionClaims.access_source,
        grantedScopes: [...sessionClaims.granted_scopes],
        forwardAmosIdentity: amosIdentity,
      };
    }
    // Fall through to isolated per-session public sandbox when browser cookie is expired/invalid.
  }

  const existingSandboxSid = parseCookieHeader(cookieHeader, SANDBOX_COOKIE_NAME);
  return makeSandboxContext(existingSandboxSid, amosIdentity);
}

export function resolveSsrRuntimeFromCookies(options: {
  rawSessionCookie?: string;
  rawSandboxCookie?: string;
}): RuntimeContext {
  if (options.rawSessionCookie) {
    try {
      const decoded = decodeURIComponent(options.rawSessionCookie);
      const sessionClaims = verifyNuvolaSessionToken(decoded);
      const tenantKey = extractCanonicalTenantKey(
        sessionClaims as unknown as Record<string, unknown>
      );
      return {
        mode: "authenticated",
        authenticated: true,
        partitionKey: `tenant:${tenantKey}`,
        tenantKey,
        userId: String(sessionClaims.user_id),
        userName: sessionClaims.user_name,
        userEmail: sessionClaims.user_email,
        corporationId: tenantKey,
        corporationName: sessionClaims.corporation_name,
        membership: sessionClaims.membership,
        accessSource: sessionClaims.access_source,
        grantedScopes: [...sessionClaims.granted_scopes],
      };
    } catch {
      // Invalid/expired SSR cookie falls back to sandbox preview
    }
  }
  return makeSandboxContext(options.rawSandboxCookie ?? null);
}

export function withRuntimeHeaders(
  ctx: RuntimeContext,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    ...(extra ?? {}),
  };
  if (ctx.mode === "sandbox" && ctx.sandboxCookieHeader && !headers["Set-Cookie"]) {
    headers["Set-Cookie"] = ctx.sandboxCookieHeader;
  }
  return headers;
}

export function jsonWithRuntime(
  ctx: RuntimeContext,
  payload: Record<string, unknown>,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return Response.json(
    {
      mode: ctx.mode,
      ...payload,
    },
    {
      status,
      headers: withRuntimeHeaders(ctx, extraHeaders),
    }
  );
}

export function authErrorResponse(err: unknown): Response {
  if (err instanceof NuvolaAuthError) {
    return Response.json(
      { ok: false, error: err.message, code: err.code },
      { status: err.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  return Response.json(
    { ok: false, error: "Unauthorized request", code: "UNAUTHORIZED" },
    { status: 401, headers: { "Cache-Control": "no-store" } }
  );
}

export interface OrganismEpisodePayload {
  app_slug: string;
  episode_key: string;
  task_family: string;
  objective: string;
  initial_draft: unknown;
  final_output: unknown;
  was_edited: boolean;
  decision: "approved" | "rejected";
  rationale: string;
  verified_outcome: "pass" | "fail";
  cited_procedures: string[];
  receipt_hash: string;
}

export interface EmitOrganismEpisodeInput {
  appSlug?: string;
  episodeKey: string;
  taskFamily: string;
  objective: string;
  initialDraft: unknown;
  finalOutput: unknown;
  wasEdited: boolean;
  decision: "approved" | "rejected";
  rationale: string;
  citedProcedures?: string[];
  receiptHash: string;
  mode: RuntimeMode;
  forwardAuthHeader?: string;
  forwardAmosIdentity?: string;
}

const MAX_RECENT_EPISODES = 50;
const recentEpisodes: OrganismEpisodePayload[] = [];
const inflightEpisodes = new Set<Promise<void>>();

function buildAmosAuthHeaders(options: {
  forwardAuthHeader?: string;
  forwardAmosIdentity?: string;
}): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const apiKey = process.env.AMOS_PLATFORM_API_KEY?.trim() || process.env.AMOS_QWEN_API_KEY?.trim();
  if (options.forwardAuthHeader) {
    headers["Authorization"] = options.forwardAuthHeader;
  } else if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }
  if (apiKey) {
    headers["X-Amos-Api-Key"] = apiKey;
  }
  if (options.forwardAmosIdentity) {
    headers["X-Amos-Identity"] = options.forwardAmosIdentity;
  }
  return headers;
}

export function emitOrganismEpisode(input: EmitOrganismEpisodeInput): OrganismEpisodePayload {
  const payload: OrganismEpisodePayload = {
    app_slug: input.appSlug ?? PLUGIN_SLUG,
    episode_key: input.episodeKey,
    task_family: input.taskFamily,
    objective: input.objective,
    initial_draft: deepClone(input.initialDraft),
    final_output: deepClone(input.finalOutput),
    was_edited: input.wasEdited,
    decision: input.decision,
    rationale: input.rationale,
    verified_outcome: input.decision === "approved" ? "pass" : "fail",
    cited_procedures: [...(input.citedProcedures ?? [])],
    receipt_hash: input.receiptHash,
  };

  recentEpisodes.unshift(payload);
  if (recentEpisodes.length > MAX_RECENT_EPISODES) {
    recentEpisodes.length = MAX_RECENT_EPISODES;
  }

  const configuredPlatformUrl = process.env.AMOS_PLATFORM_URL?.trim();
  if (input.mode === "authenticated" || Boolean(configuredPlatformUrl)) {
    const baseUrl = (configuredPlatformUrl || "https://app.amoslabs.com").replace(/\/+$/, "");
    const headers = buildAmosAuthHeaders({
      forwardAuthHeader: input.forwardAuthHeader,
      forwardAmosIdentity: input.forwardAmosIdentity,
    });
    const task = fetch(`${baseUrl}/api/v1/apps/episodes`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(QWEN_TIMEOUT_MS),
    })
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        inflightEpisodes.delete(task);
      });
    inflightEpisodes.add(task);
  }

  return payload;
}

export async function flushPendingEpisodes(): Promise<void> {
  if (inflightEpisodes.size === 0) return;
  await Promise.allSettled([...inflightEpisodes]);
}

export function getRecentEpisodes(): OrganismEpisodePayload[] {
  return [...recentEpisodes];
}

export function clearRecentEpisodes(): void {
  recentEpisodes.length = 0;
}

interface ProcedureRecord {
  id?: string;
  procedure_key?: string;
  key?: string;
  title?: string;
  guidance?: string;
  content?: string;
  instructions?: string;
  qualified?: boolean;
  status?: string;
}

export interface GenerateWithAmosQwenOptions<T> {
  appSlug?: string;
  taskFamily: string;
  mode: RuntimeMode;
  systemPrompt: string;
  userPrompt: string;
  fallback: () => T;
  parseResponse: (rawContent: string, fallbackValue: T) => T | null;
  forwardAuthHeader?: string;
  forwardAmosIdentity?: string;
  timeoutMs?: number;
}

export interface GenerateWithAmosQwenResult<T> {
  output: T;
  usedModel: boolean;
  model: string;
  citedProcedures: string[];
}

export function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export async function generateWithAmosQwen<T>(
  options: GenerateWithAmosQwenOptions<T>
): Promise<GenerateWithAmosQwenResult<T>> {
  const appSlug = options.appSlug ?? PLUGIN_SLUG;
  const explicitQwenBase = process.env.AMOS_QWEN_BASE_URL?.trim();
  const explicitPlatformBase = process.env.AMOS_PLATFORM_URL?.trim();

  // Fast deterministic fallback in sandbox mode unless AMOS_QWEN_BASE_URL is explicitly configured
  if (options.mode === "sandbox" && !explicitQwenBase) {
    return {
      output: options.fallback(),
      usedModel: false,
      model: "deterministic-fallback",
      citedProcedures: [],
    };
  }

  const platformBase = (explicitPlatformBase || "https://app.amoslabs.com").replace(/\/+$/, "");
  const qwenBase = (explicitQwenBase || `${platformBase}/api/v1/intelligence`).replace(/\/+$/, "");
  const timeoutMs = options.timeoutMs ?? QWEN_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const citedProcedures: string[] = [];
  let procedureBlock = "";
  const headers = buildAmosAuthHeaders({
    forwardAuthHeader: options.forwardAuthHeader,
    forwardAmosIdentity: options.forwardAmosIdentity,
  });

  try {
    // 1. Fetch qualified organism procedures when configured or authenticated
    if (options.mode === "authenticated" || Boolean(explicitPlatformBase)) {
      try {
        const procUrl = `${platformBase}/api/v1/apps/procedures?app_slug=${encodeURIComponent(
          appSlug
        )}&task_family=${encodeURIComponent(options.taskFamily)}&qualified=true`;
        const procRes = await fetch(procUrl, {
          method: "GET",
          headers,
          signal: controller.signal,
        });
        if (procRes.ok) {
          const procData = (await procRes.json()) as {
            procedures?: ProcedureRecord[];
            data?: ProcedureRecord[];
          };
          const list = Array.isArray(procData.procedures)
            ? procData.procedures
            : Array.isArray(procData.data)
              ? procData.data
              : [];
          const qualified = list.filter(
            (p) => p && p.qualified !== false && p.status !== "deprecated" && p.status !== "retired"
          );
          const lines: string[] = [];
          for (const proc of qualified.slice(0, 6)) {
            const key = String(proc.procedure_key || proc.key || proc.id || "").trim();
            const text = String(proc.guidance || proc.instructions || proc.content || proc.title || "").trim();
            if (key) citedProcedures.push(key);
            if (text) lines.push(`- [${key || "procedure"}] ${text}`);
          }
          if (lines.length > 0) {
            procedureBlock = `\n\nQualified Organism Procedures (follow strictly):\n${lines.join("\n")}`;
          }
        }
      } catch {
        // Non-fatal: continue to Qwen completion or deterministic fallback
      }
    }

    // 2. Call Qwen4 chat completions
    const completionRes = await fetch(`${qwenBase}/v1/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: QWEN_MODEL_ID,
        temperature: 0.2,
        max_tokens: 1400,
        messages: [
          {
            role: "system",
            content: `${options.systemPrompt}${procedureBlock}`,
          },
          {
            role: "user",
            content: options.userPrompt,
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!completionRes.ok) {
      return {
        output: options.fallback(),
        usedModel: false,
        model: "deterministic-fallback",
        citedProcedures: [],
      };
    }

    const completionJson = (await completionRes.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const rawContent = completionJson.choices?.[0]?.message?.content;
    if (typeof rawContent !== "string" || !rawContent.trim()) {
      return {
        output: options.fallback(),
        usedModel: false,
        model: "deterministic-fallback",
        citedProcedures: [],
      };
    }

    const fallbackVal = options.fallback();
    const parsed = options.parseResponse(stripJsonCodeFence(rawContent), fallbackVal);
    if (!parsed) {
      return {
        output: fallbackVal,
        usedModel: false,
        model: "deterministic-fallback",
        citedProcedures: [],
      };
    }

    return {
      output: parsed,
      usedModel: true,
      model: QWEN_MODEL_ID,
      citedProcedures,
    };
  } catch {
    return {
      output: options.fallback(),
      usedModel: false,
      model: "deterministic-fallback",
      citedProcedures: [],
    };
  } finally {
    clearTimeout(timer);
  }
}
