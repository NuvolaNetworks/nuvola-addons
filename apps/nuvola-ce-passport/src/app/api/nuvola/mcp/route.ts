import { hasScopes, missingScopes } from "../../../../lib/nuvola/token.ts";
import {
  NuvolaRuntimeAuthError,
  resolveNuvolaMcpContext,
} from "../../../../lib/nuvola/runtime.ts";
import { evaluateReciprocity } from "../../../../lib/reciprocity/engine.ts";
import {
  APPROVAL_ROUTE_LABELS,
  isValidTargetState,
  SUPPORTED_STATE_CODES,
} from "../../../../lib/reciprocity/states.ts";
import {
  assembleAndQueuePacketWithQwen,
  DEMO_OFFICER_PROFILE,
  listCertificates,
  listPackets,
} from "../../../../lib/reciprocity/store.ts";
import type { ApprovalRouteId, TargetStateCode } from "../../../../lib/reciprocity/types.ts";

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
    name: "check_state_reciprocity",
    description:
      "Maps completed Nuvola Academy / TCOLE courses against target state POST reciprocity rules (MO, OK, AR, LA, NM, CO, FL, GA, TN, AZ), approval routes, transferable hours, and missing mandatory topics.",
    requiredScopes: ["members.read", "courses.read"],
    inputSchema: {
      type: "object",
      properties: {
        targetState: {
          type: "string",
          enum: SUPPORTED_STATE_CODES,
          description:
            "2-letter US state POST target code (MO, OK, AR, LA, NM, CO, FL, GA, TN, AZ).",
        },
        memberId: {
          type: "string",
          description: "Optional Nuvola member ID within the verified tenant.",
        },
      },
      required: ["targetState"],
    },
  },
  {
    name: "assemble_post_packet",
    description:
      "Assembles a structured state POST continuing education reciprocity filing packet (cover sheet, syllabus crosswalk, hour totals, agency signatures, checklist, Markdown + JSON) and parks it in the Officer Approval Queue. Never auto-files without officer sign-off.",
    requiredScopes: ["members.read", "courses.read", "compliance.read"],
    inputSchema: {
      type: "object",
      properties: {
        targetState: {
          type: "string",
          enum: SUPPORTED_STATE_CODES,
          description: "Target state POST code.",
        },
        targetAgency: {
          type: "string",
          description: "Receiving law enforcement agency name in the target state.",
        },
        approvalRoute: {
          type: "string",
          enum: Object.keys(APPROVAL_ROUTE_LABELS),
          description: "Optional preferred approval route if accepted by target state.",
        },
        pricingTier: {
          type: "string",
          enum: ["$9/mo member", "$29 one-time filing packet"],
          description: "Billing tier recorded on packet cover sheet.",
        },
      },
      required: ["targetState"],
    },
  },
  {
    name: "list_filing_packets",
    description:
      "Lists saved, queued, approved, and submitted multi-state POST reciprocity filing packets and statuses.",
    requiredScopes: ["members.read"],
    inputSchema: {
      type: "object",
      properties: {
        targetState: {
          type: "string",
          enum: SUPPORTED_STATE_CODES,
          description: "Optional filter by 2-letter target state code.",
        },
        status: {
          type: "string",
          enum: ["awaiting_officer_approval", "submitted", "revision_requested"],
          description: "Optional packet status filter.",
        },
        memberId: {
          type: "string",
          description: "Optional Nuvola member ID filter within the verified tenant.",
        },
      },
    },
  },
];

function jsonRpcSuccess(id: string | number | null, result: unknown): Response {
  return Response.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      result,
    },
    { status: 200 }
  );
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  httpStatus = 200,
  data?: Record<string, unknown>
): Response {
  return Response.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      error: {
        code,
        message,
        ...(data ? { data } : {}),
      },
    },
    { status: httpStatus }
  );
}

export async function POST(request: Request): Promise<Response> {
  let rpc: JsonRpcRequest;
  try {
    const parsed: unknown = await request.json();
    if (
      parsed === null ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return jsonRpcError(null, -32600, "Invalid Request: JSON-RPC payload must be an object.", 400);
    }
    rpc = parsed as JsonRpcRequest;
  } catch {
    return jsonRpcError(null, -32700, "Parse error: invalid JSON payload.", 400);
  }

  const reqId = rpc.id ?? null;

  let mcpCtx;
  try {
    mcpCtx = resolveNuvolaMcpContext(request);
  } catch (err) {
    if (err instanceof NuvolaRuntimeAuthError) {
      return jsonRpcError(reqId, -32001, err.message, err.status, {
        code: err.code,
        purposeRequired: "nuvola:plugin:call",
      });
    }
    return jsonRpcError(reqId, -32001, "Invalid Nuvola call token.", 401);
  }

  if (rpc.jsonrpc && rpc.jsonrpc !== "2.0") {
    return jsonRpcError(reqId, -32600, "Invalid Request: jsonrpc must be '2.0'.", 400);
  }

  const claims = mcpCtx.verified;

  switch (rpc.method) {
    case "initialize": {
      return jsonRpcSuccess(reqId, {
        protocolVersion: "2024-11-05",
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: "nuvola-ce-passport",
          version: "1.0.0",
        },
        nuvolaContext: {
          mode: mcpCtx.mode,
          tenantKey: mcpCtx.tenantKey,
          academySlug: claims?.academySlug ?? "sandbox",
          memberId: claims?.memberId ?? DEMO_OFFICER_PROFILE.memberId,
          grantedScopes: mcpCtx.scopes,
        },
      });
    }

    case "notifications/initialized":
    case "ping": {
      return jsonRpcSuccess(reqId, { ok: true });
    }

    case "tools/list": {
      return jsonRpcSuccess(reqId, {
        tools: MCP_TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: {
            requiredScopes: tool.requiredScopes,
            governance:
              tool.name === "assemble_post_packet"
                ? "queues_for_officer_approval_never_autofiles"
                : "read_only",
          },
        })),
      });
    }

    case "tools/call": {
      const toolName = String(rpc.params?.name ?? "");
      const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
      const tool = MCP_TOOLS.find((t) => t.name === toolName);

      if (!tool) {
        return jsonRpcError(reqId, -32602, `Unknown MCP tool "${toolName}".`, 404);
      }

      if (!hasScopes(mcpCtx.scopes, tool.requiredScopes)) {
        const missing = missingScopes(mcpCtx.scopes, tool.requiredScopes);
        return jsonRpcError(
          reqId,
          -32003,
          `Forbidden: missing required Nuvola scope(s): ${missing.join(", ")}.`,
          403,
          {
            tool: tool.name,
            requiredScopes: tool.requiredScopes,
            grantedScopes: mcpCtx.scopes,
            missingScopes: missing,
          }
        );
      }

      if (tool.name === "check_state_reciprocity") {
        const rawState = String(args.targetState ?? "").toUpperCase();
        if (!isValidTargetState(rawState)) {
          return jsonRpcError(
            reqId,
            -32602,
            `Invalid targetState "${rawState}". Must be one of: ${SUPPORTED_STATE_CODES.join(", ")}.`,
            400
          );
        }

        const certificates = listCertificates(mcpCtx.partitionKey);
        const analysis = evaluateReciprocity(certificates, rawState as TargetStateCode);

        const summaryText = [
          `${analysis.targetState.name} (${analysis.targetState.code}) — ${analysis.targetState.postAuthority}`,
          `Recommended Route: ${analysis.recommendedRouteLabel}`,
          `Hours: ${analysis.transferableHours}h direct + ${analysis.conditionalHours}h agency-verified / ${analysis.requiredHours}h required (${analysis.readinessPercent}% ready)`,
          analysis.missingTopics.length > 0
            ? `Missing Mandatory Topics: ${analysis.missingTopics.map((m) => m.label).join("; ")}`
            : "All mandatory state topics covered.",
        ].join("\n");

        return jsonRpcSuccess(reqId, {
          content: [{ type: "text", text: summaryText }],
          structuredContent: {
            tenantKey: mcpCtx.tenantKey,
            memberId: String(args.memberId ?? claims?.memberId ?? DEMO_OFFICER_PROFILE.memberId),
            targetState: analysis.targetState.code,
            postAuthority: analysis.targetState.postAuthority,
            requiredHours: analysis.requiredHours,
            transferableHours: analysis.transferableHours,
            conditionalHours: analysis.conditionalHours,
            ineligibleHours: analysis.ineligibleHours,
            projectedAcceptedHours: analysis.projectedAcceptedHours,
            remainingHoursNeeded: analysis.remainingHoursNeeded,
            readinessPercent: analysis.readinessPercent,
            recommendedRoute: analysis.recommendedRoute,
            recommendedRouteLabel: analysis.recommendedRouteLabel,
            acceptedRoutes: analysis.targetState.acceptedRoutes,
            status: analysis.status,
            missingTopics: analysis.missingTopics,
            crosswalk: analysis.crosswalk.map((row) => ({
              courseCode: row.certificate.courseCode,
              title: row.certificate.title,
              hours: row.certificate.hours,
              mappedCreditHours: row.mappedCreditHours,
              eligibility: row.eligibility,
              targetCategory: row.targetCategory,
              iadlestNcp: row.certificate.iadlestNcp,
              rationale: row.rationale,
            })),
          },
        });
      }

      if (tool.name === "assemble_post_packet") {
        const rawState = String(args.targetState ?? "").toUpperCase();
        if (!isValidTargetState(rawState)) {
          return jsonRpcError(
            reqId,
            -32602,
            `Invalid targetState "${rawState}". Must be one of: ${SUPPORTED_STATE_CODES.join(", ")}.`,
            400
          );
        }

        const approvalRoute =
          typeof args.approvalRoute === "string" &&
          args.approvalRoute in APPROVAL_ROUTE_LABELS
            ? (args.approvalRoute as ApprovalRouteId)
            : undefined;

        const pricingTier =
          args.pricingTier === "$29 one-time filing packet"
            ? "$29 one-time filing packet"
            : "$9/mo member";

        const result = await assembleAndQueuePacketWithQwen({
          partitionKey: mcpCtx.partitionKey,
          mode: mcpCtx.mode,
          requestHeaders: new Headers(request.headers),
          targetState: rawState as TargetStateCode,
          memberId: claims?.memberId,
          officerName: claims?.memberName,
          badgeNumber: claims?.badgeNumber,
          tcolePid: claims?.tcolePid,
          homeState: claims?.homeState,
          originatingAgency: claims?.agencyName,
          targetAgency:
            typeof args.targetAgency === "string" ? args.targetAgency : undefined,
          approvalRoute,
          pricingTier,
          actor: `Nuvola MCP (${claims?.academySlug ?? mcpCtx.tenantKey})`,
        });

        const summaryText = `Assembled ${result.packet.targetState} POST reciprocity filing packet (${result.packet.id}) with ${result.packet.coverSheet.totalHoursClaimed}h claimed via ${result.packet.approvalRouteLabel}. Parked in Officer Approval Queue (${result.approval.id}) — requires explicit officer review & sign-off before submission to ${result.packet.submissionEmail}.`;

        return jsonRpcSuccess(reqId, {
          content: [{ type: "text", text: summaryText }],
          structuredContent: {
            packet: result.packet,
            approvalQueueItem: result.approval,
            receipt: result.receipt,
            autoSubmitted: false,
            requiresOfficerApproval: true,
          },
        });
      }

      if (tool.name === "list_filing_packets") {
        const packets = listPackets(mcpCtx.partitionKey, {
          targetState:
            typeof args.targetState === "string" ? args.targetState : undefined,
          status: typeof args.status === "string" ? args.status : undefined,
          memberId: typeof args.memberId === "string" ? args.memberId : undefined,
        });

        const summaryLines =
          packets.length === 0
            ? ["No filing packets found matching filter."]
            : packets.map(
                (p) =>
                  `${p.id} | ${p.targetState} (${p.postAuthority}) | ${p.status} | ${p.transferableHours + p.conditionalHours}h/${p.requiredHours}h`
              );

        return jsonRpcSuccess(reqId, {
          content: [{ type: "text", text: summaryLines.join("\n") }],
          structuredContent: {
            tenantKey: mcpCtx.tenantKey,
            count: packets.length,
            packets: packets.map((p) => ({
              id: p.id,
              targetState: p.targetState,
              postAuthority: p.postAuthority,
              officerName: p.officerName,
              targetAgency: p.targetAgency,
              status: p.status,
              approvalRoute: p.approvalRoute,
              approvalRouteLabel: p.approvalRouteLabel,
              transferableHours: p.transferableHours,
              conditionalHours: p.conditionalHours,
              requiredHours: p.requiredHours,
              submissionEmail: p.submissionEmail,
              approvalQueueId: p.approvalQueueId,
              receiptId: p.receiptId ?? null,
              createdAt: p.createdAt,
            })),
          },
        });
      }

      return jsonRpcError(reqId, -32602, `Unhandled tool "${toolName}".`, 400);
    }

    default: {
      return jsonRpcError(
        reqId,
        -32601,
        `Method not found: "${String(rpc.method ?? "")}".`,
        404
      );
    }
  }
}
