import { readSessionFromRequest } from "../../../lib/nuvola/token.ts";
import {
  VALID_TOPICS,
  generateRollCallBriefing,
  getStoreStats,
  listAttendance,
  listBriefings,
  listReceipts,
  type BriefingTopic,
} from "../../../lib/briefings/store.ts";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const topic = url.searchParams.get("topic");
  const status = url.searchParams.get("status");
  const search = url.searchParams.get("search");

  return Response.json(
    {
      briefings: listBriefings({ topic, status, search }),
      attendance: listAttendance(),
      receipts: listReceipts(40),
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

  const rawTopic = typeof body.topic === "string" ? body.topic : "legislative_update";
  const focusArea =
    typeof body.focusArea === "string"
      ? body.focusArea.trim()
      : typeof body.focus_area === "string"
        ? body.focus_area.trim()
        : "";

  if (!VALID_TOPICS.includes(rawTopic as BriefingTopic)) {
    return Response.json(
      { ok: false, error: `Invalid topic. Expected one of: ${VALID_TOPICS.join(", ")}` },
      { status: 400 }
    );
  }

  if (!focusArea) {
    return Response.json(
      { ok: false, error: "focusArea is required to generate a 5-minute roll-call briefing" },
      { status: 400 }
    );
  }

  const session = readSessionFromRequest(request);
  const createdBy =
    session?.user_name ??
    (typeof body.createdBy === "string" && body.createdBy.trim()
      ? body.createdBy.trim()
      : "Sgt. Elena Morales (Demo Mode)");

  const { briefing, receipt } = generateRollCallBriefing({
    topic: rawTopic as BriefingTopic,
    focusArea,
    title: typeof body.title === "string" ? body.title : undefined,
    jurisdiction: typeof body.jurisdiction === "string" ? body.jurisdiction : undefined,
    statutoryFocus:
      typeof body.statutoryFocus === "string"
        ? body.statutoryFocus
        : typeof body.statutory_focus === "string"
          ? body.statutory_focus
          : undefined,
    targetShifts: Array.isArray(body.targetShifts)
      ? body.targetShifts.filter((s): s is string => typeof s === "string")
      : undefined,
    createdBy,
    source: "ai_generated",
    agencyId: session ? String(session.corporation_id) : "agency-classen-pd",
  });

  return Response.json(
    {
      ok: true,
      briefing,
      receipt,
      stats: getStoreStats(),
    },
    { status: 201 }
  );
}
