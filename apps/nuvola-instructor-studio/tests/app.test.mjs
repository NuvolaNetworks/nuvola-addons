import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";

const TEST_SECRET = "test-nuvola-signing-secret-2026-instructor-studio";
process.env.NUVOLA_PLUGIN_SIGNING_SECRET = TEST_SECRET;

import { GET as healthGet } from "../src/app/api/health/route.ts";
import { GET as demandGet, POST as demandPost } from "../src/app/api/demand/route.ts";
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
  BoundedSandboxStore,
  SANDBOX_COOKIE_NAME,
  SANDBOX_MAX_SESSIONS,
  flushPendingEpisodes,
  sha256Canonical,
} from "../src/lib/nuvola/runtime.ts";
import {
  NUVOLA_CALL_PURPOSE,
  NUVOLA_LAUNCH_PURPOSE,
  NUVOLA_SESSION_COOKIE,
  NUVOLA_SESSION_PURPOSE,
  createNuvolaSessionToken,
  hasScopes,
  parseCookieHeader,
  signNuvolaToken,
  verifyNuvolaCallToken,
  verifyNuvolaLaunchToken,
  verifyNuvolaSessionToken,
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

function makeCallToken(scopes = ["courses.read", "member_data.write"], extra = {}) {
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

function makeSessionCookie(extra = {}) {
  const launchJwt = makeLaunchToken(["courses.read", "member_data.write"], extra);
  const verified = verifyNuvolaLaunchToken(launchJwt, { secret: TEST_SECRET });
  if (!verified.ok) throw new Error(verified.error);
  const { token } = createNuvolaSessionToken(verified.claims, { secret: TEST_SECRET });
  return `${NUVOLA_SESSION_COOKIE}=${encodeURIComponent(token)}`;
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
  resetStore();
});

describe("nuvola-instructor-studio health & agent-readable discovery", () => {
  it("GET /api/health returns 200 ok with exact service metadata and runtime mode", async () => {
    const res = await healthGet();
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.service, "nuvola-instructor-studio");
    assert.equal(data.version, "1.0.0");
    assert.equal(data.product_shape, "hybrid");
    assert.equal(data.ecosystem, "nuvola");
    assert.equal(data.mode, "sandbox");
    assert.equal(data.tenant_isolation, "strict");

    const authHealth = await healthGet(
      new Request("http://localhost:3000/api/health", {
        headers: { cookie: makeSessionCookie({ corporation_id: 101 }) },
      })
    );
    assert.equal(authHealth.status, 200);
    assert.equal((await authHealth.json()).mode, "authenticated");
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

    const callJwt = makeCallToken(["courses.read"]);
    const wrongPurpose = verifyNuvolaLaunchToken(callJwt, { secret: TEST_SECRET });
    assert.equal(wrongPurpose.ok, false);
    if (!wrongPurpose.ok) {
      assert.equal(wrongPurpose.code, "purpose_mismatch");
    }

    const badSig = verifyNuvolaCallToken(callJwt, { secret: "wrong-secret" });
    assert.equal(badSig.ok, false);
    if (!badSig.ok) {
      assert.equal(badSig.code, "signature_invalid");
    }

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

    assert.equal(hasScopes(["courses.read", "member_data.write"], ["courses.read"]), true);
    assert.equal(hasScopes(["courses.read"], ["courses.read", "member_data.write"]), false);
    assert.equal(hasScopes(["*"], ["courses.read", "member_data.write"]), true);
    assert.equal(NUVOLA_SESSION_PURPOSE, "nuvola:addon:session");
  });

  it("verifyNuvolaSessionToken rejects cross-plugin session slugs and parseCookieHeader tolerates malformed encodings", () => {
    const foreignSession = signNuvolaToken(
      {
        purpose: NUVOLA_SESSION_PURPOSE,
        plugin_slug: "nuvola-audit-pack",
        academy_id: "classen-academy",
        user_name: "Sgt. Jordan Ramirez",
      },
      { secret: TEST_SECRET, ttlSeconds: 300 }
    );
    const rejected = verifyNuvolaSessionToken(foreignSession, { secret: TEST_SECRET });
    assert.equal(rejected.ok, false);
    if (!rejected.ok) {
      assert.equal(rejected.code, "plugin_slug_mismatch");
    }

    // parseCookieHeader must not throw on values with broken percent-encoding.
    assert.doesNotThrow(() =>
      parseCookieHeader("nuvola_addon_session=%E0%A4%A; other=ok")
    );
    // parseCookieHeader must not throw on values with broken percent-encoding
    // and must still expose the other cookies.
    assert.doesNotThrow(() =>
      parseCookieHeader("nuvola_addon_session=%E0%A4%A; other=ok")
    );
    const cookies = parseCookieHeader("nuvola_addon_session=%E0%A4%A; other=ok");
    assert.equal(cookies.other, "ok");
    // A malformed cookie must never surface a decoded value that differs from the raw input.
    assert.equal(cookies.nuvola_addon_session, "%E0%A4%A");
  });

  it("GET & POST /api/nuvola/launch exchanges launch JWT for HttpOnly session cookie verified by /api/nuvola/session", async () => {
    const launchJwt = makeLaunchToken();

    const getRes = await launchGet(
      new Request(`http://localhost:3000/api/nuvola/launch?token=${encodeURIComponent(launchJwt)}`)
    );
    assert.equal(getRes.status, 302);
    assert.equal(getRes.headers.get("location"), "/?nuvola_launched=1");
    const cookieHeader = getRes.headers.get("set-cookie") ?? "";
    assert.match(cookieHeader, new RegExp(`${NUVOLA_SESSION_COOKIE}=`));
    assert.match(cookieHeader, /HttpOnly/i);

    const cookiePair = cookieHeader.split(";")[0];
    const sessRes = await sessionGet(
      new Request("http://localhost:3000/api/nuvola/session", {
        headers: { cookie: cookiePair },
      })
    );
    assert.equal(sessRes.status, 200);
    const sessData = await sessRes.json();
    assert.equal(sessData.mode, "authenticated");
    assert.equal(sessData.session.authenticated, true);
    assert.equal(sessData.session.mode, "authenticated");
    assert.equal(sessData.session.academyId, "classen-academy");
    assert.equal(sessData.session.instructorName, "Sgt. Jordan Ramirez");

    const postOk = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", { token: launchJwt })
    );
    assert.equal(postOk.status, 200);
    const postData = await postOk.json();
    assert.equal(postData.ok, true);
    assert.equal(postData.mode, "authenticated");
    assert.equal(postData.session.academyId, "classen-academy");

    const postBad = await launchPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/launch", "POST", { token: "bad.jwt.token" })
    );
    assert.equal(postBad.status, 401);
  });
});

describe("Wave 3.1: Strict Cross-Agency Tenant Isolation (Agency 101 vs Agency 202)", () => {
  it("isolates course drafts, demand radar submissions, approvals, and receipts between Agency A (101) and Agency B (202)", async () => {
    const cookieA = makeSessionCookie({
      corporation_id: 101,
      academy_name: "Agency 101 Police Academy",
      user_name: "Capt. Alpha",
    });
    const cookieB = makeSessionCookie({
      corporation_id: 202,
      academy_name: "Agency 202 Sheriff Academy",
      user_name: "Capt. Bravo",
    });

    // Agency A submits a custom demand gap
    const demCreateA = await demandPost(
      makeJsonRequest(
        "http://localhost:3000/api/demand",
        "POST",
        {
          title: "Agency 101 Proprietary Drone Warrant Course",
          targetCeHours: 4,
          urgency: "critical",
        },
        { cookie: cookieA }
      )
    );
    assert.equal(demCreateA.status, 201);
    const demGapA = (await demCreateA.json()).gap;

    // Agency A creates a course draft (even attempting to spoof academyId: "202" in body!)
    const draftCreateA = await draftsPost(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "POST",
        {
          title: "Agency 101 Confidential Tactical Syllabus",
          targetCeHours: 2,
          academyId: "202",
          corporation_id: 202,
        },
        { cookie: cookieA }
      )
    );
    assert.equal(draftCreateA.status, 201);
    const draftABody = await draftCreateA.json();
    assert.equal(draftABody.mode, "authenticated");
    assert.equal(draftABody.draft.academyId, "101");

    // Agency A parks and approves the draft
    await draftsPatch(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "PATCH",
        { id: draftABody.draft.id, action: "park_for_approval" },
        { cookie: cookieA }
      )
    );
    const approveA = await draftsPatch(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "PATCH",
        { id: draftABody.draft.id, action: "approve_and_queue" },
        { cookie: cookieA }
      )
    );
    assert.equal(approveA.status, 200);

    // Agency B queries /api/demand and /api/drafts -> MUST NOT see Agency A's demand gap, draft, or receipt!
    const demB = await (
      await demandGet(
        new Request("http://localhost:3000/api/demand", { headers: { cookie: cookieB } })
      )
    ).json();
    assert.equal(demB.mode, "authenticated");
    assert.equal(
      demB.gaps.some((g) => g.id === demGapA.id),
      false,
      "Agency B must never see Agency A's custom demand radar submissions"
    );

    const draftsB = await (
      await draftsGet(
        new Request("http://localhost:3000/api/drafts", { headers: { cookie: cookieB } })
      )
    ).json();
    assert.equal(draftsB.mode, "authenticated");
    assert.equal(draftsB.drafts.length, 0, "Agency B must have 0 drafts from Agency A");
    assert.equal(draftsB.receipts.length, 0, "Agency B must have 0 receipts from Agency A");

    // Agency B attempting to mutate Agency A's draft MUST fail 404
    const crossPatch = await draftsPatch(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "PATCH",
        { id: draftABody.draft.id, action: "update", title: "Hijacked" },
        { cookie: cookieB }
      )
    );
    assert.equal(crossPatch.status, 404);

    // Also verify Bearer <nuvola:plugin:call> isolation between corp 101 and corp 202
    const bearerA = makeCallToken(["courses.read", "member_data.write"], { corporation_id: 101 });
    const bearerB = makeCallToken(["courses.read", "member_data.write"], { corporation_id: 202 });

    const bearerListA = await (
      await draftsGet(
        new Request("http://localhost:3000/api/drafts", {
          headers: { authorization: `Bearer ${bearerA}` },
        })
      )
    ).json();
    assert.equal(bearerListA.drafts.length, 1);

    const bearerListB = await (
      await draftsGet(
        new Request("http://localhost:3000/api/drafts", {
          headers: { authorization: `Bearer ${bearerB}` },
        })
      )
    ).json();
    assert.equal(bearerListB.drafts.length, 0);
  });

  it("fails closed with 401 when Authorization: Bearer header is invalid or expired on REST routes", async () => {
    const badRes = await draftsGet(
      new Request("http://localhost:3000/api/drafts", {
        headers: { authorization: "Bearer tampered.invalid.token" },
      })
    );
    assert.equal(badRes.status, 401);

    const expiredJwt = signNuvolaToken(
      {
        purpose: NUVOLA_CALL_PURPOSE,
        corporation_id: 101,
        scopes: ["courses.read"],
        exp: Math.floor(Date.now() / 1000) - 600,
      },
      { secret: TEST_SECRET }
    );
    const expRes = await demandGet(
      new Request("http://localhost:3000/api/demand", {
        headers: { authorization: `Bearer ${expiredJwt}` },
      })
    );
    assert.equal(expRes.status, 401);
  });
});

describe("Wave 3.2: Isolated Per-Session Public Sandbox & Bounded LRU Eviction", () => {
  it("assigns distinct HttpOnly; SameSite=Lax; Secure nuvola_sandbox_sid cookies and isolates Visitor 1 from Visitor 2 and real agencies", async () => {
    const v1Create = await draftsPost(
      makeJsonRequest("http://localhost:3000/api/drafts", "POST", {
        title: "Visitor 1 Private Sandbox Course",
        targetCeHours: 2,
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
    const v1Body = await v1Create.json();
    assert.equal(v1Body.mode, "sandbox");

    // Visitor 2 without auth gets a distinct cookie and NEVER sees Visitor 1's draft
    const v2List = await draftsGet(new Request("http://localhost:3000/api/drafts"));
    assert.equal(v2List.status, 200);
    const v2Cookie = extractCookiePair(v2List);
    assert.notEqual(v1Cookie, v2Cookie);
    const v2Body = await v2List.json();
    assert.equal(v2Body.mode, "sandbox");
    assert.equal(
      v2Body.drafts.some((d) => d.id === v1Body.draft.id),
      false,
      "Visitor 1 sandbox draft must never leak to Visitor 2"
    );

    // Visitor 1 sees their own draft when presenting v1Cookie
    const v1List = await (
      await draftsGet(
        new Request("http://localhost:3000/api/drafts", { headers: { cookie: v1Cookie } })
      )
    ).json();
    assert.equal(
      v1List.drafts.some((d) => d.id === v1Body.draft.id),
      true
    );

    // Real Agency 101 NEVER sees Visitor 1's sandbox draft
    const agencyList = await (
      await draftsGet(
        new Request("http://localhost:3000/api/drafts", {
          headers: { cookie: makeSessionCookie({ corporation_id: 101 }) },
        })
      )
    ).json();
    assert.equal(agencyList.mode, "authenticated");
    assert.equal(agencyList.drafts.length, 0);
  });

  it("enforces bounded LRU capacity (250 max active sandbox sessions) and 2h TTL eviction", async () => {
    const miniStore = new BoundedSandboxStore(3, 1000);
    miniStore.getOrCreate("sandbox:a", () => 1, 100);
    miniStore.getOrCreate("sandbox:b", () => 2, 110);
    miniStore.getOrCreate("sandbox:c", () => 3, 120);
    miniStore.getOrCreate("sandbox:a", () => 99, 130); // promote 'a'
    miniStore.getOrCreate("sandbox:d", () => 4, 140); // evicts 'b'

    assert.equal(miniStore.getSize(150), 3);
    assert.equal(miniStore.has("sandbox:a", 150), true);
    assert.equal(miniStore.has("sandbox:b", 150), false);
    assert.equal(miniStore.has("sandbox:d", 2500), false);

    // End-to-end 250-cap check via actual HTTP route handlers
    const oldestCreate = await draftsPost(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "POST",
        { title: "Oldest Evictable Sandbox Syllabus", targetCeHours: 2 },
        { cookie: `${SANDBOX_COOKIE_NAME}=sid-oldest-0000` }
      )
    );
    const oldestDraftId = (await oldestCreate.json()).draft.id;

    for (let i = 1; i <= SANDBOX_MAX_SESSIONS; i++) {
      const sid = `sid-fill-${String(i).padStart(4, "0")}`;
      await draftsGet(
        new Request("http://localhost:3000/api/drafts", {
          headers: { cookie: `${SANDBOX_COOKIE_NAME}=${sid}` },
        })
      );
    }

    const afterEvict = await (
      await draftsGet(
        new Request("http://localhost:3000/api/drafts", {
          headers: { cookie: `${SANDBOX_COOKIE_NAME}=sid-oldest-0000` },
        })
      )
    ).json();
    assert.equal(
      afterEvict.drafts.some((d) => d.id === oldestDraftId),
      false,
      "LRU-evicted sandbox session must re-seed cleanly from demo fixture"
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
                procedure_key: "proc_tcole_bloom_01",
                guidance: "Begin all TCOLE learning objectives with measurable Bloom verbs.",
                qualified: true,
              },
            ],
          })
        );
        return;
      }

      if (req.method === "POST" && req.url === "/api/v1/intelligence/v1/chat/completions") {
        capturedQwenCalls.push(JSON.parse(rawBody));
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    outlineNotes: "Qwen4-drafted 2-hour DWI Blood Warrant syllabus outline.",
                    statutoryReferences: [
                      "Tex. Code Crim. Proc. Art. 18.01(j) (Blood Search Warrants)",
                      "37 TAC § 218.3 (TCOLE Continuing Education Standards)",
                      "Tex. Penal Code § 49.04 (Driving While Intoxicated)",
                    ],
                    learningObjectives: [
                      "Identify statutory requirements for electronic DWI blood search warrants under Tex. Code Crim. Proc. Art. 18.01.",
                      "Analyze probable cause affidavit elements required to survive Fourth Amendment suppression hearings.",
                      "Apply hospital blood-draw chain-of-custody and specimen sealing protocols on patrol shifts.",
                      "Document magistrate warrant execution timestamps and BWC advisements accurately in RMS reports.",
                    ],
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
    process.env.AMOS_PLATFORM_API_KEY = "test-amos-studio-key";

    try {
      const agencyCookie = makeSessionCookie({ corporation_id: 404, user_name: "Lt. Vance" });

      // 1. Create syllabus draft via Qwen4 + injected procedure
      const createRes = await draftsPost(
        makeJsonRequest(
          "http://localhost:3000/api/drafts",
          "POST",
          { title: "DWI Blood Warrant Execution", targetCeHours: 2 },
          { cookie: agencyCookie }
        )
      );
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()).draft;
      assert.equal(capturedQwenCalls.length, 1);
      assert.equal(capturedQwenCalls[0].model, "qwen4-35b-a3b-q6-128k");
      assert.match(capturedQwenCalls[0].messages[0].content, /proc_tcole_bloom_01/);
      assert.deepEqual(created.citedProcedures, ["proc_tcole_bloom_01"]);
      assert.equal(created.initialDraftDigest, sha256Canonical(created.initialDraft));

      await draftsPatch(
        makeJsonRequest(
          "http://localhost:3000/api/drafts",
          "PATCH",
          { id: created.id, action: "park_for_approval" },
          { cookie: agencyCookie }
        )
      );

      // 2. Approve WITH inline editedPayload -> wasEdited: true, initialDraft preserved!
      const originalInitialTitle = created.initialDraft.title;
      const approveEdited = await draftsPatch(
        makeJsonRequest(
          "http://localhost:3000/api/drafts",
          "PATCH",
          {
            id: created.id,
            action: "approve_and_queue",
            notes: "Refined title & added county magistration note.",
            editedPayload: {
              title: "DWI Blood Warrant Execution & Electronic Magistration (2027)",
              outlineNotes: "SME-approved outline incorporating county e-warrant portal.",
            },
          },
          { cookie: agencyCookie }
        )
      );
      assert.equal(approveEdited.status, 200);
      const approvedEditedBody = await approveEdited.json();
      assert.equal(approvedEditedBody.wasEdited, true);
      assert.equal(approvedEditedBody.preferencePair.wasEdited, true);
      assert.equal(approvedEditedBody.draft.initialDraft.title, originalInitialTitle);
      assert.equal(
        approvedEditedBody.draft.finalOutput.title,
        "DWI Blood Warrant Execution & Electronic Magistration (2027)"
      );
      assert.match(approvedEditedBody.receipt.receiptHash, /^[a-f0-9]{64}$/);

      await flushPendingEpisodes();
      assert.equal(capturedEpisodes.length, 1);
      const ep1 = capturedEpisodes[0].body;
      assert.equal(ep1.app_slug, "nuvola-instructor-studio");
      assert.equal(ep1.task_family, "tcole_syllabus_scaffolding");
      assert.equal(ep1.was_edited, true);
      assert.equal(ep1.decision, "approved");
      assert.equal(ep1.verified_outcome, "pass");
      assert.equal(ep1.initial_draft.title, originalInitialTitle);
      assert.equal(
        ep1.final_output.title,
        "DWI Blood Warrant Execution & Electronic Magistration (2027)"
      );
      assert.deepEqual(ep1.cited_procedures, ["proc_tcole_bloom_01"]);
      assert.equal(ep1.receipt_hash, approvedEditedBody.receipt.receiptHash);

      // 3. Offline Qwen fallback + unchanged editedPayload -> wasEdited: false
      process.env.AMOS_QWEN_BASE_URL = "http://127.0.0.1:1";
      const create2Res = await draftsPost(
        makeJsonRequest(
          "http://localhost:3000/api/drafts",
          "POST",
          { demandId: "dem-peer-support-mhfa" },
          { cookie: agencyCookie }
        )
      );
      assert.equal(create2Res.status, 201);
      const created2 = (await create2Res.json()).draft;
      assert.equal(created2.draftingModel, "deterministic-fallback");

      await draftsPatch(
        makeJsonRequest(
          "http://localhost:3000/api/drafts",
          "PATCH",
          { id: created2.id, action: "park_for_approval" },
          { cookie: agencyCookie }
        )
      );

      const approveUnchanged = await draftsPatch(
        makeJsonRequest(
          "http://localhost:3000/api/drafts",
          "PATCH",
          {
            id: created2.id,
            action: "approve_and_queue",
            editedPayload: created2.initialDraft,
          },
          { cookie: agencyCookie }
        )
      );
      assert.equal(approveUnchanged.status, 200);
      const unchangedBody = await approveUnchanged.json();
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

describe("Scoped & Tenant-Isolated MCP JSON-RPC 2.0 endpoint (/api/nuvola/mcp)", () => {
  it("rejects missing or invalid Bearer tokens with 401", async () => {
    const noAuth = await mcpPost(
      makeJsonRequest("http://localhost:3000/api/nuvola/mcp", "POST", {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
      })
    );
    assert.equal(noAuth.status, 401);

    const wrongPurposeRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
        { Authorization: `Bearer ${makeLaunchToken()}` }
      )
    );
    assert.equal(wrongPurposeRes.status, 401);

    // Non-object JSON body is rejected with HTTP 400 / JSON-RPC -32600.
    const arrayBodyRes = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        [1, 2, 3],
        { Authorization: `Bearer ${makeCallToken(["courses.read"])}` }
      )
    );
    assert.equal(arrayBodyRes.status, 400);
    const arrayBodyJson = await arrayBodyRes.json();
    assert.equal(arrayBodyJson.error.code, -32600);
  });

  it("rejects non-plain-object params.arguments with 400 / -32602", async () => {
    const token = makeCallToken(["courses.read"]);
    const res = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "get_course_demand_radar", arguments: ["not", "an", "object"] },
        },
        { Authorization: `Bearer ${token}` }
      )
    );
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, -32602);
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

  it("scaffolds a TCOLE syllabus & parks it in pending_approval strictly isolated per corporation_id (101 vs 202)", async () => {
    const token101 = makeCallToken(["courses.read", "member_data.write"], { corporation_id: 101 });
    const token202 = makeCallToken(["courses.read", "member_data.write"], { corporation_id: 202 });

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
        { Authorization: `Bearer ${token101}` }
      )
    );
    assert.equal(scaffoldRes.status, 200);
    const scaffoldData = (await scaffoldRes.json()).result.structuredContent;
    assert.equal(scaffoldData.academyId, "101");
    assert.equal(scaffoldData.title, "Texas Legislative Update 2027");
    assert.equal(scaffoldData.targetCeHours, 4);
    assert.equal(scaffoldData.examBankCount, 10);
    assert.equal(scaffoldData.compliance.readyForSubmission, true);
    assert.equal(scaffoldData.status, "draft");

    // Corp 202 attempting queue_course_submission on Corp 101's draft MUST fail 404
    const crossQueue = await mcpPost(
      makeJsonRequest(
        "http://localhost:3000/api/nuvola/mcp",
        "POST",
        {
          jsonrpc: "2.0",
          id: 205,
          method: "tools/call",
          params: {
            name: "queue_course_submission",
            arguments: { draftId: scaffoldData.draftId },
          },
        },
        { Authorization: `Bearer ${token202}` }
      )
    );
    assert.equal(crossQueue.status, 404);

    // Corp 101 queuing its own draft -> parks in pending_approval, NOT auto-published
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
        { Authorization: `Bearer ${token101}` }
      )
    );
    assert.equal(queueRes.status, 200);
    const queueData = (await queueRes.json()).result.structuredContent;
    assert.equal(queueData.status, "pending_approval");
    assert.equal(queueData.autoPublished, false);
    assert.equal(queueData.requiresHumanApproval, true);
  });
});

describe("Course Studio & Human Approval Queue Sandbox REST APIs (/api/demand & /api/drafts)", () => {
  it("enforces finite 0 < targetCeHours <= 200 on /api/drafts", async () => {
    // targetCeHours must be a finite number in (0, 200].
    for (const bad of [0, -3, 201, 1e9, "12"]) {
      const res = await draftsPost(
        makeJsonRequest(
          "http://localhost:3000/api/drafts",
          "POST",
          { title: "Invalid CE Hours Course", targetCeHours: bad },
          { cookie: makeSessionCookie() }
        )
      );
      assert.equal(res.status, 400, `expected 400 for targetCeHours=${String(bad)}`);
    }

    // A valid value is accepted.
    const okRes = await draftsPost(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "POST",
        { title: "Valid CE Hours Course", targetCeHours: 8 },
        { cookie: makeSessionCookie() }
      )
    );
    assert.equal(okRes.status, 201);
  });

  it("builds a course from demand, enforces TCOLE checklist, and emits canonical 64-char SHA-256 receipt upon explicit instructor approval", async () => {
    const demRes = await demandGet(new Request("http://localhost:3000/api/demand"));
    assert.equal(demRes.status, 200);
    const sandboxCookie = extractCookiePair(demRes);
    const demData = await demRes.json();
    assert.equal(demData.mode, "sandbox");
    assert.ok(demData.gaps.length >= 5);

    // Build course from demand within the same sandbox session
    const postRes = await draftsPost(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "POST",
        { demandId: "dem-peer-support-mhfa" },
        { cookie: sandboxCookie }
      )
    );
    assert.equal(postRes.status, 201);
    const created = (await postRes.json()).draft;
    assert.equal(created.title, "Peer Support & Mental Health First Aid");
    assert.equal(created.compliance.readyForSubmission, true);

    // Break compliance (too few minutes) -> park_for_approval must reject with 422
    const breakRes = await draftsPatch(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "PATCH",
        {
          id: created.id,
          action: "update",
          modules: [{ ...created.modules[0], durationMinutes: 20 }],
        },
        { cookie: sandboxCookie }
      )
    );
    assert.equal(breakRes.status, 200);
    const brokenDraft = (await breakRes.json()).draft;
    assert.equal(brokenDraft.compliance.readyForSubmission, false);

    const blockedPark = await draftsPatch(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "PATCH",
        { id: created.id, action: "park_for_approval" },
        { cookie: sandboxCookie }
      )
    );
    assert.equal(blockedPark.status, 422);

    // Restore compliant modules -> park -> explicit instructor approve_and_queue
    await draftsPatch(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "PATCH",
        {
          id: created.id,
          action: "update",
          modules: created.modules,
        },
        { cookie: sandboxCookie }
      )
    );

    const parkedRes = await draftsPatch(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "PATCH",
        {
          id: created.id,
          action: "park_for_approval",
          actorName: "Sgt. Jordan Ramirez",
        },
        { cookie: sandboxCookie }
      )
    );
    assert.equal(parkedRes.status, 200);
    assert.equal((await parkedRes.json()).draft.status, "pending_approval");

    const approveRes = await draftsPatch(
      makeJsonRequest(
        "http://localhost:3000/api/drafts",
        "PATCH",
        {
          id: created.id,
          action: "approve_and_queue",
          actorName: "Sgt. Jordan Ramirez (TCOLE Master Peace Officer)",
          notes: "Verified TLEPN citations and confidentiality rules.",
        },
        { cookie: sandboxCookie }
      )
    );
    assert.equal(approveRes.status, 200);
    const approvedData = await approveRes.json();
    assert.equal(approvedData.draft.status, "queued_for_nuvola_review");
    assert.match(approvedData.receipt.nuvolaQueueRef, /^NUV-REV-/);
    assert.match(approvedData.receipt.receiptHash, /^[a-f0-9]{64}$/);

    // Verify receipts list includes newly emitted receipt in this sandbox session
    const listRes = await draftsGet(
      new Request("http://localhost:3000/api/drafts", { headers: { cookie: sandboxCookie } })
    );
    const listData = await listRes.json();
    assert.ok(listData.receipts.some((r) => r.id === approvedData.receipt.id));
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
