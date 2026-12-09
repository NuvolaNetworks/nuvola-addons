import {
  extractBearerToken,
  hasScopes,
  verifyNuvolaCallToken,
  type NuvolaCallClaims,
} from "../../../../lib/nuvola/token.ts";
import {
  draftOfficerNudge,
  generateInspectionBinder,
  getAgencyComplianceSummary,
} from "../../../../lib/audit/store.ts";

interface JsonRpcRequest {
  jsonrpc?: unknown;
  id?: string | number | null;
  method?: unknown;
  params?: Record<string, unknown>;
}

interface McpToolDefinition {
  name: string;
  description: string;
  requiredScopes: readonly string[];
  inputSchema: Record<string, unknown>;
}

export const NUVOLA_AUDIT_MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "get_agency_compliance_summary",
    description:
      "Returns the agency's TCOLE/State POST training cycle readiness percentage, officer breakdown (compliant, at_risk, non_compliant), total missing hours, and missing mandated courses breakdown.",
    requiredScopes: ["members.read", "compliance.read"],
    inputSchema: {
      type: "object",
      properties: {
        agency_id: {
          type: "string",
          description:
            "Optional agency identifier override. Defaults to the agency/academy from the verified Nuvola call token.",
        },
        include_roster: {
          type: "boolean",
          description: "If true, includes the per-officer compliance summary array (default: true).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "generate_inspection_binder",
    description:
      "Compiles a structured TCOLE/State POST Inspection Readiness Binder (JSON + print-ready Markdown summary) with officer PID/roster verification checklist, course completion receipts, open remediation plan, and SHA-256 integrity hash.",
    requiredScopes: ["members.read", "compliance.read", "courses.read"],
    inputSchema: {
      type: "object",
      properties: {
        agency_id: {
          type: "string",
          description:
            "Optional agency identifier override. Defaults to the agency/academy from the verified Nuvola call token.",
        },
        requested_by: {
          type: "string",
          description: "Name of the Chief, Sheriff, or Training Coordinator requesting the binder.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "draft_officer_nudge",
    description:
      "Drafts a TCOLE compliance reminder email for an officer behind on cycle hours or mandated courses and parks it in the Training Coordinator Approval Queue (status: pending_approval). Never auto-sends emails.",
    requiredScopes: ["members.read", "compliance.read"],
    inputSchema: {
      type: "object",
      required: ["officer_id"],
      properties: {
        officer_id: {
          type: "string",
          description: "Officer record ID (e.g. 'off-parmer-05') or 6-digit TCOLE PID (e.g. '789412').",
        },
        agency_id: {
          type: "string",
          description: "Optional agency identifier override.",
        },
        custom_note: {
          type: "string",
          description: "Optional coordinator instructions to include in the drafted reminder email.",
        },
      },
      additionalProperties: false,
    },
  },
] as const;

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  status: number,
  data?: Record<string, unknown>
): Response {
  return Response.json(
    {
      jsonrpc: "2.0",
      id,
      error: {
        code,
        message,
        ...(data ? { data } : {}),
      },
    },
    { status }
  );
}

function jsonRpcResult(id: string | number | null, result: unknown): Response {
  return Response.json({
    jsonrpc: "2.0",
    id,
    result,
  });
}

function resolveAgencyContext(
  claims: NuvolaCallClaims,
  argAgencyId: unknown
): { agencyId: string; agencyName?: string } {
  const explicit = typeof argAgencyId === "string" && argAgencyId.trim() ? argAgencyId.trim() : "";
  if (explicit) {
    return { agencyId: explicit, agencyName: claims.agency_name };
  }
  const fromClaims =
    (typeof claims.agency_id === "string" && claims.agency_id.trim()) ||
    (typeof claims.academy_slug === "string" && claims.academy_slug.trim()) ||
    claims.academy_id;
  return {
    agencyId: fromClaims || "parmer-county-so",
    agencyName: claims.agency_name ?? claims.academy_name,
  };
}

export async function GET(): Promise<Response> {
  return Response.json({
    ok: true,
    service: "nuvola-audit-pack",
    protocol: "MCP JSON-RPC 2.0",
    auth: "Authorization: Bearer <HS256 nuvola:plugin:call JWT>",
    tools: NUVOLA_AUDIT_MCP_TOOLS.map((t) => ({
      name: t.name,
      required_scopes: t.requiredScopes,
      description: t.description,
    })),
  });
}

export async function POST(request: Request): Promise<Response> {
  const bearer = extractBearerToken(request.headers.get("authorization"));
  if (!bearer) {
    return jsonRpcError(
      null,
      -32001,
      "Missing Authorization: Bearer <nuvola:plugin:call> token.",
      401,
      { code: "bearer_missing" }
    );
  }

  const verified = verifyNuvolaCallToken(bearer);
  if (!verified.ok) {
    return jsonRpcError(null, -32001, verified.error, verified.status, {
      code: verified.code,
    });
  }

  let body: JsonRpcRequest;
  try {
    body = (await request.json()) as JsonRpcRequest;
  } catch {
    return jsonRpcError(null, -32700, "Parse error: invalid JSON body.", 400);
  }

  const id = body.id !== undefined ? body.id : null;
  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return jsonRpcError(id, -32600, "Invalid Request: expected jsonrpc='2.0' and string method.", 400);
  }

  const claims = verified.claims;

  if (body.method === "initialize") {
    return jsonRpcResult(id, {
      protocolVersion: "2024-11-05",
      capabilities: {
        tools: { listChanged: false },
      },
      serverInfo: {
        name: "nuvola-audit-pack",
        version: "1.0.0",
      },
      nuvola: {
        academy_id: claims.academy_id,
        agency_id: claims.agency_id ?? claims.academy_slug ?? claims.academy_id,
        granted_scopes: claims.scopes,
      },
    });
  }

  if (body.method === "notifications/initialized" || body.method === "ping") {
    return jsonRpcResult(id, { ok: true });
  }

  if (body.method === "tools/list") {
    return jsonRpcResult(id, {
      tools: NUVOLA_AUDIT_MCP_TOOLS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: {
          readOnlyHint: tool.name !== "draft_officer_nudge",
          destructiveHint: false,
          openWorldHint: false,
          requiredScopes: tool.requiredScopes,
        },
      })),
    });
  }

  if (body.method === "tools/call") {
    const params = body.params ?? {};
    const toolName = typeof params.name === "string" ? params.name : "";
    const args =
      params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
        ? (params.arguments as Record<string, unknown>)
        : {};

    const tool = NUVOLA_AUDIT_MCP_TOOLS.find((t) => t.name === toolName);
    if (!tool) {
      return jsonRpcError(id, -32602, `Unknown MCP tool '${toolName}'.`, 404, {
        available_tools: NUVOLA_AUDIT_MCP_TOOLS.map((t) => t.name),
      });
    }

    if (!hasScopes(claims.scopes, tool.requiredScopes)) {
      return jsonRpcError(
        id,
        -32003,
        `Insufficient scopes for tool '${tool.name}'. Required: ${tool.requiredScopes.join(", ")}.`,
        403,
        {
          code: "insufficient_scopes",
          tool: tool.name,
          required_scopes: tool.requiredScopes,
          granted_scopes: claims.scopes,
        }
      );
    }

    const { agencyId, agencyName } = resolveAgencyContext(claims, args.agency_id);

    if (tool.name === "get_agency_compliance_summary") {
      const summary = getAgencyComplianceSummary(agencyId, agencyName);
      const includeRoster = args.include_roster !== false;
      const payload = {
        agency: summary.agency,
        readiness_pct: summary.metrics.compliancePct,
        metrics: summary.metrics,
        breakdown: {
          compliant: summary.metrics.compliantCount,
          at_risk: summary.metrics.atRiskCount,
          non_compliant: summary.metrics.nonCompliantCount,
        },
        missing_mandated_courses: summary.missingMandatedCourseBreakdown,
        ...(includeRoster
          ? {
              officers: summary.officers.map((o) => ({
                id: o.id,
                pid: o.pid,
                badgeNumber: o.badgeNumber,
                name: o.name,
                rank: o.rank,
                division: o.division,
                cycleHoursCompleted: o.cycleHoursCompleted,
                cycleHoursRequired: o.cycleHoursRequired,
                missingHours: o.missingHours,
                status: o.status,
                missingMandatedCourses: o.missingMandatedCourses.map((c) => `${c.code} ${c.title}`),
              })),
            }
          : {}),
      };

      return jsonRpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        structuredContent: payload,
        isError: false,
      });
    }

    if (tool.name === "generate_inspection_binder") {
      const requestedBy =
        typeof args.requested_by === "string" && args.requested_by.trim()
          ? args.requested_by.trim()
          : claims.user_name ?? "Nuvola MCP Operator";

      const { binder, receipt } = generateInspectionBinder({
        agencyId,
        agencyName,
        requestedBy,
        source: "mcp",
      });

      const payload = {
        binder,
        receipt,
      };

      return jsonRpcResult(id, {
        content: [{ type: "text", text: binder.markdown }],
        structuredContent: payload,
        isError: false,
      });
    }

    if (tool.name === "draft_officer_nudge") {
      const officerId = typeof args.officer_id === "string" ? args.officer_id.trim() : "";
      if (!officerId) {
        return jsonRpcError(
          id,
          -32602,
          "Missing required argument 'officer_id' (officer ID or TCOLE PID).",
          400
        );
      }

      const customNote = typeof args.custom_note === "string" ? args.custom_note : undefined;
      const result = draftOfficerNudge({
        officerId,
        agencyId,
        agencyName,
        customNote,
        draftedBy: claims.user_name ? `${claims.user_name} (via MCP)` : "AMOS Audit Assistant (MCP)",
        source: "mcp",
      });

      if (!result.ok) {
        return jsonRpcError(id, -32004, result.error, result.status);
      }

      const payload = {
        queued: true,
        auto_sent: false,
        governance_note:
          "Nudge drafted and parked in the Training Coordinator Approval Queue. Human coordinator approval is required before any email is dispatched.",
        nudge: result.nudge,
        receipt: result.receipt,
      };

      return jsonRpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        structuredContent: payload,
        isError: false,
      });
    }
  }

  return jsonRpcError(id, -32601, `Method '${body.method}' not found.`, 404);
}
