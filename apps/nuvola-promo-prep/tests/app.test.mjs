import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const TEST_SECRET = "nuvola-test-hs256-signing-secret-2026";
process.env.NUVOLA_PLUGIN_SIGNING_SECRET = TEST_SECRET;

import { GET as healthGET } from "../src/app/api/health/route.ts";
import { POST as launchPOST } from "../src/app/api/nuvola/launch/route.ts";
import { GET as sessionGET } from "../src/app/api/nuvola/session/route.ts";
import { POST as mcpPOST } from "../src/app/api/nuvola/mcp/route.ts";
import { GET as readinessGET } from "../src/app/api/readiness/route.ts";
import { POST as quizGeneratePOST } from "../src/app/api/quizzes/generate/route.ts";
import { POST as quizGradePOST } from "../src/app/api/quizzes/grade/route.ts";
import { GET as oralBoardGET, POST as oralBoardPOST } from "../src/app/api/oral-board/route.ts";
import { GET as governanceGET, POST as governancePOST } from "../src/app/api/governance/route.ts";
import {
  NUVOLA_CALL_PURPOSE,
  NUVOLA_LAUNCH_PURPOSE,
  NUVOLA_SESSION_COOKIE,
  NUVOLA_SESSION_PURPOSE,
  hasScopes,
  signHs256Jwt,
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
import { PROMO_QUESTIONS } from "../src/lib/promo/catalog.ts";
import { getPromoPartitionStore, resetPromoStore } from "../src/lib/promo/store.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

function makeLaunchToken(overrides = {}, secret = TEST_SECRET) {
  const now = Math.floor(Date.now() / 1000);
  return signHs256Jwt(
    {
      purpose: NUVOLA_LAUNCH_PURPOSE,
      jti: "jti-launch-001",
      plugin_listing_id: 42,
      plugin_slug: "nuvola-promo-prep",
      corporation_id: 101,
      corporation_name: "Classen-Buck Regional Training Academy",
      user_id: 2569,
      user_name: "Ofc. Elena Ramirez",
      user_email: "elena.ramirez@classenbuck.org",
      membership: "member_monthly",
      access_source: "nuvola_addons",
      granted_scopes: ["members.read", "courses.read", "member_data.write"],
      iat: now,
      exp: now + 300,
      ...overrides,
    },
    secret
  );
}

function makeCallToken(overrides = {}, secret = TEST_SECRET) {
  const now = Math.floor(Date.now() / 1000);
  return signHs256Jwt(
    {
      purpose: NUVOLA_CALL_PURPOSE,
      plugin_call_id: "call-9901",
      plugin_listing_id: 42,
      plugin_slug: "nuvola-promo-prep",
      corporation_id: 101,
      user_id: 2569,
      membership: "member_monthly",
      granted_scopes: ["members.read", "courses.read", "member_data.write"],
      iat: now,
      exp: now + 300,
      ...overrides,
    },
    secret
  );
}

function extractCookiePair(res, cookieName) {
  const setCookie = res.headers.get("set-cookie") || "";
  assert.ok(
    setCookie.includes(`${cookieName}=`),
    `Expected Set-Cookie to include ${cookieName}=, got: ${setCookie}`
  );
  const match = setCookie.match(new RegExp(`(${cookieName}=[^;]+)`));
  assert.ok(match, `Could not parse ${cookieName} pair from Set-Cookie`);
  return { pair: match[1], rawSetCookie: setCookie };
}

test("GET /api/health returns 200 with nuvola-promo-prep contract and mode", async () => {
  const res = await healthGET();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, {
    ok: true,
    mode: "sandbox",
    service: "nuvola-promo-prep",
    version: "1.0.0",
    product_shape: "hybrid",
    ecosystem: "nuvola",
  });
});

test("Agent-readable discovery files exist and are valid", () => {
  const agentJsonPath = path.join(ROOT, "public", ".well-known", "agent.json");
  const llmsPath = path.join(ROOT, "public", "llms.txt");
  const contextPath = path.join(ROOT, "public", "agent-context.md");

  assert.ok(fs.existsSync(agentJsonPath), "agent.json must exist");
  assert.ok(fs.existsSync(llmsPath), "llms.txt must exist");
  assert.ok(fs.existsSync(contextPath), "agent-context.md must exist");

  const card = JSON.parse(fs.readFileSync(agentJsonPath, "utf8"));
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
    assert.ok(key in card, `agent.json missing required key: ${key}`);
  }

  assert.equal(card.slug, "nuvola-promo-prep");
  assert.equal(card.mcp_endpoint, "/api/nuvola/mcp");
  assert.equal(card.mcp_tools.length, 3);
  assert.equal(card.ecosystem_links.amos_labs, "https://amoslabs.com");
  assert.equal(card.ecosystem_links.amos_marketplace, "https://marketplace.amoslabs.com");
  assert.ok(card.ecosystem_links.amos_whitepaper.includes("WHITEPAPER.md"));
});

test("HS256 JWT token utilities verify launch/call tokens and reject tampering, expiry, and wrong purpose", () => {
  const validLaunch = makeLaunchToken();
  const decodedLaunch = verifyNuvolaLaunchToken(validLaunch);
  assert.equal(decodedLaunch.user_name, "Ofc. Elena Ramirez");
  assert.equal(decodedLaunch.corporation_name, "Classen-Buck Regional Training Academy");

  const validCall = makeCallToken();
  const decodedCall = verifyNuvolaCallToken(validCall);
  assert.equal(decodedCall.plugin_call_id, "call-9901");

  const wrongSigToken = makeLaunchToken({}, "wrong-signing-secret");
  assert.throws(() => verifyNuvolaLaunchToken(wrongSigToken), /Invalid JWT signature/);

  const now = Math.floor(Date.now() / 1000);
  const expiredToken = makeLaunchToken({ iat: now - 1000, exp: now - 500 });
  assert.throws(() => verifyNuvolaLaunchToken(expiredToken), /expired/i);

  assert.throws(() => verifyNuvolaLaunchToken(validCall), /Invalid token purpose/);

  assert.equal(hasScopes(["members.read", "courses.read"], ["courses.read"]), true);
  assert.equal(hasScopes(["courses.read"], ["courses.read", "member_data.write"]), false);
});

test("verifyNuvolaSessionToken rejects cross-plugin session slugs", () => {
  const now = Math.floor(Date.now() / 1000);
  const foreignSession = signHs256Jwt(
    {
      purpose: NUVOLA_SESSION_PURPOSE,
      plugin_slug: "nuvola-audit-pack",
      corporation_id: 101,
      user_id: 2569,
      user_name: "Ofc. Elena Ramirez",
      membership: "member_monthly",
      access_source: "nuvola_addons",
      granted_scopes: ["members.read"],
      iat: now,
      exp: now + 300,
    },
    TEST_SECRET
  );
  assert.throws(
    () => verifyNuvolaSessionToken(foreignSession, TEST_SECRET),
    /plugin_slug|slug/i
  );
});

test("POST /api/nuvola/launch verifies HS256 launch JWT, sets HttpOnly session cookie, and GET /api/nuvola/session reads mode=authenticated", async () => {
  resetPromoStore();
  const token = makeLaunchToken();
  const req = new Request("http://localhost:3000/api/nuvola/launch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nuvola_token: token }),
  });

  const res = await launchPOST(req);
  assert.equal(res.status, 200);
  const { pair: cookiePair, rawSetCookie } = extractCookiePair(res, NUVOLA_SESSION_COOKIE);
  assert.ok(rawSetCookie.includes("HttpOnly"), "Session cookie must be HttpOnly");

  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.mode, "authenticated");
  assert.equal(data.session.user_name, "Ofc. Elena Ramirez");

  const sessionRes = await sessionGET(
    new Request("http://localhost:3000/api/nuvola/session", {
      headers: { cookie: cookiePair },
    })
  );
  assert.equal(sessionRes.status, 200);
  const sessionData = await sessionRes.json();
  assert.equal(sessionData.authenticated, true);
  assert.equal(sessionData.mode, "authenticated");
  assert.equal(sessionData.session.corporation_name, "Classen-Buck Regional Training Academy");

  // Invalid Authorization Bearer fails closed with 401 on UI routes
  const badBearerRes = await readinessGET(
    new Request("http://localhost:3000/api/readiness", {
      headers: { Authorization: "Bearer invalid.jwt.token" },
    })
  );
  assert.equal(badBearerRes.status, 401);

  const badRes = await launchPOST(
    new Request("http://localhost:3000/api/nuvola/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nuvola_token: makeLaunchToken({}, "bad-secret") }),
    })
  );
  assert.equal(badRes.status, 401);
});

test("POST /api/nuvola/mcp enforces Bearer auth, returns tools/list, rejects missing scopes with 403, and executes all 3 tools", async () => {
  resetPromoStore();

  const unauthRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })
  );
  assert.equal(unauthRes.status, 401);

  // Non-object JSON body is rejected with HTTP 400 / JSON-RPC -32600.
  const arrayBodyRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${makeCallToken()}`,
      },
      body: JSON.stringify([1, 2, 3]),
    })
  );
  assert.equal(arrayBodyRes.status, 400);
  assert.equal((await arrayBodyRes.json()).error.code, -32600);

  // Non-plain-object params.arguments is rejected with HTTP 400 / JSON-RPC -32602.
  const badArgsRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${makeCallToken()}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 9,
        method: "tools/call",
        params: { name: "get_promo_readiness", arguments: ["not", "an", "object"] },
      }),
    })
  );
  assert.equal(badArgsRes.status, 400);
  assert.equal((await badArgsRes.json()).error.code, -32602);

  const fullCallToken = makeCallToken();

  const initRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fullCallToken}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "initialize" }),
    })
  );
  assert.equal(initRes.status, 200);
  const initData = await initRes.json();
  assert.equal(initData.result.serverInfo.name, "nuvola-promo-prep");

  const listRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fullCallToken}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
    })
  );
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  const toolNames = listData.result.tools.map((t) => t.name);
  assert.deepEqual(toolNames, [
    "get_promo_readiness",
    "generate_mock_quiz",
    "record_exam_attempt",
  ]);

  const readOnlyToken = makeCallToken({ granted_scopes: ["courses.read"] });
  const forbiddenRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${readOnlyToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "record_exam_attempt",
          arguments: { rank_track: "sergeant", score_percent: 90 },
        },
      }),
    })
  );
  assert.equal(forbiddenRes.status, 403);
  const forbiddenData = await forbiddenRes.json();
  assert.equal(forbiddenData.error.code, -32003);

  const missingMembersRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${readOnlyToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "get_promo_readiness", arguments: { rank_track: "detective" } },
      }),
    })
  );
  assert.equal(missingMembersRes.status, 403);

  const quizRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${readOnlyToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: {
          name: "generate_mock_quiz",
          arguments: { rank_track: "detective", count: 3 },
        },
      }),
    })
  );
  assert.equal(quizRes.status, 200);
  const quizData = await quizRes.json();
  assert.equal(quizData.result.structuredContent.questionCount, 3);
  assert.equal(quizData.result.structuredContent.rankTrack, "detective");

  const readyRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fullCallToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "get_promo_readiness", arguments: { rank_track: "sergeant" } },
      }),
    })
  );
  assert.equal(readyRes.status, 200);
  const readyData = await readyRes.json();
  assert.equal(readyData.result.structuredContent.domains.length, 5);

  const recordRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fullCallToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: {
          name: "record_exam_attempt",
          arguments: {
            rank_track: "sergeant",
            score_percent: 94,
            correct_count: 19,
            total_count: 20,
            domain_scores: { code_of_criminal_procedure: 95 },
          },
        },
      }),
    })
  );
  assert.equal(recordRes.status, 200);
  const recordData = await recordRes.json();
  assert.equal(recordData.result.structuredContent.attempt.scorePercent, 94);
  assert.equal(recordData.result.structuredContent.receipt.hash.length, 64);
});

test("Cross-agency isolation: Agency A ('agency-alpha') vs Agency B ('agency-beta') via cookies and Bearer tokens", async () => {
  resetPromoStore();

  // Mint signed session cookies for Agency A (corporation_id) and Agency B (academy_id)
  const launchAlphaRes = await launchPOST(
    new Request("http://localhost:3000/api/nuvola/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nuvola_token: makeLaunchToken({
          corporation_id: "agency-alpha",
          corporation_name: "Alpha Police Academy",
          user_id: 9001,
          user_name: "Sgt. Alpha",
        }),
      }),
    })
  );
  assert.equal(launchAlphaRes.status, 200);
  const alphaCookie = extractCookiePair(launchAlphaRes, NUVOLA_SESSION_COOKIE).pair;

  const launchBetaRes = await launchPOST(
    new Request("http://localhost:3000/api/nuvola/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nuvola_token: makeLaunchToken({
          corporation_id: undefined,
          academy_id: "agency-beta",
          corporation_name: "Beta Sheriff Academy",
          user_id: 9001, // Even identical user_id across different orgs must never collide!
          user_name: "Sgt. Beta",
        }),
      }),
    })
  );
  assert.equal(launchBetaRes.status, 200);
  const betaCookie = extractCookiePair(launchBetaRes, NUVOLA_SESSION_COOKIE).pair;

  // Agency A creates a governance approval and records an oral-board drill + MCP exam attempt
  const createGovAlpha = await governancePOST(
    new Request("http://localhost:3000/api/governance", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alphaCookie },
      body: JSON.stringify({
        operation: "create",
        actionType: "agency_readiness_digest",
        title: "Alpha Confidential Cohort Digest",
        summary: "Alpha-only readiness report.",
      }),
    })
  );
  assert.equal(createGovAlpha.status, 201);

  const alphaCallToken = makeCallToken({
    corporation_id: "agency-alpha",
    user_id: 9001,
  });
  const betaCallToken = makeCallToken({
    corporation_id: undefined,
    academy_id: "agency-beta",
    user_id: 9001,
  });

  const mcpRecordAlpha = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${alphaCallToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 101,
        method: "tools/call",
        params: {
          name: "record_exam_attempt",
          arguments: { rank_track: "sergeant", score_percent: 99 },
        },
      }),
    })
  );
  assert.equal(mcpRecordAlpha.status, 200);

  // Verify Agency A sees its attempt and governance item (even if query tries ?agencyId=agency-beta!)
  const alphaReadinessRes = await readinessGET(
    new Request("http://localhost:3000/api/readiness?agencyId=agency-beta", {
      headers: { Cookie: alphaCookie },
    })
  );
  const alphaState = await alphaReadinessRes.json();
  assert.equal(alphaState.mode, "authenticated");
  assert.equal(alphaState.readiness.totalAttempts, 1);
  assert.equal(alphaState.governance.approvals.length, 1);
  assert.equal(alphaState.governance.approvals[0].title, "Alpha Confidential Cohort Digest");

  // Verify Agency B sees ZERO of Agency A's attempts, approvals, or receipts via UI cookie AND MCP!
  const betaReadinessRes = await readinessGET(
    new Request("http://localhost:3000/api/readiness?corporation_id=agency-alpha", {
      headers: { Cookie: betaCookie },
    })
  );
  const betaState = await betaReadinessRes.json();
  assert.equal(betaState.mode, "authenticated");
  assert.equal(betaState.readiness.totalAttempts, 0);
  assert.equal(betaState.governance.approvals.length, 0);
  assert.equal(betaState.governance.receipts.length, 0);

  const betaMcpRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${betaCallToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 102,
        method: "tools/call",
        params: { name: "get_promo_readiness", arguments: { rank_track: "sergeant" } },
      }),
    })
  );
  const betaMcpData = await betaMcpRes.json();
  assert.equal(betaMcpData.result.structuredContent.totalAttempts, 0);
});

test("Isolated per-session public sandbox: Visitor 1 vs Visitor 2 get distinct nuvola_sandbox_sid cookies and never leak", async () => {
  resetPromoStore();

  // Visitor 1 initial request without auth
  const v1InitRes = await readinessGET(
    new Request("http://localhost:3000/api/readiness?agencyId=agency-alpha")
  );
  assert.equal(v1InitRes.status, 200);
  const v1CookieInfo = extractCookiePair(v1InitRes, NUVOLA_SANDBOX_COOKIE);
  assert.match(v1CookieInfo.rawSetCookie, /HttpOnly/i);
  assert.match(v1CookieInfo.rawSetCookie, /SameSite=Lax/i);
  assert.match(v1CookieInfo.rawSetCookie, /Secure/i);
  assert.match(v1CookieInfo.rawSetCookie, /Max-Age=7200/i);
  const v1InitData = await v1InitRes.json();
  assert.equal(v1InitData.mode, "sandbox");

  // Visitor 2 initial request without auth gets a distinct nuvola_sandbox_sid
  const v2InitRes = await readinessGET(new Request("http://localhost:3000/api/readiness"));
  assert.equal(v2InitRes.status, 200);
  const v2CookieInfo = extractCookiePair(v2InitRes, NUVOLA_SANDBOX_COOKIE);
  assert.notEqual(v1CookieInfo.pair, v2CookieInfo.pair);

  // Visitor 1 grades a quiz, saves an oral-board drill with supervisor review, and queues a governance item
  const genRes = await quizGeneratePOST(
    new Request("http://localhost:3000/api/quizzes/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: v1CookieInfo.pair },
      body: JSON.stringify({ rankTrack: "sergeant", count: 3 }),
    })
  );
  assert.equal(genRes.status, 200);
  const genData = await genRes.json();
  assert.equal(genData.mode, "sandbox");
  assert.equal("correctIndex" in genData.quiz.questions[0], false);

  const answerPayload = genData.quiz.questions.map((q, idx) => {
    const fullQ = PROMO_QUESTIONS.find((item) => item.id === q.id);
    return {
      questionId: q.id,
      selectedIndex: idx < 2 ? fullQ.correctIndex : (fullQ.correctIndex + 1) % 4,
    };
  });

  const gradeRes = await quizGradePOST(
    new Request("http://localhost:3000/api/quizzes/grade", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: v1CookieInfo.pair },
      body: JSON.stringify({
        rankTrack: "sergeant",
        answers: answerPayload,
        elapsedSeconds: 185,
      }),
    })
  );
  assert.equal(gradeRes.status, 200);
  const gradeData = await gradeRes.json();
  assert.equal(gradeData.mode, "sandbox");
  assert.equal(gradeData.grade.correctCount, 2);
  assert.equal(gradeData.grade.coachingSource, "deterministic_fallback");

  const obListRes = await oralBoardGET(
    new Request("http://localhost:3000/api/oral-board?rankTrack=sergeant", {
      headers: { Cookie: v1CookieInfo.pair },
    })
  );
  const obListData = await obListRes.json();
  const firstScenario = obListData.scenarios[0];

  const obSaveRes = await oralBoardPOST(
    new Request("http://localhost:3000/api/oral-board", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: v1CookieInfo.pair },
      body: JSON.stringify({
        scenarioId: firstScenario.id,
        checkedRubricIds: firstScenario.rubric.slice(0, 4).map((r) => r.id),
        selfNotes: "Visitor 1 private oral-board notes",
        requestSupervisorReview: true,
      }),
    })
  );
  assert.equal(obSaveRes.status, 200);
  const obSaveData = await obSaveRes.json();
  assert.ok(obSaveData.approvalCreated);

  // Visitor 2 checks governance & readiness -> untouched seed state (2 recentAttempts, 3 seeded approvals)!
  const v2AfterRes = await readinessGET(
    new Request("http://localhost:3000/api/readiness", {
      headers: { Cookie: v2CookieInfo.pair },
    })
  );
  const v2AfterData = await v2AfterRes.json();
  assert.equal(v2AfterData.readiness.totalAttempts, 2);
  assert.equal(v2AfterData.governance.approvals.length, 3);
  const v2GovRes = await governanceGET(
    new Request("http://localhost:3000/api/governance", {
      headers: { Cookie: v2CookieInfo.pair },
    })
  );
  const v2GovData = await v2GovRes.json();
  assert.equal(v2GovData.mode, "sandbox");
  assert.equal(v2GovData.approvals.length, 3);
});

test("Bounded LRU+TTL eviction, (initial_draft, final_output) preference pairs, episode emission, and Qwen4 fallback", async () => {
  resetPromoStore();
  clearEmittedEpisodes();

  // 1. Bounded 250-session LRU + 2h TTL eviction
  const partitionStore = getPromoPartitionStore();
  const baseNow = 1_700_000_000_000;
  for (let i = 1; i <= SANDBOX_MAX_SESSIONS; i += 1) {
    partitionStore.get(`sandbox:visitor-${i}`, baseNow + i);
  }
  assert.equal(partitionStore.sandboxes.size(baseNow + 500), SANDBOX_MAX_SESSIONS);

  // Touch visitor-1 so visitor-2 becomes LRU head
  partitionStore.get("sandbox:visitor-1", baseNow + 1000);
  partitionStore.get("sandbox:visitor-251", baseNow + 1001);

  assert.equal(partitionStore.sandboxes.size(baseNow + 1002), SANDBOX_MAX_SESSIONS);
  assert.equal(partitionStore.sandboxes.has("sandbox:visitor-1", baseNow + 1002), true);
  assert.equal(
    partitionStore.sandboxes.has("sandbox:visitor-2", baseNow + 1002),
    false,
    "Least-recently-used sandbox session must be evicted when capacity 250 is exceeded"
  );

  // Advance past 2h TTL -> all previous sessions expire cleanly
  assert.equal(partitionStore.sandboxes.size(baseNow + 1002 + SANDBOX_TTL_MS + 1), 0);

  // 2. Authenticated preference pair preservation (wasEdited: false vs wasEdited: true) + Organism episode POST
  const launchRes = await launchPOST(
    new Request("http://localhost:3000/api/nuvola/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nuvola_token: makeLaunchToken({
          corporation_id: "agency-episodes",
          corporation_name: "Episode Verification Academy",
          user_id: 777,
          user_name: "Capt. Morales",
        }),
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
        method: init?.method,
        body: JSON.parse(String(init?.body)),
      });
      return new Response(JSON.stringify({ ok: true }), { status: 201 });
    }
    if (url.includes("/api/v1/apps/procedures")) {
      return new Response(
        JSON.stringify({
          procedures: [
            {
              procedure_key: "proc_tx_promo_v1",
              instructions: "Cite Texas CCP Art. 18.01(c) on warrant remediation briefs.",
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
                content: "Qwen4 refined statutory readiness brief citing CCP Art. 18.01(c).",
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
    // Create 2 governance items (exercises Qwen4 procedure-injected drafting too!)
    const c1Res = await governancePOST(
      new Request("http://localhost:3000/api/governance", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: authCookie },
        body: JSON.stringify({
          operation: "create",
          actionType: "agency_readiness_digest",
          title: "Brief Unedited",
          summary: "Original summary 1",
        }),
      })
    );
    const c1 = await c1Res.json();
    assert.equal(c1.approval.initialDraftDigest.length, 64);
    assert.deepEqual(c1.approval.citedProcedures, ["proc_tx_promo_v1"]);

    const c2Res = await governancePOST(
      new Request("http://localhost:3000/api/governance", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: authCookie },
        body: JSON.stringify({
          operation: "create",
          actionType: "remediation_assignment",
          title: "Brief To Be Edited",
          summary: "Original summary 2",
        }),
      })
    );
    const c2 = await c2Res.json();

    // Approve Item 1 with unchanged editedPayload -> wasEdited must be false
    const r1Res = await governancePOST(
      new Request("http://localhost:3000/api/governance", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: authCookie },
        body: JSON.stringify({
          operation: "resolve",
          id: c1.approval.id,
          decision: "approved",
          editedPayload: structuredClone(c1.approval.initialDraft),
          rationale: "Approved as drafted",
        }),
      })
    );
    const r1 = await r1Res.json();
    assert.equal(r1.approval.wasEdited, false);
    assert.deepEqual(r1.approval.initialDraft, r1.approval.finalOutput);
    assert.equal(r1.receipt.hash.length, 64);

    // Approve Item 2 with modified editedPayload -> wasEdited must be true, initialDraft preserved!
    const r2Res = await governancePOST(
      new Request("http://localhost:3000/api/governance", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: authCookie },
        body: JSON.stringify({
          operation: "resolve",
          id: c2.approval.id,
          decision: "approved",
          editedPayload: {
            title: "Brief Edited By Captain",
            summary: "Added mandatory 14-day CCP Art. 18.01 completion deadline.",
          },
          rationale: "Tightened deadline for Sergeant cohort",
        }),
      })
    );
    const r2 = await r2Res.json();
    assert.equal(r2.approval.wasEdited, true);
    assert.equal(r2.approval.initialDraft.title, "Brief To Be Edited");
    assert.equal(r2.approval.finalOutput.title, "Brief Edited By Captain");
    assert.equal(
      r2.approval.finalOutput.summary,
      "Added mandatory 14-day CCP Art. 18.01 completion deadline."
    );

    // Verify emitted Organism episodes
    assert.equal(interceptedEpisodes.length, 2);
    assert.equal(getEmittedEpisodes().length >= 2, true);

    const epUnedited = interceptedEpisodes[0].body;
    assert.equal(epUnedited.app_slug, "nuvola-promo-prep");
    assert.equal(epUnedited.was_edited, false);
    assert.equal(epUnedited.decision, "approved");
    assert.equal(epUnedited.verified_outcome, "pass");
    assert.equal(epUnedited.receipt_hash, r1.receipt.hash);

    const epEdited = interceptedEpisodes[1].body;
    assert.equal(epEdited.app_slug, "nuvola-promo-prep");
    assert.equal(epEdited.was_edited, true);
    assert.equal(epEdited.initial_draft.title, "Brief To Be Edited");
    assert.equal(epEdited.final_output.title, "Brief Edited By Captain");
    assert.equal(epEdited.rationale, "Tightened deadline for Sergeant cohort");
    assert.equal(epEdited.verified_outcome, "pass");
    assert.deepEqual(epEdited.cited_procedures, ["proc_tx_promo_v1"]);
    assert.equal(epEdited.receipt_hash, r2.receipt.hash);

    // Also verify generateWithAmosQwen falls back deterministically when offline
    globalThis.fetch = async () => {
      throw new Error("Simulated network outage");
    };
    const fallbackRes = await generateWithAmosQwen({
      appSlug: "nuvola-promo-prep",
      taskFamily: "promo_quiz_coaching",
      mode: "authenticated",
      systemPrompt: "sys",
      userPrompt: "usr",
      fallback: () => "deterministic-statutory-fallback",
    });
    assert.equal(fallbackRes.source, "deterministic_fallback");
    assert.equal(fallbackRes.output, "deterministic-statutory-fallback");
  } finally {
    globalThis.fetch = originalFetch;
    if (prevPlatformUrl === undefined) {
      delete process.env.AMOS_PLATFORM_URL;
    } else {
      process.env.AMOS_PLATFORM_URL = prevPlatformUrl;
    }
  }
});

// --- ALB liveness probe (/up) and iframe-safe security headers ---
import { GET as upGet, HEAD as upHead } from "../src/app/up/route.ts";
import nextConfigDefault from "../next.config.ts";

test("/up GET returns 200 plain-text 'ok' with no-store caching", async () => {
  const res = await upGet();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(res.headers.get("content-type") ?? "", /text\/plain/i);
  assert.match(res.headers.get("content-type") ?? "", /charset=utf-8/i);
  assert.equal(await res.text(), "ok");
});

test("/up HEAD returns 200 with no-store caching and empty body", async () => {
  const res = await upHead();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(res.headers.get("content-type") ?? "", /text\/plain/i);
  assert.equal(await res.text(), "");
});

test("next.config.ts disables powered-by header and keeps standalone output", () => {
  assert.equal(nextConfigDefault.output, "standalone");
  assert.equal(nextConfigDefault.poweredByHeader, false);
});

test("next.config.ts security headers include iframe-safe CSP and avoid X-Frame-Options", async () => {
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
