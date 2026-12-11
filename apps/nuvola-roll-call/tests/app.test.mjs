import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

import { GET as healthGet } from "../src/app/api/health/route.ts";
import { GET as launchGet, POST as launchPost } from "../src/app/api/nuvola/launch/route.ts";
import { GET as sessionGet } from "../src/app/api/nuvola/session/route.ts";
import { POST as mcpPost } from "../src/app/api/nuvola/mcp/route.ts";
import { GET as briefingsGet, POST as briefingsPost } from "../src/app/api/briefings/route.ts";
import { POST as approvePost } from "../src/app/api/briefings/[id]/approve/route.ts";
import {
  GET as attendanceGet,
  POST as attendancePost,
} from "../src/app/api/briefings/attendance/route.ts";
import {
  NUVOLA_CALL_PURPOSE,
  NUVOLA_LAUNCH_PURPOSE,
  NUVOLA_SESSION_COOKIE,
  hasScopes,
  parseCookieHeader,
  signHs256Jwt,
  signNuvolaSessionToken,
  verifyNuvolaCallToken,
  verifyNuvolaLaunchToken,
  verifyNuvolaSessionToken,
} from "../src/lib/nuvola/token.ts";
import {
  BoundedSandboxStore,
  SANDBOX_COOKIE_NAME,
  SANDBOX_MAX_SESSIONS,
  flushPendingEpisodes,
  sha256Canonical,
} from "../src/lib/nuvola/runtime.ts";
import { resetRollCallStore } from "../src/lib/briefings/store.ts";

const TEST_SECRET = "test-nuvola-roll-call-signing-secret-2026";
const ROOT = resolve(import.meta.dirname, "..");

function makeLaunchClaims(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    purpose: NUVOLA_LAUNCH_PURPOSE,
    jti: "jti-launch-001",
    plugin_listing_id: 77,
    plugin_slug: "nuvola-roll-call",
    corporation_id: 101,
    corporation_name: "Classen Police Department",
    user_id: 5001,
    user_name: "Sgt. Elena Morales",
    user_email: "emorales@classenpd.gov",
    membership: "supervisor",
    access_source: "subscription",
    granted_scopes: ["courses.read", "members.read", "member_data.write"],
    iat: now,
    exp: now + 300,
    ...overrides,
  };
}

function makeLaunchToken(overrides = {}, secret = TEST_SECRET) {
  return signHs256Jwt(makeLaunchClaims(overrides), secret);
}

function makeSessionCookie(overrides = {}, secret = TEST_SECRET) {
  const token = signNuvolaSessionToken(makeLaunchClaims(overrides), secret);
  return `${NUVOLA_SESSION_COOKIE}=${encodeURIComponent(token)}`;
}

function makeCallToken(
  scopes = ["courses.read", "members.read", "member_data.write"],
  overrides = {},
  secret = TEST_SECRET
) {
  const now = Math.floor(Date.now() / 1000);
  return signHs256Jwt(
    {
      purpose: NUVOLA_CALL_PURPOSE,
      plugin_call_id: "call-9001",
      plugin_listing_id: 77,
      plugin_slug: "nuvola-roll-call",
      corporation_id: 101,
      user_id: 5001,
      membership: "supervisor",
      granted_scopes: scopes,
      iat: now,
      exp: now + 300,
      ...overrides,
    },
    secret
  );
}

function extractCookiePair(response) {
  const raw = response.headers.get("set-cookie") ?? "";
  return raw.split(";")[0];
}

beforeEach(() => {
  process.env.NUVOLA_PLUGIN_SIGNING_SECRET = TEST_SECRET;
  delete process.env.AMOS_PLATFORM_URL;
  delete process.env.AMOS_QWEN_BASE_URL;
  delete process.env.AMOS_PLATFORM_API_KEY;
  resetRollCallStore();
});

describe("Health & Agent-Readable Discovery Assets", () => {
  it("GET /api/health returns 200 with nuvola-roll-call metadata and mode exposure", async () => {
    const res = await healthGet();
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, "nuvola-roll-call");
    assert.equal(body.product_shape, "nuvola-addon");
    assert.equal(body.ecosystem, "nuvola");
    assert.equal(body.mode, "sandbox");
    assert.equal(body.tenant_isolation, "strict");

    const authHealth = await healthGet(
      new Request("http://localhost:3000/api/health", {
        headers: { cookie: makeSessionCookie({ corporation_id: 101 }) },
      })
    );
    assert.equal(authHealth.status, 200);
    const authHealthBody = await authHealth.json();
    assert.equal(authHealthBody.mode, "authenticated");
  });

  it("public/.well-known/agent.json, public/llms.txt, public/agent-context.md, amos.yaml & Dockerfile are valid", () => {
    const agentJsonPath = resolve(ROOT, "public/.well-known/agent.json");
    const llmsTxtPath = resolve(ROOT, "public/llms.txt");
    const contextMdPath = resolve(ROOT, "public/agent-context.md");
    const amosYamlPath = resolve(ROOT, "amos.yaml");
    const dockerfilePath = resolve(ROOT, "Dockerfile");

    assert.ok(existsSync(agentJsonPath), "agent.json must exist");
    assert.ok(existsSync(llmsTxtPath), "llms.txt must exist");
    assert.ok(existsSync(contextMdPath), "agent-context.md must exist");
    assert.ok(existsSync(amosYamlPath), "amos.yaml must exist");
    assert.ok(existsSync(dockerfilePath), "Dockerfile must exist");

    const card = JSON.parse(readFileSync(agentJsonPath, "utf8"));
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
    assert.equal(card.slug, "nuvola-roll-call");
    assert.equal(card.mcp_endpoint, "/api/nuvola/mcp");
    assert.equal(card.mcp_tools.length, 3);
    assert.equal(card.ecosystem_links.amos_labs, "https://amoslabs.com");
    assert.equal(card.ecosystem_links.amos_marketplace, "https://marketplace.amoslabs.com");
    assert.match(card.ecosystem_links.amos_whitepaper, /WHITEPAPER\.md/);

    const llms = readFileSync(llmsTxtPath, "utf8");
    assert.match(llms, /nuvola-roll-call/);
    assert.match(llms, /list_roll_call_briefings/);

    const ctx = readFileSync(contextMdPath, "utf8");
    assert.match(ctx, /NUVOLA_PLUGIN_SIGNING_SECRET/);
    assert.match(ctx, /generate_shift_briefing/);

    const amosYaml = readFileSync(amosYamlPath, "utf8");
    assert.match(amosYaml, /NUVOLA_PLUGIN_SIGNING_SECRET/);
    assert.match(amosYaml, /\/api\/health/);

    const dockerfile = readFileSync(dockerfilePath, "utf8");
    assert.match(dockerfile, /public\.ecr\.aws\/docker\/library\/node:20-alpine/);
    assert.doesNotMatch(dockerfile, /^FROM node:20-alpine/m);
  });
});

describe("Nuvola HS256 JWT Protocol & SSO Launch", () => {
  it("verifies valid launch & call tokens and enforces hasScopes", () => {
    const launch = verifyNuvolaLaunchToken(makeLaunchToken());
    assert.equal(launch.user_name, "Sgt. Elena Morales");
    assert.equal(launch.purpose, NUVOLA_LAUNCH_PURPOSE);

    const call = verifyNuvolaCallToken(makeCallToken(["courses.read"]));
    assert.equal(call.plugin_call_id, "call-9001");
    assert.equal(hasScopes(call.granted_scopes, ["courses.read"]), true);
    assert.equal(hasScopes(call.granted_scopes, ["courses.read", "member_data.write"]), false);
  });

  it("rejects bad signature, wrong purpose, and expired tokens", () => {
    const badSig = makeLaunchToken({}, "wrong-secret");
    assert.throws(() => verifyNuvolaLaunchToken(badSig), /Invalid JWT signature/);

    const wrongPurpose = makeCallToken();
    assert.throws(() => verifyNuvolaLaunchToken(wrongPurpose), /Invalid token purpose/);

    const expired = makeLaunchToken({ exp: Math.floor(Date.now() / 1000) - 3600 });
    assert.throws(() => verifyNuvolaLaunchToken(expired), /expired/);
  });

  it("exchanges HS256 launch token for httpOnly nuvola_addon_session cookie and hydrates /api/nuvola/session", async () => {
    const token = makeLaunchToken();
    const res = await launchGet(
      new Request(`http://localhost:3000/api/nuvola/launch?token=${encodeURIComponent(token)}`)
    );
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "http://localhost:3000/");

    const setCookie = res.headers.get("set-cookie") ?? "";
    assert.match(setCookie, new RegExp(`${NUVOLA_SESSION_COOKIE}=`));
    assert.match(setCookie, /HttpOnly/i);

    const cookiePair = setCookie.split(";")[0];
    const sessionRes = await sessionGet(
      new Request("http://localhost:3000/api/nuvola/session", {
        headers: { cookie: cookiePair },
      })
    );
    assert.equal(sessionRes.status, 200);
    const sessionBody = await sessionRes.json();
    assert.equal(sessionBody.authenticated, true);
    assert.equal(sessionBody.mode, "authenticated");
    assert.equal(sessionBody.supervisor.corporation_name, "Classen Police Department");

    const postRes = await launchPost(
      new Request("http://localhost:3000/api/nuvola/launch", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ token }),
      })
    );
    assert.equal(postRes.status, 200);
    const postBody = await postRes.json();
    assert.equal(postBody.ok, true);
    assert.equal(postBody.mode, "authenticated");
  });
});

describe("Wave 3.1: Strict Cross-Agency Tenant Isolation (Agency 101 vs Agency 202)", () => {
  it("completely isolates briefings, attendance, approvals, and receipts between Agency A (101) and Agency B (202)", async () => {
    const cookieA = makeSessionCookie({
      corporation_id: 101,
      corporation_name: "Agency Alpha PD",
      user_id: 1001,
      user_name: "Sgt. Alpha",
    });
    const cookieB = makeSessionCookie({
      corporation_id: 202,
      corporation_name: "Agency Bravo Sheriff",
      user_id: 2002,
      user_name: "Lt. Bravo",
    });

    // Agency A creates a briefing (even attempting to spoof agencyId: "202" in body!)
    const createA = await briefingsPost(
      new Request("http://localhost:3000/api/briefings", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieA },
        body: JSON.stringify({
          topic: "use_of_force",
          focusArea: "Agency Alpha Confidential Tactical Containment",
          agencyId: "202",
          corporation_id: 202,
        }),
      })
    );
    assert.equal(createA.status, 201);
    const createdABody = await createA.json();
    assert.equal(createdABody.mode, "authenticated");
    assert.equal(createdABody.briefing.agencyId, "101");

    // Agency A records shift attendance
    const attA = await attendancePost(
      new Request("http://localhost:3000/api/briefings/attendance", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieA },
        body: JSON.stringify({
          briefingId: createdABody.briefing.id,
          badgeNumber: "101-88",
          officerName: "Ofc. Alpha One",
          shiftName: "Alpha Shift (0600-1400)",
          answers: [1, 1, 1],
        }),
      })
    );
    assert.equal(attA.status, 201);

    // Agency B queries /api/briefings -> MUST NOT see Agency A's briefing, attendance, or receipts!
    const listB = await briefingsGet(
      new Request("http://localhost:3000/api/briefings", {
        headers: { cookie: cookieB },
      })
    );
    assert.equal(listB.status, 200);
    const bodyB = await listB.json();
    assert.equal(bodyB.mode, "authenticated");
    assert.equal(
      bodyB.briefings.some((b) => b.id === createdABody.briefing.id),
      false,
      "Agency B must never see Agency A's created briefings"
    );
    assert.equal(
      bodyB.briefings.some((b) => b.focusArea?.includes("Agency Alpha") || b.title.includes("Agency Alpha")),
      false
    );
    assert.equal(bodyB.attendance.length, 0, "Agency B must have 0 attendance rows from Agency A");
    assert.equal(bodyB.receipts.length, 0, "Agency B must have 0 receipts from Agency A");

    // Agency B attempts to approve Agency A's briefing -> MUST fail 404
    const crossApprove = await approvePost(
      new Request(`http://localhost:3000/api/briefings/${createdABody.briefing.id}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieB },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: createdABody.briefing.id }) }
    );
    assert.equal(crossApprove.status, 404);

    // Also verify Bearer <nuvola:plugin:call> isolation between corp 101 and corp 202 on REST routes
    const bearerA = makeCallToken(["courses.read", "members.read", "member_data.write"], {
      corporation_id: 101,
    });
    const bearerB = makeCallToken(["courses.read", "members.read", "member_data.write"], {
      corporation_id: 202,
    });

    const bearerListA = await (
      await briefingsGet(
        new Request("http://localhost:3000/api/briefings", {
          headers: { authorization: `Bearer ${bearerA}` },
        })
      )
    ).json();
    assert.equal(
      bearerListA.briefings.some((b) => b.id === createdABody.briefing.id),
      true
    );

    const bearerListB = await (
      await briefingsGet(
        new Request("http://localhost:3000/api/briefings", {
          headers: { authorization: `Bearer ${bearerB}` },
        })
      )
    ).json();
    assert.equal(
      bearerListB.briefings.some((b) => b.id === createdABody.briefing.id),
      false
    );
  });

  it("fails closed with 401 when Authorization: Bearer header is invalid or expired on REST routes", async () => {
    const invalidBearerRes = await briefingsGet(
      new Request("http://localhost:3000/api/briefings", {
        headers: { authorization: "Bearer tampered.invalid.jwt" },
      })
    );
    assert.equal(invalidBearerRes.status, 401);

    const expiredToken = makeCallToken(["courses.read"], {
      exp: Math.floor(Date.now() / 1000) - 3600,
    });
    const expiredRes = await briefingsPost(
      new Request("http://localhost:3000/api/briefings", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${expiredToken}`,
        },
        body: JSON.stringify({ topic: "use_of_force", focusArea: "Should Fail Closed" }),
      })
    );
    assert.equal(expiredRes.status, 401);
  });
});

describe("Wave 3.2: Isolated Per-Session Public Sandbox & Bounded LRU Store", () => {
  it("assigns distinct HttpOnly; SameSite=Lax; Secure nuvola_sandbox_sid cookies and isolates Visitor 1 from Visitor 2 and real agencies", async () => {
    // Visitor 1 creates a briefing without auth
    const v1Create = await briefingsPost(
      new Request("http://localhost:3000/api/briefings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          topic: "search_seizure",
          focusArea: "Visitor One Private Sandbox Drill",
        }),
      })
    );
    assert.equal(v1Create.status, 201);
    const v1SetCookie = v1Create.headers.get("set-cookie") ?? "";
    assert.match(v1SetCookie, new RegExp(`^${SANDBOX_COOKIE_NAME}=`));
    assert.match(v1SetCookie, /HttpOnly/i);
    assert.match(v1SetCookie, /SameSite=Lax/i);
    assert.match(v1SetCookie, /Secure/i);
    assert.match(v1SetCookie, /Max-Age=7200/i);
    const v1Cookie = extractCookiePair(v1Create);
    const v1CreatedBody = await v1Create.json();
    assert.equal(v1CreatedBody.mode, "sandbox");

    // Visitor 2 arrives without auth -> gets a distinct nuvola_sandbox_sid and NEVER sees Visitor 1's mutation
    const v2List = await briefingsGet(new Request("http://localhost:3000/api/briefings"));
    assert.equal(v2List.status, 200);
    const v2SetCookie = v2List.headers.get("set-cookie") ?? "";
    assert.match(v2SetCookie, new RegExp(`^${SANDBOX_COOKIE_NAME}=`));
    assert.match(v2SetCookie, /HttpOnly/i);
    assert.match(v2SetCookie, /SameSite=Lax/i);
    assert.match(v2SetCookie, /Secure/i);
    const v2Cookie = extractCookiePair(v2List);
    assert.notEqual(v1Cookie, v2Cookie, "Visitor 1 and Visitor 2 must get distinct sandbox cookies");

    const v2Body = await v2List.json();
    assert.equal(v2Body.mode, "sandbox");
    assert.equal(
      v2Body.briefings.some((b) => b.id === v1CreatedBody.briefing.id),
      false,
      "Visitor 1 sandbox mutation must never leak to Visitor 2"
    );

    // Visitor 1 still sees their own mutation when sending their sandbox cookie
    const v1List = await briefingsGet(
      new Request("http://localhost:3000/api/briefings", {
        headers: { cookie: v1Cookie },
      })
    );
    const v1ListBody = await v1List.json();
    assert.equal(
      v1ListBody.briefings.some((b) => b.id === v1CreatedBody.briefing.id),
      true
    );

    // Real Agency 101 NEVER sees Visitor 1's sandbox mutation
    const agencyRes = await briefingsGet(
      new Request("http://localhost:3000/api/briefings", {
        headers: { cookie: makeSessionCookie({ corporation_id: 101 }) },
      })
    );
    const agencyBody = await agencyRes.json();
    assert.equal(agencyBody.mode, "authenticated");
    assert.equal(
      agencyBody.briefings.some((b) => b.id === v1CreatedBody.briefing.id),
      false,
      "Sandbox mutations must never leak to authenticated agencies"
    );
  });

  it("enforces bounded LRU capacity (250 max active sandbox sessions) and 2h TTL eviction", async () => {
    // Direct unit check of BoundedSandboxStore LRU + TTL eviction
    const miniStore = new BoundedSandboxStore(3, 1000);
    miniStore.getOrCreate("sandbox:s1", () => ({ name: "one" }), 100);
    miniStore.getOrCreate("sandbox:s2", () => ({ name: "two" }), 110);
    miniStore.getOrCreate("sandbox:s3", () => ({ name: "three" }), 120);
    // Touch s1 so s2 becomes least-recently-used
    miniStore.getOrCreate("sandbox:s1", () => ({ name: "replaced" }), 130);
    miniStore.getOrCreate("sandbox:s4", () => ({ name: "four" }), 140);

    assert.equal(miniStore.getSize(150), 3);
    assert.equal(miniStore.has("sandbox:s1", 150), true, "Touched s1 should survive LRU eviction");
    assert.equal(miniStore.has("sandbox:s2", 150), false, "Oldest untouched s2 must be LRU-evicted");
    assert.equal(miniStore.has("sandbox:s4", 150), true);
    // Advance past 1000ms TTL -> all expire
    assert.equal(miniStore.has("sandbox:s4", 2000), false, "Expired entries must be TTL-evicted");

    // End-to-end 250-cap check via actual HTTP route handlers
    const firstRes = await briefingsPost(
      new Request("http://localhost:3000/api/briefings", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: `${SANDBOX_COOKIE_NAME}=sid-oldest-0000` },
        body: JSON.stringify({ topic: "officer_wellness", focusArea: "Evictable Oldest Session" }),
      })
    );
    const oldestBriefingId = (await firstRes.json()).briefing.id;

    for (let i = 1; i <= SANDBOX_MAX_SESSIONS; i++) {
      const sid = `sid-fill-${String(i).padStart(4, "0")}`;
      await briefingsGet(
        new Request("http://localhost:3000/api/briefings", {
          headers: { cookie: `${SANDBOX_COOKIE_NAME}=${sid}` },
        })
      );
    }

    // Now sid-oldest-0000 was evicted after 250 newer sandbox sessions!
    const afterEvictRes = await briefingsGet(
      new Request("http://localhost:3000/api/briefings", {
        headers: { cookie: `${SANDBOX_COOKIE_NAME}=sid-oldest-0000` },
      })
    );
    const afterEvictBody = await afterEvictRes.json();
    assert.equal(
      afterEvictBody.briefings.some((b) => b.id === oldestBriefingId),
      false,
      "Evicted sandbox session must re-seed cleanly from demo fixture"
    );
  });
});

describe("Wave 3.3: Preference Pairs (initialDraft, finalOutput), Episode Emission & Qwen4 Fallback", () => {
  it("preserves initialDraft alongside finalOutput, computes wasEdited accurately, and emits organism episode to AMOS_PLATFORM_URL", async () => {
    const capturedEpisodes = [];
    const capturedQwenCalls = [];

    const mockServer = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const rawBody = Buffer.concat(chunks).toString("utf8");

      if (req.method === "GET" && req.url?.startsWith("/api/v1/apps/procedures")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            procedures: [
              {
                procedure_key: "proc_tcole_bwc_01",
                guidance: "Always require pre-contact BWC activation citation in talking points.",
                qualified: true,
              },
            ],
          })
        );
        return;
      }

      if (req.method === "POST" && req.url === "/api/v1/intelligence/v1/chat/completions") {
        const parsedReq = JSON.parse(rawBody);
        capturedQwenCalls.push(parsedReq);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    title: "Qwen4 Drafted: Felony Traffic Stop Containment",
                    summary: "AI-drafted 5-minute tactical roll-call briefing.",
                    talkingPoints: [
                      "Activate BWC prior to initiating high-risk felony stop commands.",
                      "Establish single primary voice from driver-side cover.",
                    ],
                    statutoryCitations: ["Tex. Occ. Code § 1701.655", "Terry v. Ohio, 392 U.S. 1"],
                    supervisorPrompt: "60-sec drill: assign primary command and lethal/less-lethal cover.",
                    fieldTakeaway: "Pre-contact BWC activation + one-voice felony stop commands.",
                  }),
                },
              },
            ],
          })
        );
        return;
      }

      if (req.method === "POST" && req.url === "/api/v1/apps/episodes") {
        capturedEpisodes.push({
          headers: req.headers,
          body: JSON.parse(rawBody),
        });
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise((resolveListen) => mockServer.listen(0, "127.0.0.1", resolveListen));
    const addr = mockServer.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    process.env.AMOS_PLATFORM_URL = baseUrl;
    process.env.AMOS_PLATFORM_API_KEY = "test-amos-api-key";

    try {
      const agencyCookie = makeSessionCookie({ corporation_id: 303, user_name: "Sgt. Chen" });

      // 1. Draft a briefing using Qwen4 + injected organism procedures
      const draftRes = await briefingsPost(
        new Request("http://localhost:3000/api/briefings", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: agencyCookie },
          body: JSON.stringify({
            topic: "de_escalation",
            focusArea: "Felony Traffic Stop Containment",
          }),
        })
      );
      assert.equal(draftRes.status, 201);
      const draftData = await draftRes.json();
      assert.equal(capturedQwenCalls.length, 1);
      assert.equal(capturedQwenCalls[0].model, "qwen4-35b-a3b-q6-128k");
      assert.match(capturedQwenCalls[0].messages[0].content, /proc_tcole_bwc_01/);
      assert.deepEqual(draftData.briefing.citedProcedures, ["proc_tcole_bwc_01"]);
      assert.equal(
        draftData.briefing.initialDraftDigest,
        sha256Canonical(draftData.briefing.initialDraft)
      );

      // 2. Approve WITH modified editedPayload -> wasEdited must be true, initialDraft preserved!
      const originalInitialTitle = draftData.briefing.initialDraft.title;
      const approveEditedRes = await approvePost(
        new Request(`http://localhost:3000/api/briefings/${draftData.briefing.id}/approve`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: agencyCookie },
          body: JSON.stringify({
            action: "approve",
            rationale: "Added local General Order 402.1 requirement.",
            editedPayload: {
              title: "Sergeant Approved: Felony Stop & GO 402.1 Containment",
              talkingPoints: [
                "Activate BWC prior to initiating high-risk felony stop commands.",
                "Establish single primary voice from driver-side cover.",
                "Notify dispatch for air/K-9 support under General Order 402.1.",
              ],
            },
          }),
        }),
        { params: Promise.resolve({ id: draftData.briefing.id }) }
      );
      assert.equal(approveEditedRes.status, 200);
      const editedBody = await approveEditedRes.json();
      assert.equal(editedBody.wasEdited, true);
      assert.equal(editedBody.preferencePair.wasEdited, true);
      assert.equal(editedBody.briefing.initialDraft.title, originalInitialTitle);
      assert.equal(
        editedBody.briefing.finalOutput.title,
        "Sergeant Approved: Felony Stop & GO 402.1 Containment"
      );
      assert.notEqual(
        editedBody.preferencePair.initialDraftDigest,
        editedBody.preferencePair.finalOutputDigest
      );
      assert.match(editedBody.receipt.receiptHash, /^[a-f0-9]{64}$/);

      await flushPendingEpisodes();
      assert.equal(capturedEpisodes.length, 1);
      const ep1 = capturedEpisodes[0].body;
      assert.equal(ep1.app_slug, "nuvola-roll-call");
      assert.equal(ep1.task_family, "roll_call_briefing");
      assert.equal(ep1.was_edited, true);
      assert.equal(ep1.decision, "approved");
      assert.equal(ep1.verified_outcome, "pass");
      assert.equal(ep1.initial_draft.title, originalInitialTitle);
      assert.equal(ep1.final_output.title, "Sergeant Approved: Felony Stop & GO 402.1 Containment");
      assert.deepEqual(ep1.cited_procedures, ["proc_tcole_bwc_01"]);
      assert.equal(ep1.receipt_hash, editedBody.receipt.receiptHash);

      // 3. Draft a second briefing when Qwen endpoint is offline -> deterministic fallback, then approve unchanged -> wasEdited: false!
      process.env.AMOS_QWEN_BASE_URL = "http://127.0.0.1:1"; // unreachable port -> immediate deterministic fallback
      const draft2Res = await briefingsPost(
        new Request("http://localhost:3000/api/briefings", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: agencyCookie },
          body: JSON.stringify({
            topic: "crisis_intervention",
            focusArea: "Offline Fallback CIT Verification",
          }),
        })
      );
      assert.equal(draft2Res.status, 201);
      const draft2Data = await draft2Res.json();
      assert.equal(draft2Data.briefing.draftingModel, "deterministic-fallback");

      // Approve passing identical editedPayload -> wasEdited must be false!
      const approveUnchangedRes = await approvePost(
        new Request(`http://localhost:3000/api/briefings/${draft2Data.briefing.id}/approve`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: agencyCookie },
          body: JSON.stringify({
            action: "approve",
            editedPayload: draft2Data.briefing.initialDraft,
          }),
        }),
        { params: Promise.resolve({ id: draft2Data.briefing.id }) }
      );
      assert.equal(approveUnchangedRes.status, 200);
      const unchangedBody = await approveUnchangedRes.json();
      assert.equal(unchangedBody.wasEdited, false);
      assert.equal(unchangedBody.preferencePair.wasEdited, false);

      await flushPendingEpisodes();
      assert.equal(capturedEpisodes.length, 2);
      assert.equal(capturedEpisodes[1].body.was_edited, false);
      assert.equal(capturedEpisodes[1].body.verified_outcome, "pass");
    } finally {
      await new Promise((resolveClose) => mockServer.close(resolveClose));
    }
  });
});

describe("Scoped & Tenant-Isolated Nuvola MCP Endpoint (/api/nuvola/mcp)", () => {
  async function callMcp(payload, token) {
    const headers = { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    return mcpPost(
      new Request("http://localhost:3000/api/nuvola/mcp", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      })
    );
  }

  it("returns 401 when Authorization Bearer token is missing or invalid", async () => {
    const res = await callMcp({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    assert.equal(res.status, 401);

    const wrongPurpose = await callMcp(
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      makeLaunchToken()
    );
    assert.equal(wrongPurpose.status, 401);
  });

  it("handles initialize and tools/list with valid call token", async () => {
    const token = makeCallToken();
    const initRes = await callMcp({ jsonrpc: "2.0", id: 1, method: "initialize" }, token);
    assert.equal(initRes.status, 200);
    const initBody = await initRes.json();
    assert.equal(initBody.result.serverInfo.name, "nuvola-roll-call");

    const listRes = await callMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" }, token);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    const names = listBody.result.tools.map((t) => t.name);
    assert.deepEqual(names, [
      "list_roll_call_briefings",
      "generate_shift_briefing",
      "record_shift_attendance",
    ]);
  });

  it("enforces 403 scope check when token lacks required scopes", async () => {
    const readOnlyToken = makeCallToken(["courses.read"]);
    const res = await callMcp(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "generate_shift_briefing",
          arguments: { topic: "use_of_force", focus_area: "Foot Pursuit Containment" },
        },
      },
      readOnlyToken
    );
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.error.code, -32003);
    assert.deepEqual(body.error.data.required_scopes, ["courses.read", "member_data.write"]);
  });

  it("executes MCP tools strictly isolated per corporation_id (101 vs 202)", async () => {
    const tokenCorp101 = makeCallToken(["courses.read", "members.read", "member_data.write"], {
      corporation_id: 101,
    });
    const tokenCorp202 = makeCallToken(["courses.read", "members.read", "member_data.write"], {
      corporation_id: 202,
    });

    // 1. list_roll_call_briefings for Corp 101
    const listRes = await callMcp(
      {
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: {
          name: "list_roll_call_briefings",
          arguments: { topic: "legislative_update" },
        },
      },
      tokenCorp101
    );
    assert.equal(listRes.status, 200);
    const listData = (await listRes.json()).result.structuredContent;
    assert.ok(listData.count >= 1);
    assert.equal(listData.corporation_id, "101");

    // 2. generate_shift_briefing in Corp 101
    const genRes = await callMcp(
      {
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: {
          name: "generate_shift_briefing",
          arguments: {
            topic: "search_seizure",
            focus_area: "Corp 101 Exclusive K-9 Odor Protocol",
            jurisdiction: "Texas / TCOLE",
          },
        },
      },
      tokenCorp101
    );
    assert.equal(genRes.status, 200);
    const genData = (await genRes.json()).result.structuredContent;
    assert.equal(genData.status, "pending_approval");
    assert.equal(genData.briefing.agencyId, "101");
    assert.match(genData.receipt.id, /^rcpt_gen_/);

    // Corp 202 listing via MCP MUST NOT see Corp 101's generated briefing
    const listCorp202Res = await callMcp(
      {
        jsonrpc: "2.0",
        id: 112,
        method: "tools/call",
        params: {
          name: "list_roll_call_briefings",
          arguments: { topic: "all", status: "all" },
        },
      },
      tokenCorp202
    );
    const listCorp202Data = (await listCorp202Res.json()).result.structuredContent;
    assert.equal(
      listCorp202Data.briefings.some((b) => b.id === genData.briefing.id),
      false,
      "Corp 202 MCP client must never see Corp 101's generated briefing"
    );

    // Corp 202 attempting record_shift_attendance on Corp 101's briefing MUST fail 404
    const crossAttRes = await callMcp(
      {
        jsonrpc: "2.0",
        id: 113,
        method: "tools/call",
        params: {
          name: "record_shift_attendance",
          arguments: {
            briefing_id: genData.briefing.id,
            badge_number: "9999",
            officer_name: "Ofc. Cross Tenant",
            answers: [1, 1, 1],
          },
        },
      },
      tokenCorp202
    );
    assert.equal(crossAttRes.status, 404);

    // 3. record_shift_attendance in Corp 101 succeeds
    const attRes = await callMcp(
      {
        jsonrpc: "2.0",
        id: 12,
        method: "tools/call",
        params: {
          name: "record_shift_attendance",
          arguments: {
            briefing_id: "rc-leg-2026-01",
            badge_number: "4899",
            officer_name: "Ofc. Riley Chen",
            shift_name: "Bravo Shift (1400-2200)",
            squad: "Sector 3 Patrol",
            answers: [1, 0, 1],
          },
        },
      },
      tokenCorp101
    );
    assert.equal(attRes.status, 200);
    const attData = (await attRes.json()).result.structuredContent;
    assert.equal(attData.attendance_record.quizScore, 3);
    assert.equal(attData.attendance_record.passed, true);
    assert.equal(attData.attendance_record.agencyId, "101");
    assert.match(attData.receipt.id, /^rcpt_att_/);
  });
});

describe("End-to-End Sandbox REST Workflow (Generate -> Approve -> Sign-Off -> Export)", () => {
  it("generates a briefing, approves it via Supervisor Queue, logs attendance, and exports CSV/Markdown within an isolated sandbox session", async () => {
    const createRes = await briefingsPost(
      new Request("http://localhost:3000/api/briefings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          topic: "de_escalation",
          focusArea: "Roadside Verbal Containment & BWC Discipline",
          jurisdiction: "Texas / TCOLE",
        }),
      })
    );
    assert.equal(createRes.status, 201);
    const sandboxCookie = extractCookiePair(createRes);
    assert.match(sandboxCookie, new RegExp(`^${SANDBOX_COOKIE_NAME}=`));
    const created = await createRes.json();
    assert.equal(created.mode, "sandbox");
    assert.equal(created.briefing.status, "pending_approval");

    const approveRes = await approvePost(
      new Request(`http://localhost:3000/api/briefings/${created.briefing.id}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: sandboxCookie },
        body: JSON.stringify({ action: "approve", reviewerName: "Sgt. Elena Morales" }),
      }),
      { params: Promise.resolve({ id: created.briefing.id }) }
    );
    assert.equal(approveRes.status, 200);
    const approved = await approveRes.json();
    assert.equal(approved.briefing.status, "approved");
    assert.equal(approved.wasEdited, false);
    assert.match(approved.receipt.id, /^rcpt_aprv_/);

    const signOffRes = await attendancePost(
      new Request("http://localhost:3000/api/briefings/attendance", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: sandboxCookie },
        body: JSON.stringify({
          briefingId: created.briefing.id,
          badgeNumber: "4771",
          officerName: "Ofc. Samira Patel",
          shiftName: "Alpha Shift (0600-1400)",
          squad: "North District",
          answers: [1, 1, 1],
        }),
      })
    );
    assert.equal(signOffRes.status, 201);
    const signOff = await signOffRes.json();
    assert.equal(signOff.record.quizScore, 3);
    assert.equal(signOff.record.passed, true);

    const csvRes = await attendanceGet(
      new Request(
        `http://localhost:3000/api/briefings/attendance?briefingId=${encodeURIComponent(
          created.briefing.id
        )}&format=csv`,
        { headers: { cookie: sandboxCookie } }
      )
    );
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get("content-type") ?? "", /text\/csv/);
    const csvText = await csvRes.text();
    assert.match(csvText, /Ofc\. Samira Patel/);
    assert.match(csvText, /4771/);

    const mdRes = await attendanceGet(
      new Request(
        `http://localhost:3000/api/briefings/attendance?briefingId=${encodeURIComponent(
          created.briefing.id
        )}&format=markdown`,
        { headers: { cookie: sandboxCookie } }
      )
    );
    assert.equal(mdRes.status, 200);
    const mdText = await mdRes.text();
    assert.match(mdText, /# Roll-Call Training Attendance Roster/);
    assert.match(mdText, /Ofc\. Samira Patel/);

    const listRes = await briefingsGet(
      new Request("http://localhost:3000/api/briefings", {
        headers: { cookie: sandboxCookie },
      })
    );
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(
      listBody.briefings.some((b) => b.id === created.briefing.id && b.status === "approved")
    );
  });
});

describe("Hardening: Approval Action Validation, CSV Formula Injection, Filename Sanitization & Token/Body Guards", () => {
  async function createSandboxBriefing() {
    const res = await briefingsPost(
      new Request("http://localhost:3000/api/briefings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topic: "crisis_intervention", focusArea: "Hardening suite focus" }),
      })
    );
    assert.equal(res.status, 201);
    return { cookie: extractCookiePair(res), body: await res.json() };
  }

  it("rejects unrecognized and non-string approval actions/decisions with HTTP 400", async () => {
    const { cookie, body: created } = await createSandboxBriefing();
    const id = created.briefing.id;

    for (const payload of [
      { action: "maybe" },
      // Prototype-chain keys must not resolve via plain-object lookups.
      { action: "constructor" },
      { action: "__proto__" },
      { action: "toString" },
      { decision: "hasOwnProperty" },
      { action: "reject", decision: "maybe" },
      { action: "approve", decision: "reject" },
      { decision: "abstain" },
      { action: 42 },
      { decision: true },
      { action: null },
      { noteOnly: "field present but no action/decision" },
    ]) {
      const res = await approvePost(
        new Request(`http://localhost:3000/api/briefings/${id}/approve`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify(payload),
        }),
        { params: Promise.resolve({ id }) }
      );
      assert.equal(res.status, 400, `expected 400 for payload ${JSON.stringify(payload)}`);
    }

    // Briefing must remain pending after the rejected attempts.
    const stillPending = await approvePost(
      new Request(`http://localhost:3000/api/briefings/${id}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ decision: "approved" }),
      }),
      { params: Promise.resolve({ id }) }
    );
    assert.equal(stillPending.status, 200);
    assert.equal((await stillPending.json()).briefing.status, "approved");
  });

  it("accepts deny/denied aliases as reject and defaults empty {} and empty bodies to approve", async () => {
    const { cookie, body: created } = await createSandboxBriefing();
    const denyRes = await approvePost(
      new Request(`http://localhost:3000/api/briefings/${created.briefing.id}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ action: "denied", reviewerName: "Lt. Hardening" }),
      }),
      { params: Promise.resolve({ id: created.briefing.id }) }
    );
    assert.equal(denyRes.status, 200);
    const denied = await denyRes.json();
    // Rejects are archived; the receipt records the rejected decision.
    assert.equal(denied.briefing.status, "archived");
    assert.equal(denied.receipt.action, "briefing.rejected");

    // Empty JSON object {} -> defaults to approve.
    const { cookie: cookie2, body: created2 } = await createSandboxBriefing();
    const emptyObjRes = await approvePost(
      new Request(`http://localhost:3000/api/briefings/${created2.briefing.id}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookie2 },
        body: "{}",
      }),
      { params: Promise.resolve({ id: created2.briefing.id }) }
    );
    assert.equal(emptyObjRes.status, 200);
    assert.equal((await emptyObjRes.json()).briefing.status, "approved");

    // Completely empty body (no content) -> defaults to approve.
    const { cookie: cookie3, body: created3 } = await createSandboxBriefing();
    const emptyBodyRes = await approvePost(
      new Request(`http://localhost:3000/api/briefings/${created3.briefing.id}/approve`, {
        method: "POST",
        headers: { cookie: cookie3 },
      }),
      { params: Promise.resolve({ id: created3.briefing.id }) }
    );
    assert.equal(emptyBodyRes.status, 200);
    assert.equal((await emptyBodyRes.json()).briefing.status, "approved");
  });

  it("rejects null, array, and scalar JSON bodies with HTTP 400", async () => {
    const { cookie, body: created } = await createSandboxBriefing();
    for (const raw of ["null", "[]", "[1,2]", '"approve"', "42"]) {
      const res = await approvePost(
        new Request(`http://localhost:3000/api/briefings/${created.briefing.id}/approve`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: raw,
        }),
        { params: Promise.resolve({ id: created.briefing.id }) }
      );
      assert.equal(res.status, 400, `expected 400 for body ${raw}`);
    }

    const createBad = await briefingsPost(
      new Request("http://localhost:3000/api/briefings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "null",
      })
    );
    assert.equal(createBad.status, 400);
    const createArr = await briefingsPost(
      new Request("http://localhost:3000/api/briefings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "[]",
      })
    );
    assert.equal(createArr.status, 400);

    const attBad = await attendancePost(
      new Request("http://localhost:3000/api/briefings/attendance", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: "null",
      })
    );
    assert.equal(attBad.status, 400);

    const mcpArr = await mcpPost(
      new Request("http://localhost:3000/api/nuvola/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "[1,2,3]",
      })
    );
    assert.equal(mcpArr.status, 400);
    const mcpArrBody = await mcpArr.json();
    assert.equal(mcpArrBody.error?.code ?? mcpArrBody.error, -32600);
  });

  it("neutralizes spreadsheet formula injection in exported CSV cells", async () => {
    const { cookie, body: created } = await createSandboxBriefing();
    const id = created.briefing.id;

    const signOff = await attendancePost(
      new Request("http://localhost:3000/api/briefings/attendance", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          briefingId: id,
          badgeNumber: "=1+1",
          officerName: "+cmd|' /C calc'!A0",
          shiftName: "  -2+3",
          squad: "@SUM(A1:A9)",
          answers: [1, 1, 1],
        }),
      })
    );
    assert.equal(signOff.status, 201);

    const csvRes = await attendanceGet(
      new Request(`http://localhost:3000/api/briefings/attendance?briefingId=${encodeURIComponent(id)}&format=csv`, {
        headers: { cookie },
      })
    );
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    const csvLines = csvText.trim().split("\n");
    const dataLine = csvLines[csvLines.length - 1];
    // Formula-trigger cells are prefixed with a single quote; cells containing
    // commas/quotes additionally get CSV quoting around the neutralized value.
    assert.ok(dataLine.includes("'=1+1"), `'= cell not neutralized: ${dataLine}`);
    assert.ok(
      dataLine.includes("'+cmd|'"),
      `formula cell not neutralized: ${dataLine}`
    );
    assert.ok(
      dataLine.includes("'-2+3") || dataLine.includes("'\"-2+3"),
      `trimmed-leading formula cell not neutralized: ${dataLine}`
    );
    assert.ok(dataLine.includes("'@SUM(A1:A9)"), `@ formula cell not neutralized: ${dataLine}`);
  });

  it("sanitizes briefingId in Content-Disposition filenames to safe characters", async () => {
    const res = await attendanceGet(
      new Request(
        "http://localhost:3000/api/briefings/attendance?briefingId=abc%22%3B%0d%0aX-Injected%3a%20yes&format=csv",
        { headers: { cookie: "x=1" } }
      )
    );
    assert.equal(res.status, 200);
    const cd = res.headers.get("content-disposition") ?? "";
    assert.match(
      cd,
      /^attachment; filename=roll-call-roster-abcX-Injectedyes\.csv$/,
      `unsafe filename header: ${cd}`
    );
    assert.ok(!cd.includes('"'), "no stray quotes in content-disposition");
    assert.ok(!cd.includes("\r") && !cd.includes("\n"), "no CRLF injection in content-disposition");

    // Fully unsafe briefingId collapses to the -all fallback name.
    const res2 = await attendanceGet(
      new Request("http://localhost:3000/api/briefings/attendance?briefingId=%22%0d%0a&format=markdown", {
        headers: { cookie: "x=1" },
      })
    );
    const cd2 = res2.headers.get("content-disposition") ?? "";
    assert.match(cd2, /^attachment; filename=roll-call-roster-all\.md$/, `fallback filename header: ${cd2}`);
  });

  it("rejects launch/call/session tokens minted for a different plugin_slug", async () => {
    assert.throws(
      () => verifyNuvolaLaunchToken(makeLaunchToken({ plugin_slug: "other-plugin" }), TEST_SECRET),
      (err) => err.status === 401 && err.code === "INVALID_PLUGIN_SLUG"
    );
    assert.throws(
      () =>
        verifyNuvolaCallToken(
          makeCallToken(["courses.read"], { plugin_slug: "other-plugin" }),
          TEST_SECRET
        ),
      (err) => err.status === 401 && err.code === "INVALID_PLUGIN_SLUG"
    );
    assert.throws(
      () => verifyNuvolaSessionToken(makeLaunchToken({ plugin_slug: "" }), TEST_SECRET),
      (err) => err instanceof Error && err.name === "NuvolaAuthError" && err.status === 401
    );

    // Cross-plugin session cookie must be refused by the REST surface too.
    const foreignCookie = makeSessionCookie({ plugin_slug: "not-this-plugin" });
    const listRes = await briefingsGet(
      new Request("http://localhost:3000/api/briefings", { headers: { cookie: foreignCookie } })
    );
    assert.equal(listRes.status, 401);
  });

  it("does not throw URIError on malformed '%' cookie values", () => {
    assert.doesNotThrow(() => parseCookieHeader(`${NUVOLA_SESSION_COOKIE}=%zz; other=ok`, NUVOLA_SESSION_COOKIE));
    assert.equal(parseCookieHeader(`${NUVOLA_SESSION_COOKIE}=%zz`, NUVOLA_SESSION_COOKIE), null);
    assert.equal(parseCookieHeader("other=%zz", NUVOLA_SESSION_COOKIE), null);
    // Well-formed cookies still decode normally.
    const good = signNuvolaSessionToken(makeLaunchClaims(), TEST_SECRET);
    assert.equal(parseCookieHeader(`${NUVOLA_SESSION_COOKIE}=${encodeURIComponent(good)}`, NUVOLA_SESSION_COOKIE), good);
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
