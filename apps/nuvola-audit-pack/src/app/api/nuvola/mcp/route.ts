import { hasScopes } from "../../../../lib/nuvola/token.ts";
import {
  NuvolaRuntimeAuthError,
  resolveNuvolaMcpContext,
} from "../../../../lib/nuvola/runtime.ts";
import {
  draftOfficerNudgeWithQwen,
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
            "Informational agency label; tenant routing is strictly pinned to the verified Nuvola call token.",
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
            "Informational agency label; tenant routing is strictly pinned to the verified Nuvola call token.",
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
          description:
            "Informational agency label; tenant routing is strictly pinned to the verified Nuvola call token.",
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
  let mcpCtx;
  try {
    mcpCtx = resolveNuvolaMcpContext(request);
  } catch (err) {
    if (err instanceof NuvolaRuntimeAuthError) {
      return jsonRpcError(null, -32001, err.message, err.status, {
        code: err.code,
      });
    }
    return jsonRpcError(null, -32001, "Invalid Nuvola call token.", 401);
  }

  let body: JsonRpcRequest;
  try {
    body = (await request.json()) as JsonRpcRequest;
  } catch {
    return jsonRpcError(null, -32700, "Parse error: invalid JSON body.", 400);
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return jsonRpcError(null, -32600, "Invalid Request: JSON body must be a JSON object.", 400);
  }

  const id = body.id !== undefined ? body.id : null;
  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return jsonRpcError(
      id,
      -32600,
      "Invalid Request: expected jsonrpc='2.0' and string method.",
      400
    );
  }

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
        mode: mcpCtx.mode,
        tenant_key: mcpCtx.tenantKey,
        agency_id: mcpCtx.agencyId,
        granted_scopes: mcpCtx.scopes,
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
    if (params.arguments !== undefined &&
        (typeof params.arguments !== "object" || params.arguments === null || Array.isArray(params.arguments))) {
      return jsonRpcError(id, -32602, "Invalid params: 'arguments' must be a JSON object.", 400);
    }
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

    if (!hasScopes(mcpCtx.scopes, tool.requiredScopes)) {
      return jsonRpcError(
        id,
        -32003,
        `Insufficient scopes for tool '${tool.name}'. Required: ${tool.requiredScopes.join(", ")}.`,
        403,
        {
          code: "insufficient_scopes",
          tool: tool.name,
          required_scopes: tool.requiredScopes,
          granted_scopes: mcpCtx.scopes,
        }
      );
    }

    // Strict tenant isolation: ALWAYS route to mcpCtx.partitionKey, NEVER let args.agency_id override!
    if (tool.name === "get_agency_compliance_summary") {
      const summary = getAgencyComplianceSummary(
        mcpCtx.partitionKey,
        mcpCtx.agencyId,
        mcpCtx.agencyName
      );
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
                missingMandatedCourses: o.missingMandatedCourses.map(
                  (c) => `${c.code} ${c.title}`
                ),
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
          : mcpCtx.userName ?? "Nuvola MCP Operator";

      const { binder, receipt } = generateInspectionBinder({
        partitionKey: mcpCtx.partitionKey,
        agencyId: mcpCtx.agencyId,
        agencyName: mcpCtx.agencyName,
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
      const result = await draftOfficerNudgeWithQwen({
        partitionKey: mcpCtx.partitionKey,
        mode: mcpCtx.mode,
        requestHeaders: new Headers(request.headers),
        officerId,
        agencyId: mcpCtx.agencyId,
        agencyName: mcpCtx.agencyName,
        customNote,
        draftedBy: mcpCtx.userName
          ? `${mcpCtx.userName} (via MCP)`
          : "AMOS Audit Assistant (MCP)",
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
