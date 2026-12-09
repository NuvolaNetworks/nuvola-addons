import { readSessionFromRequest } from "../../../lib/nuvola/token.ts";
import {
  createApprovalRequest,
  listGovernanceState,
  resolveApprovalRequest,
} from "../../../lib/promo/store.ts";

export async function GET(): Promise<Response> {
  const state = listGovernanceState();
  return Response.json({ ok: true, ...state });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json().catch(() => null)) as {
      operation?: "create" | "resolve";
      id?: string;
      decision?: "approved" | "rejected";
      actionType?:
        | "agency_readiness_digest"
        | "remediation_assignment"
        | "oral_board_review_request"
        | "roster_export";
      title?: string;
      summary?: string;
      targetAgency?: string;
      riskLevel?: "medium" | "high";
    } | null;

    if (!body) {
      return Response.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
    }

    const session = readSessionFromRequest(request);
    const actorName = session?.user_name ?? "Sgt. R. Delgado (Training Admin)";

    if (body.operation === "resolve") {
      if (!body.id || (body.decision !== "approved" && body.decision !== "rejected")) {
        return Response.json(
          { ok: false, error: "Resolve requires id and decision ('approved' | 'rejected')" },
          { status: 400 }
        );
      }
      const resolved = resolveApprovalRequest(body.id, body.decision, actorName);
      return Response.json({ ok: true, ...resolved, governance: listGovernanceState() });
    }

    if (!body.title || !body.summary) {
      return Response.json(
        { ok: false, error: "Create requires title and summary" },
        { status: 400 }
      );
    }

    const created = createApprovalRequest({
      actionType: body.actionType ?? "agency_readiness_digest",
      title: body.title,
      summary: body.summary,
      requestedBy: actorName,
      targetAgency: body.targetAgency ?? session?.corporation_name ?? "Classen-Buck Regional Training Academy",
      riskLevel: body.riskLevel ?? "medium",
    });

    return Response.json({ ok: true, approval: created, governance: listGovernanceState() }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Governance action failed";
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
