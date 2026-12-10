import { createHash, randomUUID } from "node:crypto";
import {
  NUVOLA_SESSION_COOKIE,
  NuvolaTokenError,
  extractTenantIdClaim,
  parseBearerToken,
  parseCookieValue,
  verifyNuvolaCallToken,
  verifyNuvolaSessionToken,
  type VerifiedNuvolaContext,
} from "./token.ts";

export const NUVOLA_SANDBOX_COOKIE = "nuvola_sandbox_sid" as const;
export const SANDBOX_MAX_SESSIONS = 250;
export const SANDBOX_TTL_SECONDS = 7200; // 2 hours
export const SANDBOX_TTL_MS = SANDBOX_TTL_SECONDS * 1000;
export const AMOS_QWEN_MODEL = "qwen4-35b-a3b-q6-128k" as const;

export type NuvolaRuntimeMode = "sandbox" | "authenticated";

export class NuvolaRuntimeAuthError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 401, code = "UNAUTHORIZED") {
    super(message);
    this.name = "NuvolaRuntimeAuthError";
    this.status = status;
    this.code = code;
  }
}

export interface ResolvedNuvolaContext {
  mode: NuvolaRuntimeMode;
  partitionKey: string;
  tenantKey: string | null;
  sandboxSid: string | null;
  setCookieHeader: string | null;
  verified: VerifiedNuvolaContext | null;
  requestHeaders: Headers;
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

interface LruEntry<T> {
  state: T;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
}

export class BoundedLruTtlStore<T> {
  readonly maxEntries: number;
  readonly ttlMs: number;
  private readonly entries = new Map<string, LruEntry<T>>();

  constructor(options?: { maxEntries?: number; ttlMs?: number }) {
    this.maxEntries = Math.max(1, options?.maxEntries ?? SANDBOX_MAX_SESSIONS);
    this.ttlMs = Math.max(1000, options?.ttlMs ?? SANDBOX_TTL_MS);
  }

  private pruneExpired(nowMs: number): void {
    for (const [key, entry] of this.entries.entries()) {
      if (entry.expiresAt <= nowMs) {
        this.entries.delete(key);
      }
    }
  }

  getOrCreate(key: string, createSeed: (key: string) => T, nowMs = Date.now()): T {
    const existing = this.entries.get(key);
    if (existing) {
      if (existing.expiresAt <= nowMs) {
        this.entries.delete(key);
      } else {
        this.entries.delete(key);
        existing.lastAccessedAt = nowMs;
        existing.expiresAt = nowMs + this.ttlMs;
        this.entries.set(key, existing);
        return existing.state;
      }
    }

    this.pruneExpired(nowMs);
    while (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }

    const state = createSeed(key);
    this.entries.set(key, {
      state,
      createdAt: nowMs,
      lastAccessedAt: nowMs,
      expiresAt: nowMs + this.ttlMs,
    });
    return state;
  }

  peek(key: string, nowMs = Date.now()): T | undefined {
    const existing = this.entries.get(key);
    if (!existing) return undefined;
    if (existing.expiresAt <= nowMs) {
      this.entries.delete(key);
      return undefined;
    }
    return existing.state;
  }

  has(key: string, nowMs = Date.now()): boolean {
    return this.peek(key, nowMs) !== undefined;
  }

  size(nowMs = Date.now()): number {
    this.pruneExpired(nowMs);
    return this.entries.size;
  }

  keys(nowMs = Date.now()): string[] {
    this.pruneExpired(nowMs);
    return Array.from(this.entries.keys());
  }

  clear(): void {
    this.entries.clear();
  }
}

export class PartitionedAddonStore<T> {
  readonly tenants = new Map<string, T>();
  readonly sandboxes: BoundedLruTtlStore<T>;
  private readonly createSeed: (partitionKey: string) => T;

  constructor(
    createSeed: (partitionKey: string) => T,
    options?: { maxSandboxSessions?: number; sandboxTtlMs?: number }
  ) {
    this.createSeed = createSeed;
    this.sandboxes = new BoundedLruTtlStore<T>({
      maxEntries: options?.maxSandboxSessions ?? SANDBOX_MAX_SESSIONS,
      ttlMs: options?.sandboxTtlMs ?? SANDBOX_TTL_MS,
    });
  }

  get(partitionKey: string, nowMs = Date.now()): T {
    if (partitionKey.startsWith("tenant:")) {
      let existing = this.tenants.get(partitionKey);
      if (!existing) {
        existing = this.createSeed(partitionKey);
        this.tenants.set(partitionKey, existing);
      }
      return existing;
    }
    if (partitionKey.startsWith("sandbox:")) {
      return this.sandboxes.getOrCreate(partitionKey, this.createSeed, nowMs);
    }
    throw new Error(
      `Invalid partition key '${partitionKey}': must start with 'tenant:' or 'sandbox:'.`
    );
  }

  reset(): void {
    this.tenants.clear();
    this.sandboxes.clear();
  }
}

export function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const out: Record<string, unknown> = {};
  for (const k of sortedKeys) {
    if (record[k] !== undefined) {
      out[k] = canonicalizeValue(record[k]);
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

export function resolvePreferencePair<T extends Record<string, unknown>>(params: {
  initialDraft: T;
  initialDraftDigest?: string;
  editedPayload?: Record<string, unknown> | null;
}): {
  initialDraft: T;
  initialDraftDigest: string;
  finalOutput: T;
  finalOutputDigest: string;
  wasEdited: boolean;
} {
  const preservedInitial = structuredClone(params.initialDraft);
  const initialDraftDigest = params.initialDraftDigest || sha256Canonical(preservedInitial);

  if (params.editedPayload == null) {
    const finalOutput = structuredClone(preservedInitial);
    return {
      initialDraft: preservedInitial,
      initialDraftDigest,
      finalOutput,
      finalOutputDigest: initialDraftDigest,
      wasEdited: false,
    };
  }

  const mergedCandidate = {
    ...structuredClone(preservedInitial),
    ...structuredClone(params.editedPayload),
  } as T;
  const finalOutputDigest = sha256Canonical(mergedCandidate);
  const wasEdited = finalOutputDigest !== initialDraftDigest;

  return {
    initialDraft: preservedInitial,
    initialDraftDigest,
    finalOutput: mergedCandidate,
    finalOutputDigest,
    wasEdited,
  };
}

export function sanitizeSandboxSid(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function buildSandboxCookieHeader(
  sid: string,
  maxAgeSeconds = SANDBOX_TTL_SECONDS
): string {
  return `${NUVOLA_SANDBOX_COOKIE}=${encodeURIComponent(sid)}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${maxAgeSeconds}`;
}

export function extractCanonicalTenantKey(claims: Record<string, unknown>): string {
  return extractTenantIdClaim(claims);
}

export function resolveNuvolaRequestContext(request?: Request): ResolvedNuvolaContext {
  const headers = request ? new Headers(request.headers) : new Headers();
  const authHeader = headers.get("authorization");

  // 1. Strict fail-closed verification whenever an Authorization header is sent
  if (authHeader && authHeader.trim().length > 0) {
    const bearer = parseBearerToken(authHeader);
    if (!bearer) {
      throw new NuvolaRuntimeAuthError(
        "Malformed Authorization header; expected Bearer <nuvola:plugin:call>.",
        401,
        "INVALID_AUTHORIZATION"
      );
    }
    try {
      const verified = verifyNuvolaCallToken(bearer);
      const tenantKey =
        extractCanonicalTenantKey(verified.raw as Record<string, unknown>) || verified.tenantKey;
      return {
        mode: "authenticated",
        partitionKey: `tenant:${tenantKey}`,
        tenantKey,
        sandboxSid: null,
        setCookieHeader: null,
        verified,
        requestHeaders: headers,
      };
    } catch (err) {
      if (err instanceof NuvolaTokenError) {
        const status = err.code === "MISSING_SECRET" ? 500 : 401;
        throw new NuvolaRuntimeAuthError(err.message, status, err.code);
      }
      throw new NuvolaRuntimeAuthError("Invalid Nuvola call token.", 401, "INVALID_TOKEN");
    }
  }

  // 2. Verified nuvola_addon_session cookie
  const rawSession = parseCookieValue(headers.get("cookie"), NUVOLA_SESSION_COOKIE);
  if (rawSession) {
    try {
      const verified = verifyNuvolaSessionToken(rawSession);
      const tenantKey =
        extractCanonicalTenantKey(verified.raw as Record<string, unknown>) || verified.tenantKey;
      if (tenantKey) {
        return {
          mode: "authenticated",
          partitionKey: `tenant:${tenantKey}`,
          tenantKey,
          sandboxSid: null,
          setCookieHeader: null,
          verified,
          requestHeaders: headers,
        };
      }
    } catch {
      // Stale/expired session cookie without Authorization header falls back to isolated public sandbox
    }
  }

  // 3. Isolated per-session public sandbox
  const existingSid = sanitizeSandboxSid(
    parseCookieValue(headers.get("cookie"), NUVOLA_SANDBOX_COOKIE)
  );
  const sid = existingSid ?? randomUUID();

  return {
    mode: "sandbox",
    partitionKey: `sandbox:${sid}`,
    tenantKey: null,
    sandboxSid: sid,
    setCookieHeader: buildSandboxCookieHeader(sid),
    verified: null,
    requestHeaders: headers,
  };
}

export function resolveNuvolaMcpContext(request: Request): {
  mode: NuvolaRuntimeMode;
  partitionKey: string;
  tenantKey: string;
  verified: VerifiedNuvolaContext | null;
  scopes: string[];
} {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.trim().length > 0) {
    const bearer = parseBearerToken(authHeader);
    if (!bearer) {
      throw new NuvolaRuntimeAuthError(
        "Unauthorized: missing Authorization: Bearer <nuvola_call_token> header.",
        401,
        "MISSING_BEARER"
      );
    }
    try {
      const verified = verifyNuvolaCallToken(bearer);
      const tenantKey =
        extractCanonicalTenantKey(verified.raw as Record<string, unknown>) || verified.tenantKey;
      return {
        mode: "authenticated",
        partitionKey: `tenant:${tenantKey}`,
        tenantKey,
        verified,
        scopes: verified.scopes,
      };
    } catch (err) {
      if (err instanceof NuvolaTokenError) {
        const status = err.code === "MISSING_SECRET" ? 500 : 401;
        throw new NuvolaRuntimeAuthError(err.message, status, err.code);
      }
      throw new NuvolaRuntimeAuthError("Invalid Nuvola call token.", 401, "INVALID_TOKEN");
    }
  }

  if (process.env.NUVOLA_ALLOW_SANDBOX_MCP === "1") {
    const sandboxSid = sanitizeSandboxSid(request.headers.get("x-nuvola-sandbox-session"));
    if (sandboxSid) {
      return {
        mode: "sandbox",
        partitionKey: `sandbox:${sandboxSid}`,
        tenantKey: `sandbox:${sandboxSid}`,
        verified: null,
        scopes: ["members.read", "courses.read", "compliance.read"],
      };
    }
  }

  throw new NuvolaRuntimeAuthError(
    "Unauthorized: missing Authorization: Bearer <nuvola_call_token> header.",
    401,
    "MISSING_BEARER"
  );
}

export function jsonWithNuvolaContext(
  ctx: ResolvedNuvolaContext,
  payload: Record<string, unknown>,
  init?: ResponseInit
): Response {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  headers.set("Cache-Control", "no-store");
  if (ctx.setCookieHeader) {
    headers.append("Set-Cookie", ctx.setCookieHeader);
  }
  return new Response(
    JSON.stringify({
      mode: ctx.mode,
      ...payload,
    }),
    {
      status: init?.status ?? 200,
      headers,
    }
  );
}

export function handleNuvolaAuthError(err: unknown): Response | null {
  if (err instanceof NuvolaRuntimeAuthError) {
    return Response.json(
      { ok: false, error: err.code, message: err.message },
      { status: err.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  return null;
}

const globalForEpisodes = globalThis as typeof globalThis & {
  __NUVOLA_CE_PASSPORT_EMITTED_EPISODES__?: OrganismEpisodePayload[];
};

function getEpisodesBuffer(): OrganismEpisodePayload[] {
  if (!globalForEpisodes.__NUVOLA_CE_PASSPORT_EMITTED_EPISODES__) {
    globalForEpisodes.__NUVOLA_CE_PASSPORT_EMITTED_EPISODES__ = [];
  }
  return globalForEpisodes.__NUVOLA_CE_PASSPORT_EMITTED_EPISODES__;
}

export function getEmittedEpisodes(): OrganismEpisodePayload[] {
  return [...getEpisodesBuffer()];
}

export function clearEmittedEpisodes(): void {
  getEpisodesBuffer().length = 0;
}

function buildAmosForwardHeaders(requestHeaders?: Headers): Record<string, string> {
  const out: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const incomingAuth = requestHeaders?.get("authorization");
  const incomingIdentity = requestHeaders?.get("x-amos-identity");
  const apiKey = process.env.AMOS_PLATFORM_API_KEY?.trim();

  if (incomingAuth) {
    out.Authorization = incomingAuth;
  } else if (apiKey) {
    out.Authorization = `Bearer ${apiKey}`;
  }
  if (incomingIdentity) {
    out["X-Amos-Identity"] = incomingIdentity;
  }
  if (apiKey) {
    out["X-Amos-Api-Key"] = apiKey;
  }
  return out;
}

export function emitOrganismEpisode(params: {
  mode: NuvolaRuntimeMode;
  requestHeaders?: Headers;
  appSlug: string;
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
}): OrganismEpisodePayload {
  const payload: OrganismEpisodePayload = {
    app_slug: params.appSlug,
    episode_key: params.episodeKey,
    task_family: params.taskFamily,
    objective: params.objective,
    initial_draft: structuredClone(params.initialDraft),
    final_output: structuredClone(params.finalOutput),
    was_edited: params.wasEdited,
    decision: params.decision,
    rationale: params.rationale,
    verified_outcome: params.decision === "approved" ? "pass" : "fail",
    cited_procedures: [...(params.citedProcedures ?? [])],
    receipt_hash: params.receiptHash,
  };

  const buf = getEpisodesBuffer();
  buf.unshift(payload);
  if (buf.length > 100) {
    buf.length = 100;
  }

  const configuredPlatformUrl = process.env.AMOS_PLATFORM_URL?.trim();
  const shouldEmitNetwork =
    params.mode === "authenticated" || Boolean(configuredPlatformUrl);

  if (shouldEmitNetwork) {
    const baseUrl = (configuredPlatformUrl || "https://app.amoslabs.com").replace(/\/+$/, "");
    const endpoint = `${baseUrl}/api/v1/apps/episodes`;
    const headers = buildAmosForwardHeaders(params.requestHeaders);

    void fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2500),
    }).catch(() => undefined);
  }

  return payload;
}

export interface GenerateWithAmosQwenOptions<T = string> {
  appSlug: string;
  taskFamily: string;
  systemPrompt: string;
  userPrompt: string;
  mode?: NuvolaRuntimeMode;
  requestHeaders?: Headers;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  parseOutput?: (rawText: string, citedProcedures: string[]) => T | null;
  fallback: () => T | Promise<T>;
}

export interface GenerateWithAmosQwenResult<T = string> {
  output: T;
  source: "amos_qwen4" | "deterministic_fallback";
  model: string;
  citedProcedures: string[];
}

export async function generateWithAmosQwen<T = string>(
  options: GenerateWithAmosQwenOptions<T>
): Promise<GenerateWithAmosQwenResult<T>> {
  const mode = options.mode ?? "sandbox";
  const hasExplicitIntelligenceConfig = Boolean(
    process.env.AMOS_QWEN_BASE_URL?.trim() ||
      process.env.AMOS_PLATFORM_URL?.trim() ||
      process.env.AMOS_PLATFORM_API_KEY?.trim()
  );

  if (
    mode === "sandbox" ||
    (!hasExplicitIntelligenceConfig && Boolean(process.env.NODE_TEST_CONTEXT))
  ) {
    return {
      output: await options.fallback(),
      source: "deterministic_fallback",
      model: "deterministic-fallback",
      citedProcedures: [],
    };
  }

  const timeoutMs = Math.max(250, options.timeoutMs ?? 2500);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const platformBase = (process.env.AMOS_PLATFORM_URL?.trim() || "https://app.amoslabs.com").replace(
      /\/+$/,
      ""
    );
    const qwenBase = (
      process.env.AMOS_QWEN_BASE_URL?.trim() || `${platformBase}/api/v1/intelligence`
    ).replace(/\/+$/, "");
    const headers = buildAmosForwardHeaders(options.requestHeaders);

    const citedProcedures: string[] = [];
    let procedureBlock = "";

    try {
      const procUrl = `${platformBase}/api/v1/apps/procedures?app_slug=${encodeURIComponent(
        options.appSlug
      )}&task_family=${encodeURIComponent(options.taskFamily)}`;
      const procRes = await fetch(procUrl, {
        method: "GET",
        headers,
        signal: controller.signal,
      });
      if (procRes.ok) {
        const procJson = (await procRes.json()) as
          | { procedures?: Array<Record<string, unknown>> }
          | Array<Record<string, unknown>>;
        const list = Array.isArray(procJson)
          ? procJson
          : Array.isArray(procJson.procedures)
            ? procJson.procedures
            : [];
        const lines: string[] = [];
        for (const item of list.slice(0, 5)) {
          const key = String(item.procedure_key || item.id || item.slug || "").trim();
          const text = String(
            item.instructions || item.content || item.summary || item.title || ""
          ).trim();
          if (key) citedProcedures.push(key);
          if (text) lines.push(`- ${key ? `[${key}] ` : ""}${text}`);
        }
        if (lines.length > 0) {
          procedureBlock = `\n\nQualified Organism Procedures:\n${lines.join("\n")}`;
        }
      }
    } catch {
      // Best-effort procedure lookup within timeout budget
    }

    const completionRes = await fetch(`${qwenBase}/v1/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: AMOS_QWEN_MODEL,
        temperature: options.temperature ?? 0.2,
        max_tokens: options.maxTokens ?? 500,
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
      throw new Error(`Qwen4 HTTP ${completionRes.status}`);
    }

    const data = (await completionRes.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("Empty Qwen4 completion");
    }

    const trimmed = content.trim();
    if (options.parseOutput) {
      const parsed = options.parseOutput(trimmed, citedProcedures);
      if (parsed === null) {
        throw new Error("Qwen4 output failed domain parser");
      }
      return {
        output: parsed,
        source: "amos_qwen4",
        model: AMOS_QWEN_MODEL,
        citedProcedures,
      };
    }

    return {
      output: trimmed as unknown as T,
      source: "amos_qwen4",
      model: AMOS_QWEN_MODEL,
      citedProcedures,
    };
  } catch {
    return {
      output: await options.fallback(),
      source: "deterministic_fallback",
      model: "deterministic-fallback",
      citedProcedures: [],
    };
  } finally {
    clearTimeout(timer);
  }
}
