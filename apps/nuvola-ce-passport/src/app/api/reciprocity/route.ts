import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../lib/nuvola/runtime.ts";
import { evaluateReciprocity } from "../../../lib/reciprocity/engine.ts";
import {
  APPROVAL_ROUTE_LABELS,
  isValidTargetState,
  STATE_POST_RULES,
  SUPPORTED_STATE_CODES,
} from "../../../lib/reciprocity/states.ts";
import { listCertificates } from "../../../lib/reciprocity/store.ts";
import type { TargetStateCode } from "../../../lib/reciprocity/types.ts";

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    const url = new URL(request.url);
    const rawState = (url.searchParams.get("state") ?? "MO").toUpperCase();

    if (!isValidTargetState(rawState)) {
      return jsonWithNuvolaContext(
        ctx,
        {
          ok: false,
          error: "unsupported_state",
          message: `Unsupported state "${rawState}". Supported: ${SUPPORTED_STATE_CODES.join(", ")}.`,
        },
        { status: 400 }
      );
    }

    const certificates = listCertificates(ctx.partitionKey);
    const analysis = evaluateReciprocity(certificates, rawState as TargetStateCode);

    const statesOverview = SUPPORTED_STATE_CODES.map((code) => {
      const evalForState = evaluateReciprocity(certificates, code);
      const rule = STATE_POST_RULES[code];
      return {
        code,
        name: rule.name,
        postAuthority: rule.postAuthority,
        requiredHours: rule.requiredHours,
        cycleLabel: rule.cycleLabel,
        acceptedRoutes: rule.acceptedRoutes,
        preferredRoute: rule.preferredRoute,
        preferredRouteLabel: APPROVAL_ROUTE_LABELS[rule.preferredRoute],
        projectedAcceptedHours: evalForState.projectedAcceptedHours,
        readinessPercent: evalForState.readinessPercent,
        missingTopicCount: evalForState.missingTopics.length,
        status: evalForState.status,
      };
    });

    return jsonWithNuvolaContext(ctx, {
      ok: true,
      selectedState: rawState,
      analysis,
      statesOverview,
      routeLabels: APPROVAL_ROUTE_LABELS,
      certificates,
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "reciprocity_failed" }, { status: 500 });
  }
}
