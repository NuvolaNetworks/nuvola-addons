import {
  buildOfficerKey,
  readSessionFromRequest,
} from "../../../../lib/nuvola/token.ts";
import { DEMO_OFFICER_KEY, generateMockQuiz } from "../../../../lib/promo/store.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      rankTrack?: string;
      domain?: string;
      count?: number;
    };

    const session = readSessionFromRequest(request);
    const officerKey = session
      ? buildOfficerKey(session.corporation_id, session.user_id)
      : DEMO_OFFICER_KEY;

    const quiz = generateMockQuiz({
      rankTrack: body.rankTrack,
      domain: body.domain,
      count: body.count,
      officerKey,
    });

    return Response.json({ ok: true, quiz });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate practice exam";
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
