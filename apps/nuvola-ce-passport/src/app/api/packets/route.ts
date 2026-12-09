import { getVerifiedSessionFromCookieHeader } from "../../../lib/nuvola/token.ts";
import {
  APPROVAL_ROUTE_LABELS,
  isValidTargetState,
  SUPPORTED_STATE_CODES,
} from "../../../lib/reciprocity/states.ts";
import {
  addCertificate,
  assembleAndQueuePacket,
  listApprovals,
  listCertificates,
  listPackets,
  listReceipts,
} from "../../../lib/reciprocity/store.ts";
import type { ApprovalRouteId, TargetStateCode } from "../../../lib/reciprocity/types.ts";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const targetState = url.searchParams.get("targetState") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;

  return Response.json({
    ok: true,
    certificates: listCertificates(),
    packets: listPackets({ targetState, status }),
    approvals: listApprovals(),
    receipts: listReceipts(),
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json(
      { ok: false, error: "invalid_json", message: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const verified = getVerifiedSessionFromCookieHeader(
    request.headers.get("cookie")
  );
  const action =
    typeof body.action === "string"
      ? body.action
      : body.courseCode && body.title
        ? "add_certificate"
        : "assemble_packet";

  if (action === "add_certificate") {
    const courseCode = String(body.courseCode ?? "").trim();
    const title = String(body.title ?? "").trim();
    const hours = Number(body.hours ?? 0);

    if (!courseCode || !title || !Number.isFinite(hours) || hours <= 0) {
      return Response.json(
        {
          ok: false,
          error: "invalid_certificate",
          message: "courseCode, title, and a positive numeric hours value are required.",
        },
        { status: 400 }
      );
    }

    const topicTags = Array.isArray(body.topicTags)
      ? body.topicTags.map(String)
      : typeof body.topicTags === "string"
        ? body.topicTags.split(",").map((s) => s.trim()).filter(Boolean)
        : [];

    const created = addCertificate({
      courseCode,
      title,
      provider: typeof body.provider === "string" ? body.provider : undefined,
      originState: typeof body.originState === "string" ? body.originState : undefined,
      completedAt: typeof body.completedAt === "string" ? body.completedAt : undefined,
      hours,
      iadlestNcp: Boolean(body.iadlestNcp),
      iadlestId: typeof body.iadlestId === "string" ? body.iadlestId : undefined,
      certificateNumber:
        typeof body.certificateNumber === "string" ? body.certificateNumber : undefined,
      topicTags,
      txStateSpecificOnly: Boolean(body.txStateSpecificOnly),
      syllabusSummary:
        typeof body.syllabusSummary === "string" ? body.syllabusSummary : undefined,
      instructorCredentials:
        typeof body.instructorCredentials === "string"
          ? body.instructorCredentials
          : undefined,
      actor: verified?.memberName,
    });

    return Response.json(
      {
        ok: true,
        action: "add_certificate",
        certificate: created.certificate,
        receipt: created.receipt,
      },
      { status: 201 }
    );
  }

  if (action === "assemble_packet") {
    const rawState = String(body.targetState ?? "").toUpperCase();
    if (!isValidTargetState(rawState)) {
      return Response.json(
        {
          ok: false,
          error: "invalid_target_state",
          message: `targetState must be one of: ${SUPPORTED_STATE_CODES.join(", ")}.`,
        },
        { status: 400 }
      );
    }

    const approvalRoute =
      typeof body.approvalRoute === "string" &&
      body.approvalRoute in APPROVAL_ROUTE_LABELS
        ? (body.approvalRoute as ApprovalRouteId)
        : undefined;

    const pricingTier =
      body.pricingTier === "$29 one-time filing packet"
        ? "$29 one-time filing packet"
        : "$9/mo member";

    const result = assembleAndQueuePacket({
      targetState: rawState as TargetStateCode,
      memberId: verified?.memberId,
      officerName:
        typeof body.officerName === "string" && body.officerName.trim()
          ? body.officerName
          : verified?.memberName,
      badgeNumber:
        typeof body.badgeNumber === "string" && body.badgeNumber.trim()
          ? body.badgeNumber
          : verified?.badgeNumber,
      tcolePid:
        typeof body.tcolePid === "string" && body.tcolePid.trim()
          ? body.tcolePid
          : verified?.tcolePid,
      homeState:
        typeof body.homeState === "string" && body.homeState.trim()
          ? body.homeState
          : verified?.homeState,
      originatingAgency:
        typeof body.originatingAgency === "string" && body.originatingAgency.trim()
          ? body.originatingAgency
          : verified?.agencyName,
      targetAgency:
        typeof body.targetAgency === "string" ? body.targetAgency : undefined,
      approvalRoute,
      pricingTier,
      actor: verified
        ? `${verified.memberName} (${verified.academyName})`
        : "Nuvola CE Passport UI",
    });

    return Response.json(
      {
        ok: true,
        action: "assemble_packet",
        packet: result.packet,
        approval: result.approval,
        receipt: result.receipt,
        autoSubmitted: false,
      },
      { status: 201 }
    );
  }

  return Response.json(
    {
      ok: false,
      error: "unknown_action",
      message: `Unsupported action "${action}". Expected "add_certificate" or "assemble_packet".`,
    },
    { status: 400 }
  );
}
