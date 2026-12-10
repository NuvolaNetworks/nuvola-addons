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
      body = JSON.parse(raw) as Record<string, unknown>;
    }
  } catch {
    return jsonWithRuntime(ctx, { ok: false, error: "Invalid JSON body" }, 400);
  }

  const action = body.action === "reject" ? "reject" : "approve";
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
