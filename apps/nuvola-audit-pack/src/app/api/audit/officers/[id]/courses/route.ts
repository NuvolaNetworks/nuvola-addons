import {
  MANDATED_COURSE_CATALOG,
  recordOfficerCourseCompletion,
  type MandatedCourseKey,
} from "../../../../../../lib/audit/store.ts";
import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../../../../lib/nuvola/runtime.ts";

const VALID_COURSE_KEYS = new Set<string>(MANDATED_COURSE_CATALOG.map((c) => c.key));

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const { id } = await context.params;
    let body: { courseKey?: string; verifiedBy?: string };
    try {
      body = (await request.json()) as {
        courseKey?: string;
        verifiedBy?: string;
      };
    } catch {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    if (!body.courseKey || !VALID_COURSE_KEYS.has(body.courseKey)) {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: "Invalid or missing courseKey." },
        { status: 400 }
      );
    }

    const result = recordOfficerCourseCompletion({
      partitionKey: ctx.partitionKey,
      agencyId: ctx.agencyId,
      officerId: id,
      courseKey: body.courseKey as MandatedCourseKey,
      verifiedBy: body.verifiedBy?.trim() || ctx.actorName,
    });

    if (!result.ok) {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: result.error },
        { status: result.status }
      );
    }

    return jsonWithNuvolaContext(ctx, {
      ok: true,
      officer: result.officer,
      receipt: result.receipt,
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Failed to verify course" }, { status: 500 });
  }
}
