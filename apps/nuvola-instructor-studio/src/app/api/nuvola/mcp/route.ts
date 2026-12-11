import {
  createDraftFromInput,
  getDraftById,
  listDemandRadar,
  parkDraftInApprovalQueue,
} from "../../../../lib/domain/store.ts";
import {
  extractCanonicalTenantKey,
  type RuntimeContext,
} from "../../../../lib/nuvola/runtime.ts";
import {
  extractBearerToken,
  hasScopes,
  verifyNuvolaCallToken,
} from "../../../../lib/nuvola/token.ts";

const MCP_SERVER_INFO = {
  name: "nuvola-instructor-studio",
  version: "1.0.0",
};

interface McpToolDefinition {
  name: string;
  description: string;
  requiredScopes: string[];
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "get_course_demand_radar",
    description:
      "List high-demand TCOLE/POST continuing-education courses learners and agencies are requesting that are not yet in the Nuvola catalog, ranked by demand score with target CE hours and estimated monthly Instructor Revenue Pool share.",
    requiredScopes: ["courses.read"],
    inputSchema: {
      type: "object",
      properties: {
        subjectArea: {
          type: "string",
          description: "Optional TCOLE subject area substring filter (or 'All').",
        },
        urgency: {
          type: "string",
          enum: ["all", "critical", "high", "rising"],
          description: "Optional urgency filter.",
        },
        minDemandScore: {
          type: "number",
          description: "Minimum demand score threshold (0-100).",
        },
        limit: {
          type: "number",
          description: "Maximum number of demand radar gaps to return.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "scaffold_tcole_syllabus",
    description:
      "Turn a topic outline (or demandId from the Demand Radar) and target CE hours into a TCOLE-structured lesson plan with measurable learning objectives, timed module breakdown, statutory references, 10-question exam bank, and live compliance readiness score.",
    requiredScopes: ["courses.read", "member_data.write"],
    inputSchema: {
      type: "object",
      properties: {
        demandId: {
          type: "string",
          description: "Optional Demand Radar ID/slug to seed the syllabus from.",
        },
        title: {
          type: "string",
          description: "Course title (required if demandId is not provided).",
        },
        tcoleSubjectArea: {
          type: "string",
          description: "TCOLE/POST subject area category.",
        },
        targetCeHours: {
          type: "number",
          description: "Target continuing education hours (1 to 8).",
        },
        outlineNotes: {
          type: "string",
          description: "Topic outline, operational focus, or instructor notes.",
        },
        targetAudience: {
          type: "string",
          description: "Intended law enforcement audience.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "queue_course_submission",
    description:
      "Validate a drafted course against the TCOLE compliance checklist and park it in the Instructor Review Approval Queue for explicit instructor/admin sign-off before submitting to Nuvola's review queue. NEVER auto-publishes or bypasses human approval.",
    requiredScopes: ["courses.read", "member_data.write"],
    inputSchema: {
      type: "object",
      properties: {
        draftId: {
          type: "string",
          description: "ID of the course draft to validate and park for instructor approval.",
        },
        notes: {
          type: "string",
          description: "Optional context note for the reviewing instructor SME.",
        },
      },
      required: ["draftId"],
      additionalProperties: false,
    },
  },
];

function jsonRpcSuccess(id: unknown, result: unknown, status = 200): Response {
  return Response.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      result,
    },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

function jsonRpcError(
  id: unknown,
  code: number,
  message: string,
  status: number,
  data?: unknown
): Response {
  return Response.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      error: {
        code,
        message,
        ...(data !== undefined ? { data } : {}),
      },
    },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function GET(): Promise<Response> {
  return Response.json({
    protocol: "mcp-jsonrpc-2.0",
    service: "nuvola-instructor-studio",
    auth: "Authorization: Bearer <nuvola:plugin:call HS256 JWT>",
    tools: MCP_TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      required_scopes: t.requiredScopes,
    })),
  });
}

export async function POST(request: Request): Promise<Response> {
  const rawAuthHeader = request.headers.get("authorization");
  const bearer = extractBearerToken(rawAuthHeader);
  if (!bearer) {
    return jsonRpcError(
      null,
      -32001,
      "Unauthorized: missing Authorization Bearer token (nuvola:plugin:call).",
      401,
      { code: "token_missing" }
    );
  }

  const verified = verifyNuvolaCallToken(bearer);
  if (!verified.ok) {
    return jsonRpcError(null, -32001, `Unauthorized: ${verified.error}`, verified.status, {
      code: verified.code,
    });
  }

  let tenantKey: string;
  try {
    tenantKey = extractCanonicalTenantKey(verified.claims as unknown as Record<string, unknown>);
  } catch {
    return jsonRpcError(
      null,
      -32001,
      "Unauthorized: call token missing corporation_id / academy_id claim.",
      401,
      { code: "missing_tenant_claim" }
    );
  }

  let body: { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> };
  try {
    body = (await request.json()) as {
      jsonrpc?: unknown;
      id?: unknown;
      method?: unknown;
      params?: Record<string, unknown>;
    };
  } catch {
    return jsonRpcError(null, -32700, "Parse error: invalid JSON body.", 400);
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return jsonRpcError(null, -32600, "Invalid Request: JSON body must be a JSON object.", 400);
  }

  const rpcId = body.id ?? null;
  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return jsonRpcError(rpcId, -32600, "Invalid Request: expected JSON-RPC 2.0 envelope.", 400);
  }

  const claims = verified.claims;
  const partitionKey = `tenant:${tenantKey}`;

  const runtimeCtx: RuntimeContext = {
    mode: "authenticated",
    authenticated: true,
    partitionKey,
    tenantKey,
    academyId: tenantKey,
    academyName:
      typeof claims.academy_name === "string" && claims.academy_name.trim()
        ? claims.academy_name
        : `Nuvola Academy #${tenantKey}`,
    agencyName:
      typeof claims.agency_name === "string" && claims.agency_name.trim()
        ? claims.agency_name
        : `Nuvola Agency #${tenantKey}`,
    instructorName:
      typeof claims.user_name === "string" && claims.user_name.trim()
        ? claims.user_name
        : "Nuvola Instructor SME",
    instructorEmail:
      typeof claims.user_email === "string" && claims.user_email.trim()
        ? claims.user_email
        : "instructor@nuvolaacademy.com",
    role: typeof claims.role === "string" && claims.role.trim() ? claims.role : "pool_instructor",
    poolStatus: claims.pool_status === "pro_instructor" ? "pro_instructor" : "active_pool_sme",
    scopes: [...(claims.scopes ?? [])],
    forwardAuthHeader: rawAuthHeader ?? undefined,
    forwardAmosIdentity: request.headers.get("x-amos-identity") ?? undefined,
  };

  if (body.method === "initialize") {
    return jsonRpcSuccess(rpcId, {
      protocolVersion: "2024-11-05",
      serverInfo: MCP_SERVER_INFO,
      capabilities: {
        tools: {},
      },
      nuvolaContext: {
        mode: "authenticated",
        academyId: tenantKey,
        grantedScopes: claims.scopes,
      },
    });
  }

  if (body.method === "notifications/initialized" || body.method === "ping") {
    return jsonRpcSuccess(rpcId, { ok: true, mode: "authenticated" });
  }

  if (body.method === "tools/list") {
    return jsonRpcSuccess(rpcId, {
      tools: MCP_TOOLS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: {
          requiredScopes: tool.requiredScopes,
          humanApprovalRequiredForPublish: tool.name === "queue_course_submission",
        },
      })),
    });
  }

  if (body.method === "tools/call") {
    const params = body.params ?? {};
    if (params.arguments !== undefined &&
        (typeof params.arguments !== "object" || params.arguments === null || Array.isArray(params.arguments))) {
      return jsonRpcError(rpcId, -32602, "Invalid params: 'arguments' must be a JSON object.", 400);
    }
    const toolName = typeof params.name === "string" ? params.name : "";
    const args =
      params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
        ? (params.arguments as Record<string, unknown>)
        : {};

    const tool = MCP_TOOLS.find((t) => t.name === toolName);
    if (!tool) {
      return jsonRpcError(rpcId, -32601, `Unknown MCP tool '${toolName}'.`, 404);
    }

    if (!hasScopes(claims.scopes, tool.requiredScopes)) {
      return jsonRpcError(
        rpcId,
        -32003,
        `Forbidden: tool '${tool.name}' requires scopes [${tool.requiredScopes.join(", ")}].`,
        403,
        {
          code: "insufficient_scope",
          requiredScopes: tool.requiredScopes,
          grantedScopes: claims.scopes,
        }
      );
    }

    if (tool.name === "get_course_demand_radar") {
      const items = listDemandRadar(partitionKey, {
        subjectArea: typeof args.subjectArea === "string" ? args.subjectArea : undefined,
        urgency: typeof args.urgency === "string" ? args.urgency : undefined,
        minDemandScore:
          typeof args.minDemandScore === "number" ? args.minDemandScore : undefined,
        limit: typeof args.limit === "number" ? args.limit : undefined,
      });

      const payload = {
        mode: "authenticated" as const,
        academyId: tenantKey,
        count: items.length,
        poolRevenueSharePct: 15,
        gaps: items.map((gap) => ({
          id: gap.id,
          slug: gap.slug,
          title: gap.title,
          tcoleSubjectArea: gap.tcoleSubjectArea,
          tcoleCourseCodeHint: gap.tcoleCourseCodeHint,
          demandScore: gap.demandScore,
          learnerRequests: gap.learnerRequests,
          agencyRequests: gap.agencyRequests,
          targetCeHours: gap.targetCeHours,
          estimatedMonthlyPoolUsd: gap.estimatedMonthlyPoolUsd,
          reviewBountyUsd: gap.reviewBountyUsd,
          urgency: gap.urgency,
          statutoryHooks: gap.statutoryHooks,
        })),
      };

      return jsonRpcSuccess(rpcId, {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        structuredContent: payload,
      });
    }

    if (tool.name === "scaffold_tcole_syllabus") {
      const demandId = typeof args.demandId === "string" ? args.demandId.trim() : undefined;
      const title = typeof args.title === "string" ? args.title.trim() : undefined;

      if (!demandId && !title) {
        return jsonRpcError(
          rpcId,
          -32602,
          "Invalid params: provide either 'title' or 'demandId' to scaffold a TCOLE syllabus.",
          400
        );
      }

      const draft = await createDraftFromInput(partitionKey, {
        demandId,
        title,
        tcoleSubjectArea:
          typeof args.tcoleSubjectArea === "string" ? args.tcoleSubjectArea : undefined,
        targetCeHours: typeof args.targetCeHours === "number" ? args.targetCeHours : undefined,
        outlineNotes: typeof args.outlineNotes === "string" ? args.outlineNotes : undefined,
        targetAudience:
          typeof args.targetAudience === "string" ? args.targetAudience : undefined,
        academyId: tenantKey,
        instructorName: runtimeCtx.instructorName,
        instructorEmail: runtimeCtx.instructorEmail,
        runtime: runtimeCtx,
      });

      const payload = {
        mode: "authenticated" as const,
        academyId: tenantKey,
        draftId: draft.id,
        title: draft.title,
        tcoleSubjectArea: draft.tcoleSubjectArea,
        targetCeHours: draft.targetCeHours,
        status: draft.status,
        estimatedMonthlyPoolUsd: draft.estimatedMonthlyPoolUsd,
        compliance: draft.compliance,
        learningObjectives: draft.learningObjectives,
        statutoryReferences: draft.statutoryReferences,
        modules: draft.modules,
        examBankCount: draft.examBank.length,
        examBank: draft.examBank,
        initialDraftDigest: draft.initialDraftDigest,
        governanceNotice:
          "Draft created in 'draft' status. Call queue_course_submission to park it for explicit instructor approval before Nuvola Academy review.",
      };

      return jsonRpcSuccess(rpcId, {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        structuredContent: payload,
      });
    }

    if (tool.name === "queue_course_submission") {
      const draftId = typeof args.draftId === "string" ? args.draftId.trim() : "";
      if (!draftId) {
        return jsonRpcError(rpcId, -32602, "Invalid params: 'draftId' is required.", 400);
      }

      const existing = getDraftById(partitionKey, draftId);
      if (!existing) {
        return jsonRpcError(rpcId, -32004, `Course draft '${draftId}' not found.`, 404);
      }

      const parked = parkDraftInApprovalQueue(partitionKey, draftId, {
        requestedBy:
          typeof claims.user_name === "string" && claims.user_name.trim()
            ? `${claims.user_name} (via Nuvola MCP)`
            : "Nuvola MCP Agent",
        notes: typeof args.notes === "string" ? args.notes : undefined,
      });

      if (!parked.ok) {
        return jsonRpcError(rpcId, -32002, parked.error, parked.status, {
          compliance: parked.draft?.compliance,
        });
      }

      const payload = {
        ok: true,
        mode: "authenticated" as const,
        academyId: tenantKey,
        draftId: parked.draft.id,
        title: parked.draft.title,
        status: parked.draft.status,
        autoPublished: false,
        requiresHumanApproval: true,
        complianceScore: parked.draft.compliance.overallScore,
        parkedAt: parked.draft.parkedAt,
        nextStep:
          "Explicit instructor or academy admin sign-off is required in the Approval Queue UI (PATCH /api/drafts with action='approve_and_queue') to emit a receipt and forward to Nuvola Academy's review queue.",
      };

      return jsonRpcSuccess(rpcId, {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        structuredContent: payload,
      });
    }
  }

  return jsonRpcError(rpcId, -32601, `Method '${body.method}' not found.`, 404);
}
