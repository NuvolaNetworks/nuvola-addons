import {
  MANDATED_COURSE_CATALOG,
  recordOfficerCourseCompletion,
  type MandatedCourseKey,
} from "../../../../../../lib/audit/store.ts";
import { resolveRequestContext } from "../../../../../../lib/nuvola/request-context.ts";

const VALID_COURSE_KEYS = new Set<string>(MANDATED_COURSE_CATALOG.map((c) => c.key));

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await context.params;
  let body: { courseKey?: string; agencyId?: string; verifiedBy?: string };
  try {
    body = (await request.json()) as {
      courseKey?: string;
      agencyId?: string;
      verifiedBy?: string;
    };
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!body.courseKey || !VALID_COURSE_KEYS.has(body.courseKey)) {
    return Response.json(
      { ok: false, error: "Invalid or missing courseKey." },
      { status: 400 }
    );
  }

  const ctx = resolveRequestContext(request, body.agencyId);
  const result = recordOfficerCourseCompletion({
    agencyId: ctx.agencyId,
    officerId: id,
    courseKey: body.courseKey as MandatedCourseKey,
    verifiedBy: body.verifiedBy?.trim() || ctx.actorName,
  });

  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: result.status });
  }

  return Response.json({
    ok: true,
    officer: result.officer,
    receipt: result.receipt,
  });
}
