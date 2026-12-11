import {
  authErrorResponse,
  jsonWithRuntime,
  resolveRequestRuntime,
  withRuntimeHeaders,
} from "../../../../lib/nuvola/runtime.ts";
import {
  exportRosterCsv,
  exportRosterMarkdown,
  getStoreStats,
  listAttendance,
  recordShiftAttendance,
} from "../../../../lib/briefings/store.ts";

export async function GET(request: Request) {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return authErrorResponse(err);
  }

  const url = new URL(request.url);
  const briefingId = url.searchParams.get("briefingId");
  const format = url.searchParams.get("format");
  // Sanitize briefingId for safe Content-Disposition filenames.
  const safeBriefingId = briefingId
    ? briefingId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)
    : "";

  if (format === "csv") {
    const csv = exportRosterCsv(ctx.partitionKey, briefingId);
    const filename = safeBriefingId
      ? `roll-call-roster-${safeBriefingId}.csv`
      : "roll-call-roster-all.csv";
    return new Response(csv, {
      status: 200,
      headers: withRuntimeHeaders(ctx, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename=${filename}`,
      }),
    });
  }

  if (format === "markdown" || format === "md") {
    const md = exportRosterMarkdown(ctx.partitionKey, briefingId);
    const filename = safeBriefingId
      ? `roll-call-roster-${safeBriefingId}.md`
      : "roll-call-roster-all.md";
    return new Response(md, {
      status: 200,
      headers: withRuntimeHeaders(ctx, {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename=${filename}`,
      }),
    });
  }

  return jsonWithRuntime(ctx, {
    attendance: listAttendance(ctx.partitionKey, briefingId),
    stats: getStoreStats(ctx.partitionKey),
  });
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = resolveRequestRuntime(request);
  } catch (err) {
    return authErrorResponse(err);
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonWithRuntime(
        ctx,
        { ok: false, error: "Request body must be a JSON object" },
        400
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonWithRuntime(ctx, { ok: false, error: "Invalid JSON body" }, 400);
  }

  const briefingId =
    typeof body.briefingId === "string"
      ? body.briefingId
      : typeof body.briefing_id === "string"
        ? body.briefing_id
        : "";
  const badgeNumber =
    typeof body.badgeNumber === "string"
      ? body.badgeNumber
      : typeof body.badge_number === "string"
        ? body.badge_number
        : "";
  const officerName =
    typeof body.officerName === "string"
      ? body.officerName
      : typeof body.officer_name === "string"
        ? body.officer_name
        : "";
  const shiftName =
    typeof body.shiftName === "string"
      ? body.shiftName
      : typeof body.shift_name === "string"
        ? body.shift_name
        : "Alpha Shift (0600-1400)";
  const squad = typeof body.squad === "string" ? body.squad : undefined;
  const answers = Array.isArray(body.answers) ? body.answers.map((n) => Number(n)) : [];

  const recordedBy = ctx.authenticated
    ? ctx.userName
    : typeof body.recordedBy === "string" && body.recordedBy.trim()
      ? body.recordedBy.trim()
      : ctx.userName;

  try {
    const result = recordShiftAttendance(ctx.partitionKey, {
      briefingId,
      badgeNumber,
      officerName,
      shiftName,
      squad,
      answers,
      recordedBy,
      // NEVER allow body to override authenticated corporation_id
      agencyId: ctx.authenticated ? ctx.tenantKey : ctx.partitionKey,
    });

    return jsonWithRuntime(
      ctx,
      {
        ok: true,
        ...result,
        stats: getStoreStats(ctx.partitionKey),
      },
      201
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to record shift attendance";
    const status = message.includes("not found") ? 404 : 400;
    return jsonWithRuntime(ctx, { ok: false, error: message }, status);
  }
}
