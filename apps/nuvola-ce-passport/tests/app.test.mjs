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
  NuvolaTokenError,
  parseCookieValue,
  signNuvolaToken,
  verifyNuvolaCallToken,
  verifyNuvolaLaunchToken,
  verifyNuvolaSessionToken,
} from "../src/lib/nuvola/token.ts";
import {
  NUVOLA_SANDBOX_COOKIE,
  SANDBOX_MAX_SESSIONS,
  SANDBOX_TTL_MS,
  clearEmittedEpisodes,
  generateWithAmosQwen,
  getEmittedEpisodes,
} from "../src/lib/nuvola/runtime.ts";
import {
  getPassportPartitionStore,
  resetPassportStore,
} from "../src/lib/reciprocity/store.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

function makeJsonRequest(url, method, body, headers = {}) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function makeCallToken(scopes, overrides = {}) {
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
      ...overrides,
    },
    { secret: TEST_SECRET, expiresInSeconds: 300 }
  );
}

function extractCookiePair(res, cookieName) {
  const setCookie = res.headers.get("set-cookie") ?? "";
  assert.ok(
    setCookie.includes(`${cookieName}=`),
    `Expected Set-Cookie to include ${cookieName}=, got: ${setCookie}`
  );
  const match = setCookie.match(new RegExp(`(${cookieName}=[^;]+)`));
  assert.ok(match, `Could not parse ${cookieName} pair`);
  return { pair: match[1], rawSetCookie: setCookie };
}

describe("nuvola-ce-passport health, deploy & agent-readable discovery", () => {
  it("GET /api/health returns 200 ok with service metadata and mode", async () => {
    const res = await healthGet();
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.mode, "sandbox");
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
        corporation_id: "acad_classen",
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

    assert.throws(
      () => verifyNuvolaCallToken(launchJwt, { secret: TEST_SECRET }),
      /INVALID_PURPOSE|Invalid JWT purpose/
    );

    const tampered = `${launchJwt.slice(0, -4)}AAAA`;
    assert.throws(
      () => verifyNuvolaLaunchToken(tampered, { secret: TEST_SECRET }),
      /signature/i
    );

    const expired = signNuvolaToken(
      {
        purpose: NUVOLA_CALL_PURPOSE,
        sub: "mem_100",
        corporation_id: "acad_classen",
        exp: Math.floor(Date.now() / 1000) - 600,
      },
      { secret: TEST_SECRET }
    );
    assert.throws(
      () => verifyNuvolaCallToken(expired, { secret: TEST_SECRET }),
      /expired/i
    );
  });

  it("GET /api/nuvola/launch exchanges launch token for httpOnly session cookie, verifies mode=authenticated on /api/session, and rejects invalid Bearer with 401", async () => {
    const launchJwt = signNuvolaToken(
      {
        purpose: NUVOLA_LAUNCH_PURPOSE,
        sub: "mem_sso_551",
        member_id: "mem_sso_551",
        member_name: "Lt. Dana Ortiz",
        badge_number: "TX-551200",
        agency_name: "Georgetown Police Department (TX)",
        academy_name: "Classen-Buck Law Enforcement Training",
        corporation_id: "acad_classen",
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

    const { pair: cookiePair, rawSetCookie } = extractCookiePair(
      launchRes,
      NUVOLA_SESSION_COOKIE
    );
    assert.match(rawSetCookie, /HttpOnly/i);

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
    assert.equal(sessionData.mode, "authenticated");
    assert.equal(sessionData.session.officerName, "Lt. Dana Ortiz");
    assert.equal(sessionData.session.badgeNumber, "TX-551200");

    // Invalid Authorization Bearer header fails closed with 401 on UI routes
    const badBearerRes = await reciprocityGet(
      new Request("http://localhost:3000/api/reciprocity?state=MO", {
        headers: { Authorization: "Bearer invalid.jwt.token" },
      })
    );
    assert.equal(badBearerRes.status, 401);
  });

  it("POST /api/nuvola/launch rejects missing or invalid tokens with 401", async () => {
    const missingRes = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", {})
    );
    assert.equal(missingRes.status, 401);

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
    assert.equal(checkJson.result.structuredContent.ineligibleHours, 4);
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
    assert.equal(sc.receipt.sha256.length, 64);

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

describe("Wave 3 Cross-agency isolation, isolated sandbox LRU, preference pairs & episodes", () => {
  beforeEach(() => {
    resetPassportStore();
    clearEmittedEpisodes();
  });

  it("isolates Agency A ('agency-alpha') vs Agency B ('agency-beta') across session cookies and MCP Bearer tokens", async () => {
    const alphaLaunch = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", {
        token: signNuvolaToken({
          purpose: NUVOLA_LAUNCH_PURPOSE,
          corporation_id: "agency-alpha",
          corporation_name: "Alpha Lateral Academy",
          member_name: "Sgt. Alpha",
          scopes: ["members.read", "courses.read", "compliance.read"],
        }),
      })
    );
    assert.equal(alphaLaunch.status, 200);
    const alphaCookie = extractCookiePair(alphaLaunch, NUVOLA_SESSION_COOKIE).pair;

    const betaLaunch = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", {
        token: signNuvolaToken({
          purpose: NUVOLA_LAUNCH_PURPOSE,
          academy_id: "agency-beta",
          academy_name: "Beta Regional Academy",
          member_name: "Sgt. Beta",
          scopes: ["members.read", "courses.read", "compliance.read"],
        }),
      })
    );
    assert.equal(betaLaunch.status, 200);
    const betaCookie = extractCookiePair(betaLaunch, NUVOLA_SESSION_COOKIE).pair;

    // Agency A adds FL Domestic Violence certificate + assembles AZ packet via MCP
    const addAlphaCert = await packetsPost(
      makeJsonRequest(
        "http://localhost:3000/api/packets?agencyId=agency-beta",
        "POST",
        {
          action: "add_certificate",
          courseCode: "NUV-DV-ALPHA",
          title: "Alpha Domestic Violence Retraining",
          hours: 4,
          iadlestNcp: true,
          topicTags: ["domestic-violence"],
        },
        { Cookie: alphaCookie }
      )
    );
    assert.equal(addAlphaCert.status, 201);

    const alphaCall = makeCallToken(
      ["members.read", "courses.read", "compliance.read"],
      { corporation_id: "agency-alpha", academy_id: undefined }
    );
    const betaCall = makeCallToken(
      ["members.read", "courses.read", "compliance.read"],
      { academy_id: "agency-beta" }
    );

    const mcpAssembleAlpha = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 201,
          method: "tools/call",
          params: {
            name: "assemble_post_packet",
            arguments: { targetState: "AZ", targetAgency: "Phoenix PD (AZ)" },
          },
        },
        { Authorization: `Bearer ${alphaCall}` }
      )
    );
    assert.equal(mcpAssembleAlpha.status, 200);

    // Agency A sees cleared FL Domestic Violence gap and 3 packets (2 seed + 1 AZ)
    const alphaFlRes = await reciprocityGet(
      new Request("http://localhost:3000/api/reciprocity?state=FL", {
        headers: { Cookie: alphaCookie },
      })
    );
    const alphaFl = await alphaFlRes.json();
    assert.equal(alphaFl.mode, "authenticated");
    assert.equal(
      alphaFl.analysis.missingTopics.some((t) =>
        t.label.toLowerCase().includes("domestic violence")
      ),
      false
    );

    // Agency B STILL sees FL Domestic Violence gap and ONLY its 2 baseline packets via both UI cookie and MCP!
    const betaFlRes = await reciprocityGet(
      new Request("http://localhost:3000/api/reciprocity?state=FL&corporation_id=agency-alpha", {
        headers: { Cookie: betaCookie },
      })
    );
    const betaFl = await betaFlRes.json();
    assert.equal(betaFl.mode, "authenticated");
    assert.equal(
      betaFl.analysis.missingTopics.some((t) =>
        t.label.toLowerCase().includes("domestic violence")
      ),
      true
    );

    const betaMcpPacketsRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 202,
          method: "tools/call",
          params: { name: "list_filing_packets", arguments: { targetState: "AZ" } },
        },
        { Authorization: `Bearer ${betaCall}` }
      )
    );
    const betaMcpPackets = await betaMcpPacketsRes.json();
    assert.equal(betaMcpPackets.result.structuredContent.count, 0);
  });

  it("isolates public sandbox sessions per nuvola_sandbox_sid cookie so Visitor 1 mutations never leak to Visitor 2", async () => {
    const v1FlInit = await reciprocityGet(
      new Request("http://localhost:3000/api/reciprocity?state=FL&agencyId=agency-alpha")
    );
    assert.equal(v1FlInit.status, 200);
    const v1Cookie = extractCookiePair(v1FlInit, NUVOLA_SANDBOX_COOKIE);
    assert.match(v1Cookie.rawSetCookie, /HttpOnly/i);
    assert.match(v1Cookie.rawSetCookie, /SameSite=Lax/i);
    assert.match(v1Cookie.rawSetCookie, /Secure/i);
    assert.match(v1Cookie.rawSetCookie, /Max-Age=7200/i);
    const v1FlData = await v1FlInit.json();
    assert.equal(v1FlData.mode, "sandbox");
    assert.equal(v1FlData.statesOverview.length, 10);

    const v2FlInit = await reciprocityGet(
      new Request("http://localhost:3000/api/reciprocity?state=FL")
    );
    const v2Cookie = extractCookiePair(v2FlInit, NUVOLA_SANDBOX_COOKIE);
    assert.notEqual(v1Cookie.pair, v2Cookie.pair);

    // Visitor 1 adds Domestic Violence certificate, assembles AZ packet, and approves it
    const addRes = await packetsPost(
      makeJsonRequest(
        "http://localhost:3000/api/packets",
        "POST",
        {
          action: "add_certificate",
          courseCode: "NUV-DV-410",
          title: "Domestic Violence & Lethality Assessment",
          hours: 4,
          iadlestNcp: true,
          topicTags: ["domestic-violence"],
        },
        { Cookie: v1Cookie.pair }
      )
    );
    assert.equal(addRes.status, 201);

    const assembleRes = await packetsPost(
      makeJsonRequest(
        "http://localhost:3000/api/packets",
        "POST",
        {
          action: "assemble_packet",
          targetState: "AZ",
          targetAgency: "Mesa Police Department (AZ)",
        },
        { Cookie: v1Cookie.pair }
      )
    );
    assert.equal(assembleRes.status, 201);
    const assembled = await assembleRes.json();
    assert.equal(assembled.mode, "sandbox");
    assert.equal(assembled.autoSubmitted, false);

    const approveRes = await approvalsPost(
      makeJsonRequest(
        "http://localhost:3000/api/approvals",
        "POST",
        {
          approvalId: assembled.approval.id,
          action: "approve",
          decidedBy: "Sgt. Marcus Vance (Badge TX-482910)",
          officerNote: "Reviewed AZPOST cover sheet and approved filing.",
        },
        { Cookie: v1Cookie.pair }
      )
    );
    assert.equal(approveRes.status, 200);
    const approved = await approveRes.json();
    assert.equal(approved.packet.status, "submitted");

    // Visitor 2 checks packets and FL reciprocity -> untouched!
    const v2PacketsRes = await packetsGet(
      new Request("http://localhost:3000/api/packets?targetState=AZ", {
        headers: { Cookie: v2Cookie.pair },
      })
    );
    const v2Packets = await v2PacketsRes.json();
    assert.equal(v2Packets.packets.length, 0);

    const v2FlAfterRes = await reciprocityGet(
      new Request("http://localhost:3000/api/reciprocity?state=FL", {
        headers: { Cookie: v2Cookie.pair },
      })
    );
    const v2FlAfter = await v2FlAfterRes.json();
    assert.equal(
      v2FlAfter.analysis.missingTopics.some((t) =>
        t.label.toLowerCase().includes("domestic violence")
      ),
      true
    );
  });

  it("enforces bounded 250-session LRU+TTL eviction, preserves (initial_draft, final_output) preference pairs, emits Organism episodes, and drafts cover summaries via Qwen4 with fallback", async () => {
    // 1. Bounded 250-session LRU + 2h TTL eviction
    const store = getPassportPartitionStore();
    const t0 = 1_700_000_000_000;
    for (let i = 1; i <= SANDBOX_MAX_SESSIONS; i += 1) {
      store.get(`sandbox:ce-v-${i}`, t0 + i);
    }
    assert.equal(store.sandboxes.size(t0 + 500), SANDBOX_MAX_SESSIONS);

    store.get("sandbox:ce-v-1", t0 + 1000);
    store.get("sandbox:ce-v-251", t0 + 1001);
    assert.equal(store.sandboxes.size(t0 + 1002), SANDBOX_MAX_SESSIONS);
    assert.equal(store.sandboxes.has("sandbox:ce-v-1", t0 + 1002), true);
    assert.equal(store.sandboxes.has("sandbox:ce-v-2", t0 + 1002), false);
    assert.equal(store.sandboxes.size(t0 + 1002 + SANDBOX_TTL_MS + 1), 0);

    // 2. Authenticated Qwen4 drafting + preference pairs + Organism episode emission
    const launchRes = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", {
        token: signNuvolaToken({
          purpose: NUVOLA_LAUNCH_PURPOSE,
          corporation_id: "agency-episodes-ce",
          corporation_name: "CE Episode Academy",
          member_name: "Lt. Ortiz",
          badge_number: "TX-551200",
          scopes: ["members.read", "courses.read", "compliance.read"],
        }),
      })
    );
    const authCookie = extractCookiePair(launchRes, NUVOLA_SESSION_COOKIE).pair;

    const interceptedEpisodes = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/api/v1/apps/episodes")) {
        interceptedEpisodes.push({
          url,
          body: JSON.parse(String(init?.body)),
        });
        return new Response(JSON.stringify({ ok: true }), { status: 201 });
      }
      if (url.includes("/api/v1/apps/procedures")) {
        return new Response(
          JSON.stringify({
            procedures: [
              {
                procedure_key: "proc_post_crosswalk_v3",
                instructions: "Highlight IADLEST NCP hours separately from conditional hours.",
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/v1/chat/completions")) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content:
                    "Qwen4 Cover Summary: Lt. Ortiz claims 22h IADLEST NCP + 6h agency-verified credit for out-of-state POST reciprocity.",
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return originalFetch(input, init);
    };

    const prevPlatformUrl = process.env.AMOS_PLATFORM_URL;
    process.env.AMOS_PLATFORM_URL = "https://amos-unit-test.example";

    try {
      // Assemble 2 packets via Qwen4
      const p1Res = await packetsPost(
        makeJsonRequest(
          "http://localhost:3000/api/packets",
          "POST",
          {
            action: "assemble_packet",
            targetState: "CO",
            targetAgency: "Denver Police Department (CO)",
          },
          { Cookie: authCookie }
        )
      );
      const p1 = await p1Res.json();
      assert.equal(p1.packet.draftSource, "amos_qwen4");
      assert.deepEqual(p1.approval.citedProcedures, ["proc_post_crosswalk_v3"]);
      assert.equal(p1.approval.initialDraftDigest.length, 64);

      const p2Res = await packetsPost(
        makeJsonRequest(
          "http://localhost:3000/api/packets",
          "POST",
          {
            action: "assemble_packet",
            targetState: "TN",
            targetAgency: "Nashville Metro PD (TN)",
          },
          { Cookie: authCookie }
        )
      );
      const p2 = await p2Res.json();

      // Approve p1 unchanged -> wasEdited: false
      const a1Res = await approvalsPost(
        makeJsonRequest(
          "http://localhost:3000/api/approvals",
          "POST",
          {
            approvalId: p1.approval.id,
            action: "approve",
            editedPayload: structuredClone(p1.approval.initialDraft),
            officerNote: "Approved without edits",
          },
          { Cookie: authCookie }
        )
      );
      const a1 = await a1Res.json();
      assert.equal(a1.approval.wasEdited, false);
      assert.deepEqual(a1.approval.initialDraft, a1.approval.finalOutput);

      // Approve p2 with officer edits -> wasEdited: true, initialDraft preserved!
      const a2Res = await approvalsPost(
        makeJsonRequest(
          "http://localhost:3000/api/approvals",
          "POST",
          {
            approvalId: p2.approval.id,
            action: "approve",
            editedPayload: {
              targetAgency: "Knoxville Police Department (TN) — Lateral Division",
              coverSummary:
                "Officer-edited cover summary with Chief attestation for Knoxville PD lateral transfer.",
            },
            officerNote: "Updated receiving agency division before signing",
          },
          { Cookie: authCookie }
        )
      );
      const a2 = await a2Res.json();
      assert.equal(a2.approval.wasEdited, true);
      assert.equal(a2.approval.initialDraft.targetAgency, "Nashville Metro PD (TN)");
      assert.equal(
        a2.approval.finalOutput.targetAgency,
        "Knoxville Police Department (TN) — Lateral Division"
      );
      assert.equal(
        a2.packet.targetAgency,
        "Knoxville Police Department (TN) — Lateral Division"
      );
      assert.match(a2.packet.markdown, /Knoxville Police Department/);

      assert.equal(interceptedEpisodes.length, 2);
      assert.equal(getEmittedEpisodes().length >= 2, true);
      assert.equal(interceptedEpisodes[0].body.was_edited, false);
      assert.equal(interceptedEpisodes[0].body.verified_outcome, "pass");
      assert.equal(interceptedEpisodes[1].body.app_slug, "nuvola-ce-passport");
      assert.equal(interceptedEpisodes[1].body.was_edited, true);
      assert.equal(
        interceptedEpisodes[1].body.initial_draft.targetAgency,
        "Nashville Metro PD (TN)"
      );
      assert.equal(
        interceptedEpisodes[1].body.final_output.targetAgency,
        "Knoxville Police Department (TN) — Lateral Division"
      );
      assert.deepEqual(interceptedEpisodes[1].body.cited_procedures, [
        "proc_post_crosswalk_v3",
      ]);
      assert.equal(interceptedEpisodes[1].body.receipt_hash, a2.receipt.sha256);

      // Offline fallback check
      globalThis.fetch = async () => {
        throw new Error("Offline");
      };
      const fb = await generateWithAmosQwen({
        appSlug: "nuvola-ce-passport",
        taskFamily: "post_reciprocity_cover_summary",
        mode: "authenticated",
        systemPrompt: "sys",
        userPrompt: "usr",
        fallback: () => "deterministic-cover-summary",
      });
      assert.equal(fb.source, "deterministic_fallback");
      assert.equal(fb.output, "deterministic-cover-summary");
    } finally {
      globalThis.fetch = originalFetch;
      if (prevPlatformUrl === undefined) {
        delete process.env.AMOS_PLATFORM_URL;
      } else {
        process.env.AMOS_PLATFORM_URL = prevPlatformUrl;
      }
    }
  });
});

describe("Nuvola hardening: tenant claims, plugin_slug, exp, return_url, cookies, JSON bodies", () => {
  beforeEach(() => {
    resetPassportStore();
    clearEmittedEpisodes();
  });

  it("rejects launch/call/session tokens missing a tenant claim with MISSING_TENANT_CLAIM (401)", () => {
    const noTenant = signNuvolaToken(
      {
        purpose: NUVOLA_LAUNCH_PURPOSE,
        sub: "mem_no_tenant",
        member_name: "No Tenant Ned",
        scopes: ["members.read"],
      },
      { secret: TEST_SECRET }
    );
    assert.throws(
      () => verifyNuvolaLaunchToken(noTenant, { secret: TEST_SECRET }),
      (err) => {
        assert.ok(err instanceof NuvolaTokenError);
        assert.equal(err.code, "MISSING_TENANT_CLAIM");
        assert.equal(err.status, 401);
        return true;
      }
    );
  });

  it("POST /api/nuvola/launch returns 401 when the token omits corporation_id/academy_id/agency_id", async () => {
    const noTenant = signNuvolaToken(
      {
        purpose: NUVOLA_LAUNCH_PURPOSE,
        sub: "mem_no_tenant",
        member_name: "No Tenant Ned",
        scopes: ["members.read"],
      },
      { secret: TEST_SECRET }
    );
    const res = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", {
        token: noTenant,
      })
    );
    assert.equal(res.status, 401);
  });

  it("rejects tokens stamped for another plugin_slug and stamps nuvola-ce-passport on session tokens", async () => {
    const foreign = signNuvolaToken(
      {
        purpose: NUVOLA_CALL_PURPOSE,
        sub: "mem_991",
        member_id: "mem_officer_991",
        corporation_id: "acad_classen",
        plugin_slug: "some-other-plugin",
        scopes: ["members.read"],
      },
      { secret: TEST_SECRET, expiresInSeconds: 300 }
    );
    const res = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        { jsonrpc: "2.0", id: 1, method: "initialize" },
        { Authorization: `Bearer ${foreign}` }
      )
    );
    assert.equal(res.status, 401);
    const rpc = await res.json();
    assert.equal(rpc.error.code, -32001);

    const okToken = makeCallToken(["members.read"]);
    const okRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        { jsonrpc: "2.0", id: 1, method: "initialize" },
        { Authorization: `Bearer ${okToken}` }
      )
    );
    assert.equal(okRes.status, 200);
  });

  it("rejects exp: NaN and exp: Infinity claims instead of accepting them", () => {
    for (const badExp of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const token = signNuvolaToken(
        {
          purpose: NUVOLA_CALL_PURPOSE,
          sub: "mem_exp_bad",
          corporation_id: "acad_classen",
          exp: badExp,
          scopes: ["members.read"],
        },
        { secret: TEST_SECRET }
      );
      assert.throws(
        () => verifyNuvolaCallToken(token, { secret: TEST_SECRET }),
        (err) => {
          assert.ok(err instanceof NuvolaTokenError);
          assert.equal(err.code, "TOKEN_EXPIRED");
          assert.equal(err.status, 401);
          return true;
        },
        `exp ${String(badExp)} must be rejected`
      );
    }
  });

  it("sanitizes non-HTTPS or untrusted external return_url to the trusted addons fallback", async () => {
    const untrusted = signNuvolaToken(
      {
        purpose: NUVOLA_LAUNCH_PURPOSE,
        sub: "mem_ret",
        member_id: "mem_ret",
        member_name: "Rt. Urls",
        corporation_id: "acad_classen",
        return_url: "javascript:alert(1)",
        scopes: ["members.read"],
      },
      { secret: TEST_SECRET }
    );
    const launchRes = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", {
        token: untrusted,
      })
    );
    assert.equal(launchRes.status, 200);

    const sessionCookie = extractCookiePair(launchRes, NUVOLA_SESSION_COOKIE).pair;
    const sessionVal = decodeURIComponent(sessionCookie.split("=")[1]);
    const verified = verifyNuvolaSessionToken(sessionVal, { secret: TEST_SECRET });
    assert.equal(verified.returnUrl, "https://classen.nuvolaacademy.com/addons");

    const trusted = signNuvolaToken(
      {
        purpose: NUVOLA_LAUNCH_PURPOSE,
        sub: "mem_ret2",
        member_id: "mem_ret2",
        corporation_id: "acad_classen",
        return_url: "https://amoslackabs.example.com/evil",
        scopes: ["members.read"],
      },
      { secret: TEST_SECRET }
    );
    const verifiedTrusted = verifyNuvolaLaunchToken(trusted, { secret: TEST_SECRET });
    assert.equal(verifiedTrusted.returnUrl, "https://classen.nuvolaacademy.com/addons");
  });

  it("parseCookieValue returns null for malformed '%' cookies instead of throwing URIError", () => {
    assert.doesNotThrow(() => {
      const value = parseCookieValue(
        `nuvola_addon_session=%E0%A4%A; other=1`,
        NUVOLA_SESSION_COOKIE
      );
      assert.equal(value, null);
    });
    const okValue = parseCookieValue(
      `nuvola_addon_session=abc123`,
      NUVOLA_SESSION_COOKIE
    );
    assert.equal(okValue, "abc123");
  });

  it("returns 400 (not 500) for null, primitive, and array JSON bodies on packets, approvals, and MCP", async () => {
    const token = makeCallToken(["members.read", "courses.read"]);
    const bearer = { Authorization: `Bearer ${token}` };
    const badBodies = ["null", "42", "\"plain-string\"", "[1,2,3]"];

    for (const rawBody of badBodies) {
      const packetsRes = await packetsPost(
        new Request("http://localhost:3000/api/packets", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...bearer },
          body: rawBody,
        })
      );
      assert.equal(packetsRes.status, 400, `packets body ${rawBody} must 400`);

      const approvalsRes = await approvalsPost(
        new Request("http://localhost:3000/api/approvals", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...bearer },
          body: rawBody,
        })
      );
      assert.equal(approvalsRes.status, 400, `approvals body ${rawBody} must 400`);

      const mcpRes = await mcpPost(
        new Request("http://localhost:3000/api/nuvola/mcp", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...bearer },
          body: rawBody,
        })
      );
      assert.equal(mcpRes.status, 400, `mcp body ${rawBody} must 400`);
      const rpcErr = await mcpRes.json();
      assert.equal(rpcErr.error.code, -32600);
    }
  });
});

// --- ALB liveness probe (/up) and iframe-safe security headers ---
import { GET as upGet, HEAD as upHead } from "../src/app/up/route.ts";
import nextConfigDefault from "../next.config.ts";

it("/up GET returns 200 plain-text 'ok' with no-store caching", async () => {
  const res = await upGet();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(res.headers.get("content-type") ?? "", /text\/plain/i);
  assert.match(res.headers.get("content-type") ?? "", /charset=utf-8/i);
  assert.equal(await res.text(), "ok");
});

it("/up HEAD returns 200 with no-store caching and empty body", async () => {
  const res = await upHead();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(res.headers.get("content-type") ?? "", /text\/plain/i);
  assert.equal(await res.text(), "");
});

it("next.config.ts disables powered-by header and keeps standalone output", () => {
  assert.equal(nextConfigDefault.output, "standalone");
  assert.equal(nextConfigDefault.poweredByHeader, false);
});

it("next.config.ts security headers include iframe-safe CSP and avoid X-Frame-Options", async () => {
  const headersFn = nextConfigDefault.headers;
  assert.equal(typeof headersFn, "function", "headers() must be defined");
  const rules = await headersFn();
  assert.ok(Array.isArray(rules) && rules.length > 0, "headers() must return rules");
  const all = rules[0];
  assert.equal(all.source, "/:path*");
  const byKey = new Map(all.headers.map((h) => [h.key, h.value]));
  assert.equal(byKey.get("X-Content-Type-Options"), "nosniff");
  assert.equal(byKey.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(
    byKey.get("Permissions-Policy"),
    "camera=(), microphone=(), geolocation=()"
  );
  const csp = byKey.get("Content-Security-Policy") ?? "";
  assert.match(csp, /frame-ancestors/);
  assert.match(csp, /https:\/\/\*\.nuvolaacademy\.com/);
  assert.match(csp, /https:\/\/\*\.amoslabs\.com/);
  assert.ok(
    !all.headers.some((h) => h.key.toLowerCase() === "x-frame-options"),
    "X-Frame-Options must NOT be set (it would break Nuvola/AMOS iframe embedding)"
  );
});
