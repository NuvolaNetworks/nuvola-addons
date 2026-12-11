import {
  createDraftFromInput,
  decideApprovalQueueItem,
  getStudioSummary,
  listDrafts,
  listReceipts,
  parkDraftInApprovalQueue,
  updateDraftContent,
} from "../../../lib/domain/store.ts";
import {
  jsonWithRuntime,
  resolveRequestRuntime,
  runtimeAuthErrorResponse,
} from "../../../lib/nuvola/runtime.ts";
import type { CourseModule, ExamQuestion } from "../../../lib/domain/types.ts";

const INLINE_APPROVAL_EDIT_KEYS = [
  "title",
  "tcoleSubjectArea",
  "targetCeHours",
  "targetAudience",
  "outlineNotes",
  "statutoryReferences",
  "learningObjectives",
  "modules",
  "examBank",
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
  for (const key of INLINE_APPROVAL_EDIT_KEYS) {
    if (body[key] !== undefined) {
      inlinePatch[key] = body[key];
      hasInline = true;
    }
  }
  return hasInline ? inlinePatch : null;
}

export async function GET(request?: Request): Promise<Response> {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return runtimeAuthErrorResponse(err);
  }

  return jsonWithRuntime(ctx, {
    ok: true,
    drafts: listDrafts(ctx.partitionKey),
    receipts: listReceipts(ctx.partitionKey),
    summary: getStudioSummary(ctx.partitionKey),
  });
}

export async function POST(request: Request): Promise<Response> {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return runtimeAuthErrorResponse(err);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonWithRuntime(ctx, { ok: false, error: "Invalid JSON body." }, 400);
  }

  const demandId = typeof body.demandId === "string" ? body.demandId.trim() : undefined;
  const title = typeof body.title === "string" ? body.title.trim() : undefined;

  // targetCeHours is optional, but when present it must be a finite number in (0, 200].
  if (
    body.targetCeHours !== undefined &&
    (typeof body.targetCeHours !== "number" ||
      !Number.isFinite(body.targetCeHours) ||
      body.targetCeHours <= 0 ||
      body.targetCeHours > 200)
  ) {
    return jsonWithRuntime(
      ctx,
      { ok: false, error: "'targetCeHours' must be a finite number greater than 0 and at most 200." },
      400
    );
  }

  if (!demandId && !title) {
    return jsonWithRuntime(
      ctx,
      { ok: false, error: "Provide either 'demandId' or 'title' to create a TCOLE course draft." },
      400
    );
  }

  // NEVER allow request body to override authenticated corporation_id / academy_id
  const academyId = ctx.authenticated ? ctx.tenantKey : ctx.partitionKey;
  const instructorName = ctx.authenticated
    ? ctx.instructorName
    : typeof body.instructorName === "string" && body.instructorName.trim()
      ? body.instructorName.trim()
      : ctx.instructorName;
  const instructorEmail = ctx.authenticated
    ? ctx.instructorEmail
    : typeof body.instructorEmail === "string" && body.instructorEmail.trim()
      ? body.instructorEmail.trim()
      : ctx.instructorEmail;

  const draft = await createDraftFromInput(ctx.partitionKey, {
    demandId,
    title,
    tcoleSubjectArea:
      typeof body.tcoleSubjectArea === "string" ? body.tcoleSubjectArea : undefined,
    targetCeHours: typeof body.targetCeHours === "number" ? body.targetCeHours : undefined,
    outlineNotes: typeof body.outlineNotes === "string" ? body.outlineNotes : undefined,
    targetAudience: typeof body.targetAudience === "string" ? body.targetAudience : undefined,
    statutoryReferences: Array.isArray(body.statutoryReferences)
      ? body.statutoryReferences.filter((v): v is string => typeof v === "string")
      : undefined,
    learningObjectives: Array.isArray(body.learningObjectives)
      ? body.learningObjectives.filter((v): v is string => typeof v === "string")
      : undefined,
    academyId,
    instructorName,
    instructorEmail,
    runtime: ctx,
  });

  return jsonWithRuntime(
    ctx,
    {
      ok: true,
      draft,
      summary: getStudioSummary(ctx.partitionKey),
    },
    201
  );
}

export async function PATCH(request: Request): Promise<Response> {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return runtimeAuthErrorResponse(err);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonWithRuntime(ctx, { ok: false, error: "Invalid JSON body." }, 400);
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) {
    return jsonWithRuntime(ctx, { ok: false, error: "Draft 'id' is required." }, 400);
  }

  const defaultActor = ctx.authenticated
    ? ctx.instructorName
    : typeof body.actorName === "string" && body.actorName.trim()
      ? body.actorName.trim()
      : ctx.instructorName;

  const action = typeof body.action === "string" ? body.action : "update";

  // Inline approval edits can also carry targetCeHours; apply the same bound.
  if (
    action !== "park_for_approval" &&
    body.targetCeHours !== undefined &&
    (typeof body.targetCeHours !== "number" ||
      !Number.isFinite(body.targetCeHours) ||
      body.targetCeHours <= 0 ||
      body.targetCeHours > 200)
  ) {
    return jsonWithRuntime(
      ctx,
      { ok: false, error: "'targetCeHours' must be a finite number greater than 0 and at most 200." },
      400
    );
  }

  if (action === "park_for_approval") {
    const result = parkDraftInApprovalQueue(ctx.partitionKey, id, {
      requestedBy: defaultActor,
      notes: typeof body.notes === "string" ? body.notes : undefined,
    });
    if (!result.ok) {
      return jsonWithRuntime(
        ctx,
        { ok: false, error: result.error, draft: result.draft },
        result.status
      );
    }
    return jsonWithRuntime(ctx, {
      ok: true,
      draft: result.draft,
      summary: getStudioSummary(ctx.partitionKey),
    });
  }

  if (action === "approve_and_queue" || action === "request_changes") {
    const editedPayload = extractEditedPayloadFromBody(body);
    const notes =
      typeof body.notes === "string"
        ? body.notes
        : typeof body.rationale === "string"
          ? body.rationale
          : undefined;

    const result = decideApprovalQueueItem(ctx.partitionKey, id, {
      action,
      actorName: defaultActor,
      notes,
      editedPayload,
      runtime: ctx,
    });
    if (!result.ok) {
      return jsonWithRuntime(ctx, { ok: false, error: result.error }, result.status);
    }
    return jsonWithRuntime(ctx, {
      ok: true,
      draft: result.draft,
      receipt: result.receipt,
      preferencePair: result.preferencePair,
      wasEdited: result.preferencePair.wasEdited,
      summary: getStudioSummary(ctx.partitionKey),
    });
  }

  const updated = updateDraftContent(ctx.partitionKey, id, {
    title: typeof body.title === "string" ? body.title : undefined,
    tcoleSubjectArea:
      typeof body.tcoleSubjectArea === "string" ? body.tcoleSubjectArea : undefined,
    targetCeHours: typeof body.targetCeHours === "number" ? body.targetCeHours : undefined,
    targetAudience: typeof body.targetAudience === "string" ? body.targetAudience : undefined,
    outlineNotes: typeof body.outlineNotes === "string" ? body.outlineNotes : undefined,
    statutoryReferences: Array.isArray(body.statutoryReferences)
      ? body.statutoryReferences.filter((s): s is string => typeof s === "string")
      : undefined,
    learningObjectives: Array.isArray(body.learningObjectives)
      ? body.learningObjectives.filter((s): s is string => typeof s === "string")
      : undefined,
    modules: Array.isArray(body.modules) ? (body.modules as CourseModule[]) : undefined,
    examBank: Array.isArray(body.examBank) ? (body.examBank as ExamQuestion[]) : undefined,
    reviewNotes: typeof body.reviewNotes === "string" ? body.reviewNotes : undefined,
  });

  if (!updated) {
    return jsonWithRuntime(ctx, { ok: false, error: `Draft '${id}' not found.` }, 404);
  }

  return jsonWithRuntime(ctx, {
    ok: true,
    draft: updated,
    wasEdited: Boolean(updated.wasEdited),
    summary: getStudioSummary(ctx.partitionKey),
  });
}
