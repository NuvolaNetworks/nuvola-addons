import { getVerifiedSessionFromCookieHeader } from "../../../lib/nuvola/token.ts";
import {
  decideApproval,
  listApprovals,
  listReceipts,
} from "../../../lib/reciprocity/store.ts";

export async function GET(): Promise<Response> {
  return Response.json({
    ok: true,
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

  const approvalId = String(body.approvalId ?? "").trim();
  const action = body.action === "reject" ? "reject" : body.action === "approve" ? "approve" : null;

  if (!approvalId || !action) {
    return Response.json(
      {
        ok: false,
        error: "invalid_request",
        message: "approvalId and action ('approve' | 'reject') are required.",
      },
      { status: 400 }
    );
  }

  const verified = getVerifiedSessionFromCookieHeader(
    request.headers.get("cookie")
  );

  try {
    const decided = decideApproval({
      approvalId,
      action,
      decidedBy:
        typeof body.decidedBy === "string" && body.decidedBy.trim()
          ? body.decidedBy
          : verified
            ? `${verified.memberName} (Badge ${verified.badgeNumber})`
            : undefined,
      officerNote:
        typeof body.officerNote === "string" ? body.officerNote : undefined,
    });

    return Response.json({
      ok: true,
      ...decided,
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        error: "approval_not_found",
        message: err instanceof Error ? err.message : "Approval decision failed.",
      },
      { status: 404 }
    );
  }
}
