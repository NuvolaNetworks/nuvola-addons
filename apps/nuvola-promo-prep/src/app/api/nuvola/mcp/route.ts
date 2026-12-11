import { NuvolaAuthError, hasScopes } from "../../../../lib/nuvola/token.ts";
import { resolveNuvolaMcpContext } from "../../../../lib/nuvola/runtime.ts";
import {
  generateMockQuiz,
  getOfficerReadiness,
  recordExamAttempt,
} from "../../../../lib/promo/store.ts";
import type { PromoDomain } from "../../../../lib/promo/catalog.ts";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface McpToolDefinition {
  name: "get_promo_readiness" | "generate_mock_quiz" | "record_exam_attempt";
  description: string;
  requiredScopes: string[];
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "get_promo_readiness",
    description:
      "Returns an officer's promotional exam readiness score across all 5 core Texas law enforcement domains (Texas Penal Code, Code of Criminal Procedure, Constitutional Search & Seizure, Supervision & Leadership, Use of Force) plus weakest statute callout and next study focus.",
    requiredScopes: ["members.read", "courses.read"],
    inputSchema: {
      type: "object",
      properties: {
        rank_track: {
          type: "string",
          enum: ["sergeant", "lieutenant", "detective", "tcole_proficiency"],
          description: "Target promotional rank track.",
        },
        officer_name: {
          type: "string",
          description: "Optional display name for initializing officer profile.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "generate_mock_quiz",
    description:
      "Generates a timed Texas statutory & supervisory multiple-choice practice drill for Sergeant, Lieutenant, Detective, or TCOLE Proficiency exams.",
    requiredScopes: ["courses.read"],
    inputSchema: {
      type: "object",
      properties: {
        rank_track: {
          type: "string",
          enum: ["sergeant", "lieutenant", "detective", "tcole_proficiency"],
          description: "Target promotional rank track.",
        },
        domain: {
          type: "string",
          enum: [
            "all",
            "texas_penal_code",
            "code_of_criminal_procedure",
            "constitutional_law",
            "supervision_leadership",
            "use_of_force",
          ],
          description: "Optional single domain focus or 'all'.",
        },
        count: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          description: "Number of timed questions to generate (default 5).",
        },
      },
      required: ["rank_track"],
      additionalProperties: false,
    },
  },
  {
    name: "record_exam_attempt",
    description:
      "Records a completed promotional quiz/exam attempt for the officer, updates 5-domain mastery and weak-topic tracking, appends an audit receipt, and returns the updated readiness report and next study focus.",
    requiredScopes: ["courses.read", "member_data.write"],
    inputSchema: {
      type: "object",
      properties: {
        rank_track: {
          type: "string",
          enum: ["sergeant", "lieutenant", "detective", "tcole_proficiency"],
        },
        score_percent: {
          type: "number",
          minimum: 0,
          maximum: 100,
        },
        correct_count: {
          type: "integer",
          minimum: 0,
        },
        total_count: {
          type: "integer",
          minimum: 1,
        },
        elapsed_seconds: {
          type: "integer",
          minimum: 1,
        },
        domain_scores: {
          type: "object",
          description: "Optional per-domain score map (0-100).",
        },
        weak_topic_domain: {
          type: "string",
          enum: [
            "texas_penal_code",
            "code_of_criminal_procedure",
            "constitutional_law",
            "supervision_leadership",
            "use_of_force",
          ],
        },
        weak_topic_citation: {
          type: "string",
        },
      },
      required: ["rank_track", "score_percent"],
      additionalProperties: false,
    },
  },
];

function rpcResult(id: string | number | null, result: unknown, status = 200): Response {
  return Response.json({ jsonrpc: "2.0", id, result }, { status });
}

function rpcError(
  id: string | number | null,
  code: number,
  message: string,
  status: number,
  data?: unknown
): Response {
  return Response.json(
    {
      jsonrpc: "2.0",
      id,
      error: data !== undefined ? { code, message, data } : { code, message },
    },
    { status }
  );
}

export async function POST(request: Request): Promise<Response> {
  let body: JsonRpcRequest;
  try {
    body = (await request.json()) as JsonRpcRequest;
  } catch {
    return rpcError(null, -32700, "Parse error: invalid JSON body", 400);
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return rpcError(null, -32600, "Invalid Request: JSON body must be a JSON object", 400);
  }

  const reqId = body.id ?? null;

  let mcpCtx;
  try {
    mcpCtx = resolveNuvolaMcpContext(request);
  } catch (err) {
    if (err instanceof NuvolaAuthError) {
      return rpcError(reqId, -32001, err.message, err.status, {
        code: err.code,
        required_purpose: "nuvola:plugin:call",
      });
    }
    return rpcError(reqId, -32001, "Invalid Nuvola call token", 401);
  }

  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return rpcError(reqId, -32600, "Invalid JSON-RPC 2.0 Request", 400);
  }

  switch (body.method) {
    case "initialize": {
      return rpcResult(reqId, {
        protocolVersion: "2024-11-05",
        serverInfo: {
          name: "nuvola-promo-prep",
          version: "1.0.0",
        },
        capabilities: {
          tools: {},
        },
        nuvolaContext: {
          mode: mcpCtx.mode,
          plugin_call_id: mcpCtx.pluginCallId,
          tenant_key: mcpCtx.tenantKey,
          user_id: mcpCtx.userId,
          membership: mcpCtx.membership,
          granted_scopes: mcpCtx.grantedScopes,
        },
      });
    }

    case "notifications/initialized": {
      return rpcResult(reqId, { ok: true });
    }

    case "tools/list": {
      return rpcResult(reqId, {
        tools: MCP_TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: {
            required_scopes: tool.requiredScopes,
          },
        })),
      });
    }

    case "tools/call": {
      const params = body.params ?? {};
      if (params.arguments !== undefined &&
          (typeof params.arguments !== "object" || params.arguments === null || Array.isArray(params.arguments))) {
        return rpcError(reqId, -32602, "Invalid params: 'arguments' must be a JSON object", 400);
      }
      const toolName = typeof params.name === "string" ? params.name : "";
      const args =
        params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};

      const tool = MCP_TOOLS.find((t) => t.name === toolName);
      if (!tool) {
        return rpcError(reqId, -32601, `Unknown MCP tool: ${toolName}`, 404);
      }

      if (!hasScopes(mcpCtx.grantedScopes, tool.requiredScopes)) {
        return rpcError(
          reqId,
          -32003,
          `Forbidden: missing required Nuvola scopes for ${tool.name}`,
          403,
          {
            required_scopes: tool.requiredScopes,
            granted_scopes: mcpCtx.grantedScopes,
          }
        );
      }

      try {
        if (tool.name === "get_promo_readiness") {
          const readiness = getOfficerReadiness(
            mcpCtx.partitionKey,
            mcpCtx.officerKey,
            typeof args.rank_track === "string" ? args.rank_track : undefined,
            {
              officerName:
                typeof args.officer_name === "string" ? args.officer_name : mcpCtx.userName,
              academyName: mcpCtx.corporationName,
            }
          );
          return rpcResult(reqId, {
            content: [{ type: "text", text: JSON.stringify(readiness, null, 2) }],
            structuredContent: readiness,
          });
        }

        if (tool.name === "generate_mock_quiz") {
          const rankTrack = typeof args.rank_track === "string" ? args.rank_track : "sergeant";
          const domain = typeof args.domain === "string" ? args.domain : "all";
          const count = typeof args.count === "number" ? args.count : 5;
          const quiz = generateMockQuiz({
            partitionKey: mcpCtx.partitionKey,
            rankTrack,
            domain,
            count,
            officerKey: mcpCtx.officerKey,
          });
          return rpcResult(reqId, {
            content: [{ type: "text", text: JSON.stringify(quiz, null, 2) }],
            structuredContent: quiz,
          });
        }

        if (tool.name === "record_exam_attempt") {
          const scorePercent = Number(args.score_percent);
          if (!Number.isFinite(scorePercent) || scorePercent < 0 || scorePercent > 100) {
            return rpcError(
              reqId,
              -32602,
              "Invalid params: score_percent must be a number between 0 and 100",
              400
            );
          }

          const rankTrack = typeof args.rank_track === "string" ? args.rank_track : "sergeant";
          const domainScores =
            args.domain_scores &&
            typeof args.domain_scores === "object" &&
            !Array.isArray(args.domain_scores)
              ? (args.domain_scores as Partial<Record<PromoDomain, number>>)
              : undefined;

          const recorded = recordExamAttempt({
            partitionKey: mcpCtx.partitionKey,
            officerKey: mcpCtx.officerKey,
            officerName: mcpCtx.userName,
            academyName: mcpCtx.corporationName,
            rankTrack,
            scorePercent,
            correctCount: typeof args.correct_count === "number" ? args.correct_count : undefined,
            totalCount: typeof args.total_count === "number" ? args.total_count : undefined,
            elapsedSeconds:
              typeof args.elapsed_seconds === "number" ? args.elapsed_seconds : undefined,
            domainScores,
            weakTopicDomain:
              typeof args.weak_topic_domain === "string" ? args.weak_topic_domain : undefined,
            weakTopicCitation:
              typeof args.weak_topic_citation === "string" ? args.weak_topic_citation : undefined,
            source: "mcp_agent",
          });

          const payload = {
            attempt: recorded.attempt,
            receipt: recorded.receipt,
            overall_readiness: recorded.updatedReadiness.overallReadiness,
            weakest_domain: recorded.updatedReadiness.weakestDomain,
            next_study_focus: recorded.updatedReadiness.nextStudyFocus,
            updated_readiness: recorded.updatedReadiness,
          };

          return rpcResult(reqId, {
            content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
            structuredContent: payload,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Tool execution failed";
        return rpcError(reqId, -32603, message, 500);
      }

      return rpcError(reqId, -32601, `Unhandled tool: ${toolName}`, 404);
    }

    default:
      return rpcError(reqId, -32601, `Method not found: ${body.method}`, 404);
  }
}
