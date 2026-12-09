import {
  createDraftFromInput,
  decideApprovalQueueItem,
  getStudioSummary,
  listDrafts,
  listReceipts,
  parkDraftInApprovalQueue,
  updateDraftContent,
} from "../../../lib/domain/store.ts";
import { resolveSessionFromRequest } from "../../../lib/nuvola/token.ts";
import type { CourseModule, ExamQuestion } from "../../../lib/domain/types.ts";

export async function GET(): Promise<Response> {
  return Response.json({
    ok: true,
    drafts: listDrafts(),
    receipts: listReceipts(),
    summary: getStudioSummary(),
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const demandId = typeof body.demandId === "string" ? body.demandId.trim() : undefined;
  const title = typeof body.title === "string" ? body.title.trim() : undefined;

  if (!demandId && !title) {
    return Response.json(
      { ok: false, error: "Provide either 'demandId' or 'title' to create a TCOLE course draft." },
      { status: 400 }
    );
  }

  const session = resolveSessionFromRequest(request);
  const academyId = session.authenticated ? session.session.academy_id : "classen-academy-demo";
  const instructorName = session.authenticated
    ? session.session.user_name
    : typeof body.instructorName === "string" && body.instructorName.trim()
      ? body.instructorName.trim()
      : "Sgt. Jordan Ramirez (Demo TCOLE SME)";
  const instructorEmail = session.authenticated
    ? session.session.user_email
    : typeof body.instructorEmail === "string" && body.instructorEmail.trim()
      ? body.instructorEmail.trim()
      : "j.ramirez@nuvolaacademy.com";

  const draft = createDraftFromInput({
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
  });

  return Response.json(
    {
      ok: true,
      draft,
      summary: getStudioSummary(),
    },
    { status: 201 }
  );
}

export async function PATCH(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) {
    return Response.json({ ok: false, error: "Draft 'id' is required." }, { status: 400 });
  }

  const session = resolveSessionFromRequest(request);
  const defaultActor = session.authenticated
    ? session.session.user_name
    : typeof body.actorName === "string" && body.actorName.trim()
      ? body.actorName.trim()
      : "Sgt. Jordan Ramirez (TCOLE SME)";

  const action = typeof body.action === "string" ? body.action : "update";

  if (action === "park_for_approval") {
    const result = parkDraftInApprovalQueue(id, {
      requestedBy: defaultActor,
      notes: typeof body.notes === "string" ? body.notes : undefined,
    });
    if (!result.ok) {
      return Response.json(
        { ok: false, error: result.error, draft: result.draft },
        { status: result.status }
      );
    }
    return Response.json({
      ok: true,
      draft: result.draft,
      summary: getStudioSummary(),
    });
  }

  if (action === "approve_and_queue" || action === "request_changes") {
    const result = decideApprovalQueueItem(id, {
      action,
      actorName: defaultActor,
      notes: typeof body.notes === "string" ? body.notes : undefined,
    });
    if (!result.ok) {
      return Response.json({ ok: false, error: result.error }, { status: result.status });
    }
    return Response.json({
      ok: true,
      draft: result.draft,
      receipt: result.receipt,
      summary: getStudioSummary(),
    });
  }

  const updated = updateDraftContent(id, {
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
    return Response.json({ ok: false, error: `Draft '${id}' not found.` }, { status: 404 });
  }

  return Response.json({
    ok: true,
    draft: updated,
    summary: getStudioSummary(),
  });
}
