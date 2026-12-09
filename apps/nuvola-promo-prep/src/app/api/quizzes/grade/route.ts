import {
  buildOfficerKey,
  readSessionFromRequest,
} from "../../../../lib/nuvola/token.ts";
import { DEMO_OFFICER_KEY, gradeQuizSubmission } from "../../../../lib/promo/store.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json().catch(() => null)) as {
      rankTrack?: string;
      answers?: Array<{ questionId: string; selectedIndex: number }>;
      elapsedSeconds?: number;
    } | null;

    if (!body || !Array.isArray(body.answers) || body.answers.length === 0) {
      return Response.json(
        { ok: false, error: "Request must include a non-empty answers array" },
        { status: 400 }
      );
    }

    const session = readSessionFromRequest(request);
    const officerKey = session
      ? buildOfficerKey(session.corporation_id, session.user_id)
      : DEMO_OFFICER_KEY;

    const gradeResult = gradeQuizSubmission({
      officerKey,
      officerName: session?.user_name,
      academyName: session?.corporation_name,
      rankTrack: body.rankTrack,
      answers: body.answers,
      elapsedSeconds: body.elapsedSeconds,
    });

    return Response.json({ ok: true, grade: gradeResult });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to grade practice exam";
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
