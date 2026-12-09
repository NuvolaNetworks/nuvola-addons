import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const TEST_SECRET = "test-nuvola-signing-secret-2026-instructor-studio";
process.env.NUVOLA_PLUGIN_SIGNING_SECRET = TEST_SECRET;

import { GET as healthGet } from "../src/app/api/health/route.ts";
import { GET as demandGet } from "../src/app/api/demand/route.ts";
import {
  GET as draftsGet,
  POST as draftsPost,
  PATCH as draftsPatch,
} from "../src/app/api/drafts/route.ts";
import {
  GET as launchGet,
  POST as launchPost,
} from "../src/app/api/nuvola/launch/route.ts";
import { GET as sessionGet } from "../src/app/api/nuvola/session/route.ts";
import { POST as mcpPost } from "../src/app/api/nuvola/mcp/route.ts";
import { resetStore } from "../src/lib/domain/store.ts";
import {
  NUVOLA_CALL_PURPOSE,
  NUVOLA_LAUNCH_PURPOSE,
  NUVOLA_SESSION_COOKIE,
  NUVOLA_SESSION_PURPOSE,
  hasScopes,
  signNuvolaToken,
  verifyNuvolaCallToken,
  verifyNuvolaLaunchToken,
} from "../src/lib/nuvola/token.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

function makeJsonRequest(url, method, body, headers = {}) {
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function makeCallToken(scopes, extra = {}) {
  return signNuvolaToken(
    {
      purpose: NUVOLA_CALL_PURPOSE,
      academy_id: "classen-academy",
      academy_name: "Classen Law Enforcement Academy",
      user_name: "Sgt. Jordan Ramirez",
      user_email: "j.ramirez@classenacademy.edu",
      scopes,
      ...extra,
    },
    { secret: TEST_SECRET, ttlSeconds: 300 }
  );
}

function makeLaunchToken(scopes = ["courses.read", "member_data.write"], extra = {}) {
  return signNuvolaToken(
    {
      purpose: NUVOLA_LAUNCH_PURPOSE,
      sub: "user-sme-42",
      academy_id: "classen-academy",
      academy_slug: "classen",
      academy_name: "Classen Law Enforcement Academy",
      agency_name: "Classen Regional Training Center",
      user_name: "Sgt. Jordan Ramirez",
      user_email: "j.ramirez@classenacademy.edu",
      role: "pool_instructor",
      pool_status: "active_pool_sme",
      scopes,
      ...extra,
    },
    { secret: TEST_SECRET, ttlSeconds: 300 }
  );
}

describe("nuvola-instructor-studio health & agent-readable discovery", () => {
  it("GET /api/health returns 200 ok with exact service metadata", async () => {
    const res = await healthGet();
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.service, "nuvola-instructor-studio");
    assert.equal(data.version, "1.0.0");
    assert.equal(data.product_shape, "hybrid");
    assert.equal(data.ecosystem, "nuvola");
  });

  it("public/.well-known/agent.json is valid JSON with required keys, MCP tools & ecosystem links", () => {
    const cardPath = path.join(ROOT, "public", ".well-known", "agent.json");
    assert.equal(fs.existsSync(cardPath), true, "agent.json must exist");
    const card = JSON.parse(fs.readFileSync(cardPath, "utf8"));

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
      assert.ok(card[key] !== undefined, `agent.json missing required key: ${key}`);
    }

    assert.equal(card.slug, "nuvola-instructor-studio");
    assert.equal(card.mcp_endpoint, "/api/nuvola/mcp");
    assert.equal(card.governance_rails.auto_publish_prohibited, true);
    assert.equal(card.ecosystem_links.amos_labs, "https://amoslabs.com");
    assert.equal(card.ecosystem_links.amos_marketplace, "https://marketplace.amoslabs.com");
    assert.match(card.ecosystem_links.amos_whitepaper, /WHITEPAPER\.md/);
    assert.equal(card.ecosystem_links.nuvola_addons, "https://classen.nuvolaacademy.com/addons");

    const toolNames = card.mcp_tools.map((t) => t.name);
    assert.deepEqual(toolNames, [
      "get_course_demand_radar",
      "scaffold_tcole_syllabus",
      "queue_course_submission",
    ]);
  });

  it("public/llms.txt, public/agent-context.md, README.md, amos.yaml, and Dockerfile exist & are complete", () => {
    const llms = fs.readFileSync(path.join(ROOT, "public", "llms.txt"), "utf8");
    const ctx = fs.readFileSync(path.join(ROOT, "public", "agent-context.md"), "utf8");
    const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
    const amosYaml = fs.readFileSync(path.join(ROOT, "amos.yaml"), "utf8");
    const dockerfile = fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf8");

    assert.match(llms, /nuvola-instructor-studio/);
    assert.match(llms, /get_course_demand_radar/);
    assert.match(ctx, /nuvola:plugin:launch/);
    assert.match(ctx, /queue_course_submission/);
    assert.match(readme, /nuvola-instructor-studio/);
    assert.match(amosYaml, /name:\s*nuvola-instructor-studio/);
    assert.match(amosYaml, /NUVOLA_PLUGIN_SIGNING_SECRET/);
    assert.match(dockerfile, /FROM public\.ecr\.aws\/docker\/library\/node:20-alpine/);
    assert.doesNotMatch(dockerfile, /^FROM node:20-alpine/m);
  });
});

describe("Nuvola HS256 JWT protocol & SSO launch cookie exchange", () => {
  it("verifies valid launch & call tokens, rejects wrong purpose, bad signature & expiry", () => {
    const launchJwt = makeLaunchToken();
    const okLaunch = verifyNuvolaLaunchToken(launchJwt, { secret: TEST_SECRET });
    assert.equal(okLaunch.ok, true);
    if (okLaunch.ok) {
      assert.equal(okLaunch.claims.purpose, NUVOLA_LAUNCH_PURPOSE);
      assert.equal(okLaunch.claims.academy_id, "classen-academy");
    }

    // Wrong purpose: using call token as launch token must fail
    const callJwt = makeCallToken(["courses.read"]);
    const wrongPurpose = verifyNuvolaLaunchToken(callJwt, { secret: TEST_SECRET });
    assert.equal(wrongPurpose.ok, false);
    if (!wrongPurpose.ok) {
      assert.equal(wrongPurpose.code, "purpose_mismatch");
    }

    // Wrong secret / bad signature
    const badSig = verifyNuvolaCallToken(callJwt, { secret: "wrong-secret" });
    assert.equal(badSig.ok, false);
    if (!badSig.ok) {
      assert.equal(badSig.code, "signature_invalid");
    }

    // Expired token
    const expiredJwt = signNuvolaToken(
      {
        purpose: NUVOLA_CALL_PURPOSE,
        academy_id: "classen-academy",
        scopes: ["courses.read"],
        exp: Math.floor(Date.now() / 1000) - 120,
      },
      { secret: TEST_SECRET }
    );
    const expired = verifyNuvolaCallToken(expiredJwt, { secret: TEST_SECRET });
    assert.equal(expired.ok, false);
    if (!expired.ok) {
      assert.equal(expired.code, "token_expired");
    }

    // Scope helper
    assert.equal(hasScopes(["courses.read", "member_data.write"], ["courses.read"]), true);
    assert.equal(hasScopes(["courses.read"], ["courses.read", "member_data.write"]), false);
    assert.equal(hasScopes(["*"], ["courses.read", "member_data.write"]), true);
    assert.equal(NUVOLA_SESSION_PURPOSE, "nuvola:addon:session");
  });

  it("GET & POST /api/nuvola/launch exchanges launch JWT for HttpOnly session cookie verified by /api/nuvola/session", async () => {
    const launchJwt = makeLaunchToken();

    // GET redirect launch flow
    const getRes = await launchGet(
      new Request(`http://localhost:3000/api/nuvola/launch?token=${encodeURIComponent(launchJwt)}`)
    );
    assert.equal(getRes.status, 302);
    assert.equal(getRes.headers.get("location"), "/?nuvola_launched=1");
    const cookieHeader = getRes.headers.get("set-cookie") ?? "";
    assert.match(cookieHeader, new RegExp(`${NUVOLA_SESSION_COOKIE}=`));
    assert.match(cookieHeader, /HttpOnly/i);

    // Extract cookie pair and verify with /api/nuvola/session
    const cookiePair = cookieHeader.split(";")[0];
    const sessRes = await sessionGet(
      new Request("http://localhost:3000/api/nuvola/session", {
        headers: { cookie: cookiePair },
      })
    );
    assert.equal(sessRes.status, 200);
    const sessData = await sessRes.json();
    assert.equal(sessData.session.authenticated, true);
    assert.equal(sessData.session.mode, "nuvola_sso");
    assert.equal(sessData.session.academyId, "classen-academy");
    assert.equal(sessData.session.instructorName, "Sgt. Jordan Ramirez");

    // POST JSON launch flow + invalid token rejection
    const postOk = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", { token: launchJwt })
    );
    assert.equal(postOk.status, 200);
    const postData = await postOk.json();
    assert.equal(postData.ok, true);
    assert.equal(postData.session.academyId, "classen-academy");

    const postBad = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", { token: "bad.jwt.token" })
    );
    assert.equal(postBad.status, 401);
  });
});

describe("Scoped MCP JSON-RPC 2.0 endpoint (/api/nuvola/mcp)", () => {
  beforeEach(() => {
    resetStore();
  });

  it("rejects missing or invalid Bearer tokens with 401", async () => {
    const noAuth = await mcpPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/mcp", "POST", {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
      })
    );
    assert.equal(noAuth.status, 401);

    // Passing a launch token instead of call token must fail with 401
    const wrongPurposeRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
        { Authorization: `Bearer ${makeLaunchToken()}` }
      )
    );
    assert.equal(wrongPurposeRes.status, 401);
  });

  it("supports initialize, tools/list, and get_course_demand_radar with courses.read scope", async () => {
    const readOnlyToken = makeCallToken(["courses.read"]);

    const initRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        { jsonrpc: "2.0", id: 1, method: "initialize" },
        { Authorization: `Bearer ${readOnlyToken}` }
      )
    );
    assert.equal(initRes.status, 200);
    const initJson = await initRes.json();
    assert.equal(initJson.result.serverInfo.name, "nuvola-instructor-studio");

    const listRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
        { Authorization: `Bearer ${readOnlyToken}` }
      )
    );
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    const names = listJson.result.tools.map((t) => t.name);
    assert.deepEqual(names, [
      "get_course_demand_radar",
      "scaffold_tcole_syllabus",
      "queue_course_submission",
    ]);

    const radarRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: {
            name: "get_course_demand_radar",
            arguments: { minDemandScore: 90 },
          },
        },
        { Authorization: `Bearer ${readOnlyToken}` }
      )
    );
    assert.equal(radarRes.status, 200);
    const radarJson = await radarRes.json();
    assert.ok(radarJson.result.structuredContent.count >= 3);
    assert.equal(radarJson.result.structuredContent.gaps[0].title, "Texas Legislative Update 2027");
  });

  it("enforces HTTP 403 scope guards when member_data.write is missing", async () => {
    const readOnlyToken = makeCallToken(["courses.read"]);

    const scaffoldDenied = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 10,
          method: "tools/call",
          params: {
            name: "scaffold_tcole_syllabus",
            arguments: { title: "Texas Legislative Update 2027", targetCeHours: 4 },
          },
        },
        { Authorization: `Bearer ${readOnlyToken}` }
      )
    );
    assert.equal(scaffoldDenied.status, 403);
    const deniedBody = await scaffoldDenied.json();
    assert.equal(deniedBody.error.code, -32003);
    assert.equal(deniedBody.error.data.code, "insufficient_scope");

    const queueDenied = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 11,
          method: "tools/call",
          params: {
            name: "queue_course_submission",
            arguments: { draftId: "draft-digital-evidence-2026" },
          },
        },
        { Authorization: `Bearer ${readOnlyToken}` }
      )
    );
    assert.equal(queueDenied.status, 403);
  });

  it("scaffolds a TCOLE syllabus & parks it in pending_approval (never auto-publishes)", async () => {
    const fullToken = makeCallToken(["courses.read", "member_data.write"]);

    const scaffoldRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 20,
          method: "tools/call",
          params: {
            name: "scaffold_tcole_syllabus",
            arguments: {
              demandId: "dem-tx-leg-2027",
              targetCeHours: 4,
              outlineNotes: "Focus on warrantless arrest changes and BWC reporting updates.",
            },
          },
        },
        { Authorization: `Bearer ${fullToken}` }
      )
    );
    assert.equal(scaffoldRes.status, 200);
    const scaffoldData = (await scaffoldRes.json()).result.structuredContent;
    assert.equal(scaffoldData.title, "Texas Legislative Update 2027");
    assert.equal(scaffoldData.targetCeHours, 4);
    assert.equal(scaffoldData.examBankCount, 10);
    assert.equal(scaffoldData.compliance.readyForSubmission, true);
    assert.equal(scaffoldData.status, "draft");

    // Queue course submission -> must park in pending_approval, NOT queued_for_nuvola_review
    const queueRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 21,
          method: "tools/call",
          params: {
            name: "queue_course_submission",
            arguments: {
              draftId: scaffoldData.draftId,
              notes: "Ready for SME review",
            },
          },
        },
        { Authorization: `Bearer ${fullToken}` }
      )
    );
    assert.equal(queueRes.status, 200);
    const queueData = (await queueRes.json()).result.structuredContent;
    assert.equal(queueData.status, "pending_approval");
    assert.equal(queueData.autoPublished, false);
    assert.equal(queueData.requiresHumanApproval, true);
  });
});

describe("Course Studio & Human Approval Queue REST APIs (/api/demand & /api/drafts)", () => {
  beforeEach(() => {
    resetStore();
  });

  it("builds a course from demand, enforces TCOLE checklist, and emits SHA-256 receipt upon explicit instructor approval", async () => {
    const demRes = await demandGet(new Request("http://localhost:3000/api/demand"));
    assert.equal(demRes.status, 200);
    const demData = await demRes.json();
    assert.ok(demData.gaps.length >= 5);

    // Build course from demand
    const postRes = await draftsPost(
      makeJsonRequest("http://localhost:3000/api/drafts", "POST", {
        demandId: "dem-peer-support-mhfa",
      })
    );
    assert.equal(postRes.status, 201);
    const created = (await postRes.json()).draft;
    assert.equal(created.title, "Peer Support & Mental Health First Aid");
    assert.equal(created.compliance.readyForSubmission, true);

    // Break compliance (too few minutes) -> park_for_approval must reject with 422
    const breakRes = await draftsPatch(
      makeJsonRequest("http://localhost:3000/api/drafts", "PATCH", {
        id: created.id,
        action: "update",
        modules: [{ ...created.modules[0], durationMinutes: 20 }],
      })
    );
    assert.equal(breakRes.status, 200);
    const brokenDraft = (await breakRes.json()).draft;
    assert.equal(brokenDraft.compliance.readyForSubmission, false);

    const blockedPark = await draftsPatch(
      makeJsonRequest("http://localhost:3000/api/drafts", "PATCH", {
        id: created.id,
        action: "park_for_approval",
      })
    );
    assert.equal(blockedPark.status, 422);

    // Restore compliant modules -> park -> explicit instructor approve_and_queue
    await draftsPatch(
      makeJsonRequest("http://localhost:3000/api/drafts", "PATCH", {
        id: created.id,
        action: "update",
        modules: created.modules,
      })
    );

    const parkedRes = await draftsPatch(
      makeJsonRequest("http://localhost:3000/api/drafts", "PATCH", {
        id: created.id,
        action: "park_for_approval",
        actorName: "Sgt. Jordan Ramirez",
      })
    );
    assert.equal(parkedRes.status, 200);
    assert.equal((await parkedRes.json()).draft.status, "pending_approval");

    const approveRes = await draftsPatch(
      makeJsonRequest("http://localhost:3000/api/drafts", "PATCH", {
        id: created.id,
        action: "approve_and_queue",
        actorName: "Sgt. Jordan Ramirez (TCOLE Master Peace Officer)",
        notes: "Verified TLEPN citations and confidentiality rules.",
      })
    );
    assert.equal(approveRes.status, 200);
    const approvedData = await approveRes.json();
    assert.equal(approvedData.draft.status, "queued_for_nuvola_review");
    assert.match(approvedData.receipt.nuvolaQueueRef, /^NUV-REV-/);
    assert.equal(approvedData.receipt.receiptHash.length, 24);

    // Verify receipts list includes newly emitted receipt
    const listRes = await draftsGet();
    const listData = await listRes.json();
    assert.ok(listData.receipts.some((r) => r.id === approvedData.receipt.id));
  });
});
