import {
  NuvolaAuthError,
  extractBearerToken,
  hasScopes,
  verifyNuvolaCallToken,
} from "../../../../lib/nuvola/token.ts";
import {
  extractCanonicalTenantKey,
  type RuntimeContext,
} from "../../../../lib/nuvola/runtime.ts";
import {
  VALID_TOPICS,
  generateRollCallBriefing,
  listBriefings,
  logMcpToolAudit,
  recordShiftAttendance,
  type BriefingTopic,
} from "../../../../lib/briefings/store.ts";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface McpToolDefinition {
  name: string;
  description: string;
  requiredScopes: string[];
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "list_roll_call_briefings",
    description:
      "Lists active 5-minute law enforcement shift roll-call briefings filtered by topic (legislative_update, use_of_force, search_seizure, crisis_intervention, de_escalation, officer_wellness) and optional approval status.",
    requiredScopes: ["courses.read"],
    inputSchema: {
      type: "object",
      properties: {
        topic: {
          type: "string",
          enum: [
            "all",
            "legislative_update",
            "use_of_force",
            "search_seizure",
            "crisis_intervention",
            "de_escalation",
            "officer_wellness",
          ],
          description: "Topic filter for 5-minute roll-call briefings.",
        },
        status: {
          type: "string",
          enum: ["all", "approved", "pending_approval", "archived"],
          description: "Optional approval workflow status filter.",
        },
        search: {
          type: "string",
          description: "Optional keyword search across title, citations, and talking points.",
        },
      },
    },
  },
  {
    name: "generate_shift_briefing",
    description:
      "Generates a structured 5-minute roll-call briefing card (talking points, statutory citations, 60-second supervisor discussion prompt, 3-question sign-off quiz) and parks it in pending_approval in the Supervisor Approval Queue.",
    requiredScopes: ["courses.read", "member_data.write"],
    inputSchema: {
      type: "object",
      required: ["topic", "focus_area"],
      properties: {
        topic: {
          type: "string",
          enum: [
            "legislative_update",
            "use_of_force",
            "search_seizure",
            "crisis_intervention",
            "de_escalation",
            "officer_wellness",
          ],
          description: "Roll-call briefing topic category.",
        },
        focus_area: {
          type: "string",
          description: "Specific operational or statutory focus (e.g., 'Traffic Stops & Pretextual Detention').",
        },
        title: {
          type: "string",
          description: "Optional custom title for the 5-minute briefing card.",
        },
        jurisdiction: {
          type: "string",
          description: "Jurisdiction or state POST standard (defaults to 'Texas / TCOLE').",
        },
        statutory_focus: {
          type: "string",
          description: "Optional primary statutory citation or agency general order reference.",
        },
        target_shifts: {
          type: "array",
          items: { type: "string" },
          description: "Optional shift names targeted for roll call.",
        },
      },
    },
  },
  {
    name: "record_shift_attendance",
    description:
      "Records an officer's badge/name roll-call sign-off and 3-question shift quiz answers for a briefing and returns the graded attendance receipt and updated shift attendance summary.",
    requiredScopes: ["members.read", "member_data.write"],
    inputSchema: {
      type: "object",
      required: ["briefing_id", "badge_number", "officer_name", "answers"],
      properties: {
        briefing_id: {
          type: "string",
          description: "ID of the roll-call briefing being signed off.",
        },
        badge_number: {
          type: "string",
          description: "Officer badge or TCOLE PID number.",
        },
        officer_name: {
          type: "string",
          description: "Officer rank and full name.",
        },
        shift_name: {
          type: "string",
          description: "Shift identifier (e.g., 'Alpha Shift (0600-1400)').",
        },
        squad: {
          type: "string",
          description: "Squad or patrol sector name.",
        },
        answers: {
          type: "array",
          items: { type: "integer", minimum: 0, maximum: 3 },
          minItems: 3,
          maxItems: 3,
          description: "Three zero-indexed answer selections corresponding to the 3-question sign-off check.",
        },
      },
    },
  },
];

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
      id: id ?? null,
      error: data ? { code, message, data } : { code, message },
    },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

function jsonRpcSuccess(id: string | number | null, result: unknown): Response {
  return Response.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      result,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function GET() {
  return Response.json({
    protocol: "mcp-jsonrpc-2.0",
    service: "nuvola-roll-call",
    auth: "Authorization: Bearer <nuvola:plugin:call HS256 JWT>",
    tools: MCP_TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      required_scopes: t.requiredScopes,
    })),
  });
}

export async function POST(request: Request) {
  let body: JsonRpcRequest;
  try {
    const parsed: unknown = await request.json();
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonRpcError(null, -32600, "Invalid Request: expected a JSON object payload", 400);
    }
    body = parsed as JsonRpcRequest;
  } catch {
    return jsonRpcError(null, -32700, "Parse error: invalid JSON payload", 400);
  }

  const id = body.id ?? null;

  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return jsonRpcError(id, -32600, "Invalid Request: expected JSON-RPC 2.0 envelope with method", 400);
  }

  const rawAuthHeader = request.headers.get("authorization");
  const bearerToken = extractBearerToken(rawAuthHeader);
  if (!bearerToken) {
    return jsonRpcError(id, -32001, "Missing Authorization: Bearer <nuvola:plugin:call> token", 401);
  }

  let claims;
  let tenantKey: string;
  try {
    claims = verifyNuvolaCallToken(bearerToken);
    tenantKey = extractCanonicalTenantKey(claims as unknown as Record<string, unknown>);
  } catch (err) {
    if (err instanceof NuvolaAuthError) {
      return jsonRpcError(id, -32001, err.message, err.status, { code: err.code });
    }
    return jsonRpcError(id, -32001, "Unauthorized Nuvola call token", 401);
  }

  const partitionKey = `tenant:${tenantKey}`;
  const runtimeCtx: RuntimeContext = {
    mode: "authenticated",
    authenticated: true,
    partitionKey,
    tenantKey,
    userId: String(claims.user_id),
    userName: `Nuvola User #${claims.user_id}`,
    userEmail: `user-${claims.user_id}@nuvolaacademy.com`,
    corporationId: tenantKey,
    corporationName: `Nuvola Agency #${tenantKey}`,
    membership: claims.membership || "supervisor",
    accessSource: "nuvola_mcp",
    grantedScopes: [...claims.granted_scopes],
    forwardAuthHeader: rawAuthHeader ?? undefined,
    forwardAmosIdentity: request.headers.get("x-amos-identity") ?? undefined,
  };

  const method = body.method;

  if (method === "initialize") {
    return jsonRpcSuccess(id, {
      protocolVersion: "2024-11-05",
      capabilities: {
        tools: { listChanged: false },
      },
      serverInfo: {
        name: "nuvola-roll-call",
        version: "1.0.0",
      },
      nuvolaContext: {
        tenantKey,
        mode: "authenticated",
      },
    });
  }

  if (method === "notifications/initialized" || method === "ping") {
    return jsonRpcSuccess(id, { ok: true, mode: "authenticated" });
  }

  if (method === "tools/list") {
    return jsonRpcSuccess(id, {
      tools: MCP_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: {
          requiredScopes: t.requiredScopes,
          humanApprovalRequired: t.name === "generate_shift_briefing",
        },
      })),
    });
  }

  if (method === "tools/call") {
    const params = body.params ?? {};
    const toolName = typeof params.name === "string" ? params.name : "";
    const args =
      params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
        ? (params.arguments as Record<string, unknown>)
        : {};

    const tool = MCP_TOOLS.find((t) => t.name === toolName);
    if (!tool) {
      return jsonRpcError(id, -32602, `Unknown MCP tool: ${toolName}`, 404);
    }

    if (!hasScopes(claims.granted_scopes, tool.requiredScopes)) {
      return jsonRpcError(id, -32003, `Insufficient Nuvola scopes for tool ${tool.name}`, 403, {
        tool: tool.name,
        required_scopes: tool.requiredScopes,
        granted_scopes: claims.granted_scopes,
      });
    }

    const actorLabel = `Nuvola User #${claims.user_id} (Corp #${tenantKey})`;

    try {
      if (tool.name === "list_roll_call_briefings") {
        const topic = typeof args.topic === "string" ? args.topic : "all";
        const status = typeof args.status === "string" ? args.status : "all";
        const search = typeof args.search === "string" ? args.search : "";

        const briefings = listBriefings(partitionKey, { topic, status, search });
        const audit = logMcpToolAudit(partitionKey, {
          toolName: tool.name,
          actor: actorLabel,
          pluginCallId: claims.plugin_call_id,
          summary: `Listed ${briefings.length} roll-call briefing(s) for tenant ${tenantKey} (topic=${topic}, status=${status}).`,
        });

        const payload = {
          mode: "authenticated" as const,
          corporation_id: tenantKey,
          count: briefings.length,
          topic_filter: topic,
          status_filter: status,
          audit_receipt_id: audit.id,
          briefings: briefings.map((b) => ({
            id: b.id,
            code: b.code,
            title: b.title,
            topic: b.topic,
            tcole_course_code: b.tcoleCourseCode,
            duration_minutes: b.durationMinutes,
            status: b.status,
            effective_date: b.effectiveDate,
            summary: b.summary,
            statutory_citations: b.statutoryCitations,
            approval_receipt_id: b.approvalReceiptId ?? null,
            agency_id: b.agencyId,
          })),
        };

        return jsonRpcSuccess(id, {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
          structuredContent: payload,
        });
      }

      if (tool.name === "generate_shift_briefing") {
        const rawTopic = typeof args.topic === "string" ? args.topic : "";
        const focusArea = typeof args.focus_area === "string" ? args.focus_area.trim() : "";
        if (!VALID_TOPICS.includes(rawTopic as BriefingTopic)) {
          return jsonRpcError(
            id,
            -32602,
            `Invalid topic '${rawTopic}'. Must be one of: ${VALID_TOPICS.join(", ")}`,
            400
          );
        }
        if (!focusArea) {
          return jsonRpcError(id, -32602, "focus_area is required", 400);
        }

        const { briefing, receipt } = await generateRollCallBriefing(partitionKey, {
          topic: rawTopic as BriefingTopic,
          focusArea,
          title: typeof args.title === "string" ? args.title : undefined,
          jurisdiction: typeof args.jurisdiction === "string" ? args.jurisdiction : undefined,
          statutoryFocus: typeof args.statutory_focus === "string" ? args.statutory_focus : undefined,
          targetShifts: Array.isArray(args.target_shifts)
            ? args.target_shifts.filter((s): s is string => typeof s === "string")
            : undefined,
          createdBy: actorLabel,
          source: "mcp_generated",
          agencyId: tenantKey,
          runtime: runtimeCtx,
        });

        const payload = {
          mode: "authenticated" as const,
          corporation_id: tenantKey,
          status: "pending_approval",
          governance_notice:
            "Briefing generated and parked in Supervisor Approval Queue. A Sergeant or Training Coordinator must approve before patrol squad distribution.",
          receipt,
          briefing,
        };

        return jsonRpcSuccess(id, {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
          structuredContent: payload,
        });
      }

      if (tool.name === "record_shift_attendance") {
        const briefingId = typeof args.briefing_id === "string" ? args.briefing_id.trim() : "";
        const badgeNumber = typeof args.badge_number === "string" ? args.badge_number.trim() : "";
        const officerName = typeof args.officer_name === "string" ? args.officer_name.trim() : "";
        const shiftName =
          typeof args.shift_name === "string" && args.shift_name.trim()
            ? args.shift_name.trim()
            : "Alpha Shift (0600-1400)";
        const squad = typeof args.squad === "string" ? args.squad : undefined;
        const answers = Array.isArray(args.answers) ? args.answers.map((v) => Number(v)) : [];

        if (!briefingId || !badgeNumber || !officerName || answers.length !== 3) {
          return jsonRpcError(
            id,
            -32602,
            "briefing_id, badge_number, officer_name, and 3 numeric answers are required",
            400
          );
        }

        const result = recordShiftAttendance(partitionKey, {
          briefingId,
          badgeNumber,
          officerName,
          shiftName,
          squad,
          answers,
          recordedBy: actorLabel,
          agencyId: tenantKey,
        });

        const payload = {
          mode: "authenticated" as const,
          corporation_id: tenantKey,
          attendance_record: result.record,
          receipt: result.receipt,
          shift_summary: result.summary,
          question_results: result.questionResults,
        };

        return jsonRpcSuccess(id, {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
          structuredContent: payload,
        });
      }

      return jsonRpcError(id, -32601, `Unhandled tool: ${tool.name}`, 404);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Tool execution failed";
      const status = message.includes("not found") ? 404 : 400;
      return jsonRpcError(id, -32603, message, status);
    }
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`, 404);
}
