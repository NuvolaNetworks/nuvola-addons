import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../../lib/nuvola/runtime.ts";
import { generateMockQuiz } from "../../../../lib/promo/store.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const body = (await request.json().catch(() => ({}))) as {
      rankTrack?: string;
      domain?: string;
      count?: number;
    };

    const quiz = generateMockQuiz({
      partitionKey: ctx.partitionKey,
      rankTrack: body.rankTrack,
      domain: body.domain,
      count: body.count,
      officerKey: ctx.officerKey,
    });

    return jsonWithNuvolaContext(ctx, { ok: true, quiz });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    const message = err instanceof Error ? err.message : "Failed to generate practice exam";
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
