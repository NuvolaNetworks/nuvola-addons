import {
  generateWithAmosQwen,
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../../lib/nuvola/runtime.ts";
import { gradeQuizSubmission } from "../../../../lib/promo/store.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const body = (await request.json().catch(() => null)) as {
      rankTrack?: string;
      answers?: Array<{ questionId: string; selectedIndex: number }>;
      elapsedSeconds?: number;
    } | null;

    if (!body || !Array.isArray(body.answers) || body.answers.length === 0) {
      return jsonWithNuvolaContext(
        ctx,
        { ok: false, error: "Request must include a non-empty answers array" },
        { status: 400 }
      );
    }

    const gradeResult = gradeQuizSubmission({
      partitionKey: ctx.partitionKey,
      officerKey: ctx.officerKey,
      officerName: ctx.mode === "authenticated" ? ctx.userName : undefined,
      academyName: ctx.mode === "authenticated" ? ctx.corporationName : undefined,
      rankTrack: body.rankTrack,
      answers: body.answers,
      elapsedSeconds: body.elapsedSeconds,
    });

    const missedCitations = gradeResult.results
      .filter((r) => !r.isCorrect)
      .map((r) => r.citation);

    const coaching = await generateWithAmosQwen<string>({
      appSlug: "nuvola-promo-prep",
      taskFamily: "promo_quiz_coaching",
      mode: ctx.mode,
      requestHeaders: ctx.requestHeaders,
      systemPrompt:
        "You are an expert Texas law enforcement promotional exam coach for Sergeant, Lieutenant, Detective, and TCOLE proficiency tracks. Provide a concise 2-sentence statutory remediation prescription citing exact Texas Penal Code, CCP, or SCOTUS authorities.",
      userPrompt: `Track: ${gradeResult.rankTrack}. Score: ${gradeResult.scorePercent}% (${gradeResult.correctCount}/${gradeResult.totalCount}). Missed citations: ${missedCitations.join("; ") || "None"}. Weakest domain: ${gradeResult.updatedReadiness.weakestDomain.label} (${gradeResult.updatedReadiness.weakestDomain.weakestCitation}).`,
      fallback: () => gradeResult.nextStudyFocus,
    });

    gradeResult.coachingFeedback = coaching.output;
    gradeResult.coachingSource = coaching.source;
    gradeResult.nextStudyFocus = coaching.output;

    return jsonWithNuvolaContext(ctx, { ok: true, grade: gradeResult });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    const message = err instanceof Error ? err.message : "Failed to grade practice exam";
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
