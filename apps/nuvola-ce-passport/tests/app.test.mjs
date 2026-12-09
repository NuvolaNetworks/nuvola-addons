import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const TEST_SECRET = "test-nuvola-ce-passport-signing-secret-2026";
process.env.NUVOLA_PLUGIN_SIGNING_SECRET = TEST_SECRET;

import { GET as healthGet } from "../src/app/api/health/route.ts";
import {
  GET as launchGet,
  POST as launchPost,
} from "../src/app/api/nuvola/launch/route.ts";
import { POST as mcpPost } from "../src/app/api/nuvola/mcp/route.ts";
import { GET as sessionGet } from "../src/app/api/session/route.ts";
import { GET as reciprocityGet } from "../src/app/api/reciprocity/route.ts";
import {
  GET as packetsGet,
  POST as packetsPost,
} from "../src/app/api/packets/route.ts";
import { POST as approvalsPost } from "../src/app/api/approvals/route.ts";
import {
  hasScopes,
  NUVOLA_CALL_PURPOSE,
  NUVOLA_LAUNCH_PURPOSE,
  NUVOLA_SESSION_COOKIE,
  NUVOLA_SESSION_PURPOSE,
  signNuvolaToken,
  verifyNuvolaCallToken,
  verifyNuvolaLaunchToken,
  verifyNuvolaSessionToken,
} from "../src/lib/nuvola/token.ts";
import { resetPassportStore } from "../src/lib/reciprocity/store.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

function makeJsonRequest(url, method, body, headers = {}) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function makeCallToken(scopes) {
  return signNuvolaToken(
    {
      purpose: NUVOLA_CALL_PURPOSE,
      sub: "mem_officer_991",
      member_id: "mem_officer_991",
      member_name: "Ofc. Jordan Hale",
      member_email: "j.hale@classen.nuvolaacademy.com",
      badge_number: "TX-991042",
      tcole_pid: "991042",
      agency_name: "Round Rock Police Department (TX)",
      home_state: "TX",
      academy_id: "acad_classen",
      academy_slug: "classen",
      academy_name: "Classen-Buck Law Enforcement Training",
      scopes,
    },
    { secret: TEST_SECRET, expiresInSeconds: 300 }
  );
}

describe("nuvola-ce-passport health, deploy & agent-readable discovery", () => {
  it("GET /api/health returns 200 ok with service metadata", async () => {
    const res = await healthGet();
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.service, "nuvola-ce-passport");
    assert.equal(data.version, "1.0.0");
    assert.equal(data.product_shape, "hybrid");
    assert.equal(data.ecosystem, "nuvola");
  });

  it("public/.well-known/agent.json is valid JSON with required keys and ecosystem links", () => {
    const filePath = path.join(ROOT, "public", ".well-known", "agent.json");
    assert.equal(fs.existsSync(filePath), true, "agent.json must exist");
    const card = JSON.parse(fs.readFileSync(filePath, "utf8"));

    for (const key of [
      "name",
      "slug",
      "description",
      "version",
      "product_shape",
      "ecosystem",
      "pricing",
      "capabilities",
      "mcp_endpoint",
      "mcp_tools",
      "auth_contract",
      "governance_rails",
      "entrypoints",
      "ecosystem_links",
    ]) {
      assert.ok(card[key] !== undefined, `agent.json missing key: ${key}`);
    }

    assert.equal(card.slug, "nuvola-ce-passport");
    assert.equal(card.product_shape, "hybrid");
    assert.equal(card.ecosystem, "nuvola");
    assert.equal(card.mcp_endpoint, "/api/nuvola/mcp");
    assert.equal(card.mcp_tools.length, 3);
    assert.equal(card.ecosystem_links.amos_home, "https://amoslabs.com");
    assert.equal(
      card.ecosystem_links.amos_marketplace,
      "https://marketplace.amoslabs.com"
    );
    assert.equal(
      card.ecosystem_links.amos_whitepaper,
      "https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md"
    );
  });

  it("public/llms.txt, public/agent-context.md, amos.yaml, and Dockerfile exist and match spec", () => {
    const llms = fs.readFileSync(path.join(ROOT, "public", "llms.txt"), "utf8");
    const ctx = fs.readFileSync(
      path.join(ROOT, "public", "agent-context.md"),
      "utf8"
    );
    const amosYaml = fs.readFileSync(path.join(ROOT, "amos.yaml"), "utf8");
    const dockerfile = fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf8");

    assert.match(llms, /nuvola-ce-passport/);
    assert.match(llms, /check_state_reciprocity/);
    assert.match(llms, /assemble_post_packet/);
    assert.match(llms, /list_filing_packets/);

    assert.match(ctx, /nuvola:plugin:launch/);
    assert.match(ctx, /nuvola:plugin:call/);
    assert.match(ctx, /nuvola_addon_session/);
    assert.match(ctx, /Stripe Checkout/i);

    assert.match(amosYaml, /name:\s*nuvola-ce-passport/);
    assert.match(amosYaml, /port:\s*3000/);
    assert.match(amosYaml, /path:\s*\/api\/health/);
    assert.match(amosYaml, /NUVOLA_PLUGIN_SIGNING_SECRET/);

    assert.match(
      dockerfile,
      /FROM public\.ecr\.aws\/docker\/library\/node:20-alpine/
    );
    assert.match(dockerfile, /CMD \["node", "server\.js"\]/);
  });
});

describe("Nuvola RFC 7519 HS256 JWT contract & SSO Launch", () => {
  it("signs and verifies launch, call, and session tokens while rejecting wrong purposes or tampered signatures", () => {
    assert.equal(NUVOLA_LAUNCH_PURPOSE, "nuvola:plugin:launch");
    assert.equal(NUVOLA_CALL_PURPOSE, "nuvola:plugin:call");
    assert.equal(NUVOLA_SESSION_PURPOSE, "nuvola:addon:session");
    assert.equal(NUVOLA_SESSION_COOKIE, "nuvola_addon_session");

    const launchJwt = signNuvolaToken(
      {
        purpose: NUVOLA_LAUNCH_PURPOSE,
        sub: "mem_100",
        member_name: "Det. Casey Brooks",
        scopes: ["members.read", "courses.read"],
      },
      { secret: TEST_SECRET }
    );

    const verifiedLaunch = verifyNuvolaLaunchToken(launchJwt, {
      secret: TEST_SECRET,
    });
    assert.equal(verifiedLaunch.memberName, "Det. Casey Brooks");
    assert.equal(
      hasScopes(verifiedLaunch.scopes, ["members.read", "courses.read"]),
      true
    );
    assert.equal(
      hasScopes(verifiedLaunch.scopes, ["members.read", "compliance.read"]),
      false
    );

    // Cross-purpose rejection
    assert.throws(
      () => verifyNuvolaCallToken(launchJwt, { secret: TEST_SECRET }),
      /INVALID_PURPOSE|Invalid JWT purpose/
    );

    // Tampered signature rejection
    const tampered = `${launchJwt.slice(0, -4)}AAAA`;
    assert.throws(
      () => verifyNuvolaLaunchToken(tampered, { secret: TEST_SECRET }),
      /signature/i
    );

    // Expired token rejection
    const expired = signNuvolaToken(
      {
        purpose: NUVOLA_CALL_PURPOSE,
        sub: "mem_100",
        exp: Math.floor(Date.now() / 1000) - 600,
      },
      { secret: TEST_SECRET }
    );
    assert.throws(
      () => verifyNuvolaCallToken(expired, { secret: TEST_SECRET }),
      /expired/i
    );
  });

  it("GET /api/nuvola/launch exchanges launch token for httpOnly session cookie and verifies on /api/session", async () => {
    const launchJwt = signNuvolaToken(
      {
        purpose: NUVOLA_LAUNCH_PURPOSE,
        sub: "mem_sso_551",
        member_id: "mem_sso_551",
        member_name: "Lt. Dana Ortiz",
        badge_number: "TX-551200",
        agency_name: "Georgetown Police Department (TX)",
        academy_name: "Classen-Buck Law Enforcement Training",
        scopes: ["members.read", "courses.read", "compliance.read"],
      },
      { secret: TEST_SECRET }
    );

    const launchRes = await launchGet(
      new Request(
        `http://localhost:3000/api/nuvola/launch?token=${encodeURIComponent(launchJwt)}`
      )
    );
    assert.equal(launchRes.status, 302);
    assert.equal(launchRes.headers.get("location"), "http://localhost:3000/");

    const setCookie = launchRes.headers.get("set-cookie");
    assert.ok(setCookie, "Set-Cookie header must be present");
    assert.match(setCookie, /nuvola_addon_session=/);
    assert.match(setCookie, /HttpOnly/i);

    const cookiePair = setCookie.split(";")[0];
    const cookieVal = decodeURIComponent(cookiePair.split("=")[1]);
    const verifiedSession = verifyNuvolaSessionToken(cookieVal, {
      secret: TEST_SECRET,
    });
    assert.equal(verifiedSession.memberName, "Lt. Dana Ortiz");

    const sessionRes = await sessionGet(
      new Request("http://localhost:3000/api/session", {
        headers: { Cookie: cookiePair },
      })
    );
    const sessionData = await sessionRes.json();
    assert.equal(sessionData.mode, "verified_nuvola_sso");
    assert.equal(sessionData.session.officerName, "Lt. Dana Ortiz");
    assert.equal(sessionData.session.badgeNumber, "TX-551200");
  });

  it("POST /api/nuvola/launch rejects missing or invalid tokens with 401", async () => {
    const missingRes = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", {})
    );
    assert.equal(missingRes.status, 401);

    // Passing a call token to the launch endpoint must fail with 401
    const callJwt = makeCallToken(["members.read"]);
    const wrongPurposeRes = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", {
        token: callJwt,
      })
    );
    assert.equal(wrongPurposeRes.status, 401);
  });
});

describe("Scoped Nuvola MCP JSON-RPC 2.0 endpoint (/api/nuvola/mcp)", () => {
  beforeEach(() => {
    resetPassportStore();
  });

  it("returns 401 when Authorization Bearer call token is missing or invalid", async () => {
    const noAuthRes = await mcpPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/mcp", "POST", {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
      })
    );
    assert.equal(noAuthRes.status, 401);

    const badAuthRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
        { Authorization: "Bearer not.a.valid.jwt" }
      )
    );
    assert.equal(badAuthRes.status, 401);
  });

  it("handles initialize and tools/list exposing all 3 reciprocity MCP tools", async () => {
    const token = makeCallToken(["members.read"]);

    const initRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        { jsonrpc: "2.0", id: 1, method: "initialize" },
        { Authorization: `Bearer ${token}` }
      )
    );
    assert.equal(initRes.status, 200);
    const initJson = await initRes.json();
    assert.equal(initJson.result.serverInfo.name, "nuvola-ce-passport");

    const listRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
        { Authorization: `Bearer ${token}` }
      )
    );
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    const names = listJson.result.tools.map((t) => t.name);
    assert.deepEqual(names, [
      "check_state_reciprocity",
      "assemble_post_packet",
      "list_filing_packets",
    ]);
  });

  it("enforces HTTP 403 scope checks per tool and executes all 3 tools with valid scopes", async () => {
    // 1. Token with ONLY members.read -> allowed on list_filing_packets, 403 on check_state_reciprocity & assemble_post_packet
    const membersOnlyToken = makeCallToken(["members.read"]);

    const forbiddenCheck = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 10,
          method: "tools/call",
          params: {
            name: "check_state_reciprocity",
            arguments: { targetState: "MO" },
          },
        },
        { Authorization: `Bearer ${membersOnlyToken}` }
      )
    );
    assert.equal(forbiddenCheck.status, 403);
    const forbiddenCheckJson = await forbiddenCheck.json();
    assert.equal(forbiddenCheckJson.error.code, -32003);
    assert.deepEqual(forbiddenCheckJson.error.data.missingScopes, [
      "courses.read",
    ]);

    const okList = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 11,
          method: "tools/call",
          params: { name: "list_filing_packets", arguments: {} },
        },
        { Authorization: `Bearer ${membersOnlyToken}` }
      )
    );
    assert.equal(okList.status, 200);
    const okListJson = await okList.json();
    assert.equal(okListJson.result.structuredContent.count, 2);

    // 2. Token with members.read + courses.read -> allowed on check_state_reciprocity, 403 on assemble_post_packet
    const coursesToken = makeCallToken(["members.read", "courses.read"]);

    const checkRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 12,
          method: "tools/call",
          params: {
            name: "check_state_reciprocity",
            arguments: { targetState: "MO" },
          },
        },
        { Authorization: `Bearer ${coursesToken}` }
      )
    );
    assert.equal(checkRes.status, 200);
    const checkJson = await checkRes.json();
    assert.equal(checkJson.result.structuredContent.targetState, "MO");
    assert.equal(checkJson.result.structuredContent.ineligibleHours, 4); // TX-only #3188 excluded
    assert.ok(checkJson.result.structuredContent.projectedAcceptedHours >= 24);

    const forbiddenAssemble = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 13,
          method: "tools/call",
          params: {
            name: "assemble_post_packet",
            arguments: { targetState: "GA" },
          },
        },
        { Authorization: `Bearer ${coursesToken}` }
      )
    );
    assert.equal(forbiddenAssemble.status, 403);
    const forbiddenAssembleJson = await forbiddenAssemble.json();
    assert.deepEqual(forbiddenAssembleJson.error.data.missingScopes, [
      "compliance.read",
    ]);

    // 3. Full-scope token -> assembles GA POST packet & parks in Officer Approval Queue (never auto-files)
    const fullToken = makeCallToken([
      "members.read",
      "courses.read",
      "compliance.read",
    ]);
    const assembleRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 14,
          method: "tools/call",
          params: {
            name: "assemble_post_packet",
            arguments: {
              targetState: "GA",
              targetAgency: "Savannah Police Department (GA)",
              pricingTier: "$29 one-time filing packet",
            },
          },
        },
        { Authorization: `Bearer ${fullToken}` }
      )
    );
    assert.equal(assembleRes.status, 200);
    const assembleJson = await assembleRes.json();
    const sc = assembleJson.result.structuredContent;
    assert.equal(sc.autoSubmitted, false);
    assert.equal(sc.requiresOfficerApproval, true);
    assert.equal(sc.packet.targetState, "GA");
    assert.equal(sc.packet.status, "awaiting_officer_approval");
    assert.equal(sc.approvalQueueItem.status, "pending_officer_signoff");
    assert.ok(sc.receipt.receiptHash.startsWith("rcpt_"));
    assert.match(sc.packet.markdown, /GA POST Out-of-State Continuing Education/);

    // Verify new GA packet appears in list_filing_packets
    const filteredListRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 15,
          method: "tools/call",
          params: {
            name: "list_filing_packets",
            arguments: { targetState: "GA" },
          },
        },
        { Authorization: `Bearer ${fullToken}` }
      )
    );
    const filteredJson = await filteredListRes.json();
    assert.equal(filteredJson.result.structuredContent.count, 1);
    assert.equal(filteredJson.result.structuredContent.packets[0].targetState, "GA");
  });
});

describe("Reciprocity mapping, certificate addition, packet assembly & officer approval queue", () => {
  beforeEach(() => {
    resetPassportStore();
  });

  it("GET /api/reciprocity evaluates all 10 states and detects FL missing Domestic Violence topic", async () => {
    const res = await reciprocityGet(
      new Request("http://localhost:3000/api/reciprocity?state=FL")
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.statesOverview.length, 10);
    assert.equal(data.analysis.targetState.code, "FL");
    assert.ok(
      data.analysis.missingTopics.some((t) =>
        t.label.toLowerCase().includes("domestic violence")
      ),
      "FL should flag missing Domestic Violence mandatory retraining topic"
    );
  });

  it("POST /api/packets adds a Domestic Violence certificate and resolves FL topic gap", async () => {
    const addRes = await packetsPost(
      makeJsonRequest("http://localhost:3000/api/packets", "POST", {
        action: "add_certificate",
        courseCode: "NUV-DV-410",
        title: "Domestic Violence & Lethality Assessment",
        hours: 4,
        iadlestNcp: true,
        topicTags: ["domestic-violence"],
      })
    );
    assert.equal(addRes.status, 201);
    const added = await addRes.json();
    assert.equal(added.certificate.courseCode, "NUV-DV-410");
    assert.ok(added.receipt.receiptHash.startsWith("rcpt_"));

    const flRes = await reciprocityGet(
      new Request("http://localhost:3000/api/reciprocity?state=FL")
    );
    const flData = await flRes.json();
    assert.equal(
      flData.analysis.missingTopics.some((t) =>
        t.label.toLowerCase().includes("domestic violence")
      ),
      false,
      "Adding Domestic Violence certificate should clear FL topic gap"
    );
  });

  it("assembles a packet via POST /api/packets and approves it via POST /api/approvals with immutable receipt", async () => {
    const assembleRes = await packetsPost(
      makeJsonRequest("http://localhost:3000/api/packets", "POST", {
        action: "assemble_packet",
        targetState: "AZ",
        targetAgency: "Mesa Police Department (AZ)",
      })
    );
    assert.equal(assembleRes.status, 201);
    const assembled = await assembleRes.json();
    assert.equal(assembled.autoSubmitted, false);
    assert.equal(assembled.packet.status, "awaiting_officer_approval");

    const approveRes = await approvalsPost(
      makeJsonRequest("http://localhost:3000/api/approvals", "POST", {
        approvalId: assembled.approval.id,
        action: "approve",
        decidedBy: "Sgt. Marcus Vance (Badge TX-482910)",
        officerNote: "Reviewed AZPOST cover sheet and approved filing.",
      })
    );
    assert.equal(approveRes.status, 200);
    const approved = await approveRes.json();
    assert.equal(approved.packet.status, "submitted");
    assert.equal(approved.approval.status, "approved_submitted");
    assert.ok(approved.receipt.receiptHash.startsWith("rcpt_"));

    const listRes = await packetsGet(
      new Request("http://localhost:3000/api/packets?targetState=AZ")
    );
    const listData = await listRes.json();
    assert.equal(listData.packets.length, 1);
    assert.equal(listData.packets[0].status, "submitted");
    assert.equal(listData.packets[0].receiptId, approved.receipt.id);
  });
});
