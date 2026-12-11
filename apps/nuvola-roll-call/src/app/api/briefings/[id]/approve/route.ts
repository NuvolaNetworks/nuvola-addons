import {
  authErrorResponse,
  jsonWithRuntime,
  resolveRequestRuntime,
} from "../../../../../lib/nuvola/runtime.ts";
import { getStoreStats, reviewBriefing } from "../../../../../lib/briefings/store.ts";

const INLINE_EDIT_KEYS = [
  "title",
  "summary",
  "talkingPoints",
  "statutoryCitations",
  "supervisorPrompt",
  "discussionPrompt",
  "fieldTakeaway",
  "targetShifts",
] as const;

const ACTION_ALIASES = new Map<string, "approve" | "reject">([
  ["approve", "approve"],
  ["approved", "approve"],
  ["reject", "reject"],
  ["rejected", "reject"],
  ["deny", "reject"],
  ["denied", "reject"],
]);

function resolveDecision(body: Record<string, unknown>): "approve" | "reject" | null {
  // Default to 'approve' only for an empty {} body with neither field present.
  if (body.action === undefined && body.decision === undefined) {
    return Object.keys(body).length === 0 ? "approve" : null;
  }
  let result: "approve" | "reject" | null = null;
  for (const field of [body.action, body.decision]) {
    if (field === undefined) continue;
    if (typeof field !== "string") return null;
    const normalized = field.trim().toLowerCase();
    // Explicit Map lookup: Object.prototype keys ('constructor', '__proto__',
    // 'toString', ...) never match and yield null -> HTTP 400.
    const mapped = ACTION_ALIASES.get(normalized) ?? null;
    if (mapped === null) return null;
    if (result !== null && result !== mapped) return null;
    result = mapped;
  }
  return result;
}

function extractEditedPayloadFromBody(
  body: Record<string, unknown>
): Record<string, unknown> | null {
  if (
    body.editedPayload !== undefined &&
    body.editedPayload !== null &&
    typeof body.editedPayload === "object" &&
    !Array.isArray(body.editedPayload)
  ) {
    return body.editedPayload as Record<string, unknown>;
  }

  const inlinePatch: Record<string, unknown> = {};
  let hasInline = false;
  for (const key of INLINE_EDIT_KEYS) {
    if (body[key] !== undefined) {
      inlinePatch[key] = body[key];
      hasInline = true;
    }
  }
  return hasInline ? inlinePatch : null;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return authErrorResponse(err);
  }

  const { id } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        return jsonWithRuntime(
          ctx,
          { ok: false, error: "Request body must be a JSON object" },
          400
        );
      }
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return jsonWithRuntime(ctx, { ok: false, error: "Invalid JSON body" }, 400);
  }

  const action = resolveDecision(body);
  if (action === null) {
    return jsonWithRuntime(
      ctx,
      {
        ok: false,
        error:
          "Unrecognized action/decision. Expected one of: approve, approved, reject, rejected, deny, denied",
      },
      400
    );
  }
  const reviewerName = ctx.authenticated
    ? ctx.userName
    : typeof body.reviewerName === "string" && body.reviewerName.trim()
      ? body.reviewerName.trim()
      : ctx.userName;

  const rationale =
    typeof body.rationale === "string"
      ? body.rationale
      : typeof body.notes === "string"
        ? body.notes
        : undefined;

  const editedPayload = extractEditedPayloadFromBody(body);

  try {
    const { briefing, receipt, preferencePair } = reviewBriefing(ctx.partitionKey, {
      briefingId: id,
      action,
      reviewerName,
      reviewerRole: ctx.membership,
      rationale,
      editedPayload,
      runtime: ctx,
    });

    return jsonWithRuntime(ctx, {
      ok: true,
      briefing,
      receipt,
      preferencePair,
      wasEdited: preferencePair.wasEdited,
      stats: getStoreStats(ctx.partitionKey),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Briefing review failed";
    return jsonWithRuntime(ctx, { ok: false, error: message }, 404);
  }
}
