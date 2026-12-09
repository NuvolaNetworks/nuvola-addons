import { readSessionFromRequest } from "../../../../lib/nuvola/token.ts";
import {
  exportRosterCsv,
  exportRosterMarkdown,
  getStoreStats,
  listAttendance,
  recordShiftAttendance,
} from "../../../../lib/briefings/store.ts";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const briefingId = url.searchParams.get("briefingId");
  const format = url.searchParams.get("format");

  if (format === "csv") {
    const csv = exportRosterCsv(briefingId);
    const filename = briefingId ? `roll-call-roster-${briefingId}.csv` : "roll-call-roster-all.csv";
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (format === "markdown" || format === "md") {
    const md = exportRosterMarkdown(briefingId);
    const filename = briefingId ? `roll-call-roster-${briefingId}.md` : "roll-call-roster-all.md";
    return new Response(md, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return Response.json(
    {
      attendance: listAttendance(briefingId),
      stats: getStoreStats(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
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

  const session = readSessionFromRequest(request);
  const recordedBy =
    session?.user_name ??
    (typeof body.recordedBy === "string" && body.recordedBy.trim()
      ? body.recordedBy.trim()
      : "Sgt. Elena Morales (Demo Mode)");

  try {
    const result = recordShiftAttendance({
      briefingId,
      badgeNumber,
      officerName,
      shiftName,
      squad,
      answers,
      recordedBy,
      agencyId: session ? String(session.corporation_id) : "agency-classen-pd",
    });

    return Response.json(
      {
        ok: true,
        ...result,
        stats: getStoreStats(),
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to record shift attendance";
    const status = message.includes("not found") ? 404 : 400;
    return Response.json({ ok: false, error: message }, { status });
  }
}
