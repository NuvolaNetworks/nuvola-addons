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
import { POST as quizGeneratePOST } from "../src/app/api/quizzes/generate/route.ts";
import { POST as quizGradePOST } from "../src/app/api/quizzes/grade/route.ts";
import { GET as oralBoardGET, POST as oralBoardPOST } from "../src/app/api/oral-board/route.ts";
import { GET as governanceGET, POST as governancePOST } from "../src/app/api/governance/route.ts";
import {
  NUVOLA_CALL_PURPOSE,
  NUVOLA_LAUNCH_PURPOSE,
  NUVOLA_SESSION_COOKIE,
  hasScopes,
  signHs256Jwt,
  verifyNuvolaCallToken,
  verifyNuvolaLaunchToken,
} from "../src/lib/nuvola/token.ts";
import { PROMO_QUESTIONS } from "../src/lib/promo/catalog.ts";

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

test("GET /api/health returns 200 with nuvola-promo-prep contract", async () => {
  const res = await healthGET();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, {
    ok: true,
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

  const llms = fs.readFileSync(llmsPath, "utf8");
  assert.ok(llms.includes("nuvola-promo-prep"));
  assert.ok(llms.includes("/api/nuvola/mcp"));

  const context = fs.readFileSync(contextPath, "utf8");
  assert.ok(context.includes("nuvola:plugin:launch"));
  assert.ok(context.includes("get_promo_readiness"));
});

test("HS256 JWT token utilities verify launch/call tokens and reject tampering, expiry, and wrong purpose", () => {
  const validLaunch = makeLaunchToken();
  const decodedLaunch = verifyNuvolaLaunchToken(validLaunch);
  assert.equal(decodedLaunch.user_name, "Ofc. Elena Ramirez");
  assert.equal(decodedLaunch.corporation_name, "Classen-Buck Regional Training Academy");

  const validCall = makeCallToken();
  const decodedCall = verifyNuvolaCallToken(validCall);
  assert.equal(decodedCall.plugin_call_id, "call-9901");

  // Wrong signature rejected
  const wrongSigToken = makeLaunchToken({}, "wrong-signing-secret");
  assert.throws(() => verifyNuvolaLaunchToken(wrongSigToken), /Invalid JWT signature/);

  // Expired token rejected
  const now = Math.floor(Date.now() / 1000);
  const expiredToken = makeLaunchToken({ iat: now - 1000, exp: now - 500 });
  assert.throws(() => verifyNuvolaLaunchToken(expiredToken), /expired/i);

  // Wrong purpose rejected (call token passed to launch verifier)
  assert.throws(() => verifyNuvolaLaunchToken(validCall), /Invalid token purpose/);

  // hasScopes helper
  assert.equal(hasScopes(["members.read", "courses.read"], ["courses.read"]), true);
  assert.equal(hasScopes(["courses.read"], ["courses.read", "member_data.write"]), false);
});

test("POST /api/nuvola/launch verifies HS256 launch JWT, sets HttpOnly session cookie, and GET /api/nuvola/session reads it", async () => {
  const token = makeLaunchToken();
  const req = new Request("http://localhost:3000/api/nuvola/launch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nuvola_token: token }),
  });

  const res = await launchPOST(req);
  assert.equal(res.status, 200);
  const setCookie = res.headers.get("set-cookie") || "";
  assert.ok(setCookie.includes(`${NUVOLA_SESSION_COOKIE}=`), "Must set nuvola_addon_session cookie");
  assert.ok(setCookie.includes("HttpOnly"), "Session cookie must be HttpOnly");

  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.session.user_name, "Ofc. Elena Ramirez");

  // Pass cookie into GET /api/nuvola/session
  const cookiePair = setCookie.split(";")[0];
  const sessionRes = await sessionGET(
    new Request("http://localhost:3000/api/nuvola/session", {
      headers: { cookie: cookiePair },
    })
  );
  assert.equal(sessionRes.status, 200);
  const sessionData = await sessionRes.json();
  assert.equal(sessionData.authenticated, true);
  assert.equal(sessionData.mode, "nuvola_sso");
  assert.equal(sessionData.session.corporation_name, "Classen-Buck Regional Training Academy");

  // Invalid token rejected with 401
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
  // 1. Missing auth header -> 401
  const unauthRes = await mcpPOST(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })
  );
  assert.equal(unauthRes.status, 401);

  const fullCallToken = makeCallToken();

  // 2. initialize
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

  // 3. tools/list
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

  // 4. Scope rejection -> 403 when calling record_exam_attempt without member_data.write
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

  // 5. Scope rejection -> 403 when calling get_promo_readiness without members.read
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

  // 6. Successful tools/call: generate_mock_quiz (needs only courses.read)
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

  // 7. Successful tools/call: get_promo_readiness & record_exam_attempt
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
  assert.ok(recordData.result.structuredContent.receipt.hash.length >= 16);
  assert.ok(recordData.result.structuredContent.next_study_focus.length > 10);
});

test("Quiz generate, quiz grading with statutory rationales, oral-board drill, and governance approvals work end-to-end", async () => {
  // Generate Sergeant quiz
  const genRes = await quizGeneratePOST(
    new Request("http://localhost:3000/api/quizzes/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rankTrack: "sergeant", count: 3 }),
    })
  );
  assert.equal(genRes.status, 200);
  const genData = await genRes.json();
  assert.equal(genData.ok, true);
  assert.equal(genData.quiz.questions.length, 3);
  assert.equal("correctIndex" in genData.quiz.questions[0], false, "Must not leak correctIndex before grading");

  // Grade answers (answer 2 right, 1 wrong)
  const answerPayload = genData.quiz.questions.map((q, idx) => {
    const fullQ = PROMO_QUESTIONS.find((item) => item.id === q.id);
    assert.ok(fullQ);
    return {
      questionId: q.id,
      selectedIndex: idx < 2 ? fullQ.correctIndex : (fullQ.correctIndex + 1) % 4,
    };
  });

  const gradeRes = await quizGradePOST(
    new Request("http://localhost:3000/api/quizzes/grade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rankTrack: "sergeant",
        answers: answerPayload,
        elapsedSeconds: 185,
      }),
    })
  );
  assert.equal(gradeRes.status, 200);
  const gradeData = await gradeRes.json();
  assert.equal(gradeData.ok, true);
  assert.equal(gradeData.grade.correctCount, 2);
  assert.equal(gradeData.grade.totalCount, 3);
  assert.equal(gradeData.grade.scorePercent, 67);
  assert.ok(gradeData.grade.results[0].rationale.length > 20);
  assert.ok(gradeData.grade.results[0].citation.length > 5);

  // Oral-board scenarios GET & POST
  const obListRes = await oralBoardGET(new Request("http://localhost:3000/api/oral-board?rankTrack=sergeant"));
  assert.equal(obListRes.status, 200);
  const obListData = await obListRes.json();
  assert.ok(obListData.scenarios.length >= 1);

  const firstScenario = obListData.scenarios[0];
  const obSaveRes = await oralBoardPOST(
    new Request("http://localhost:3000/api/oral-board", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scenarioId: firstScenario.id,
        checkedRubricIds: firstScenario.rubric.slice(0, 4).map((r) => r.id),
        selfNotes: "Established perimeter and verified Payton/CCP Art. 14.03 distinction.",
        requestSupervisorReview: true,
      }),
    })
  );
  assert.equal(obSaveRes.status, 200);
  const obSaveData = await obSaveRes.json();
  assert.equal(obSaveData.drill.scorePercent, 80);
  assert.ok(obSaveData.approvalCreated, "Should queue supervisor review in AMOS Governance Queue");

  // Governance approve newly queued item
  const resolveRes = await governancePOST(
    new Request("http://localhost:3000/api/governance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operation: "resolve",
        id: obSaveData.approvalCreated.id,
        decision: "approved",
      }),
    })
  );
  assert.equal(resolveRes.status, 200);
  const resolveData = await resolveRes.json();
  assert.equal(resolveData.approval.status, "approved");
  assert.ok(resolveData.receipt.hash.length >= 16);

  const govStateRes = await governanceGET();
  assert.equal(govStateRes.status, 200);
  const govState = await govStateRes.json();
  assert.ok(govState.receipts.length >= 3);
});
