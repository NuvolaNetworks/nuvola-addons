import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const TEST_SECRET = "nuvola-test-signing-secret-2026-audit-pack";
process.env.NUVOLA_PLUGIN_SIGNING_SECRET = TEST_SECRET;

import {
  NUVOLA_CALL_PURPOSE,
  NUVOLA_LAUNCH_PURPOSE,
  NUVOLA_SESSION_COOKIE,
  NUVOLA_SESSION_PURPOSE,
  hasScopes,
  parseCookieHeader,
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
import { getAuditPartitionStore, resetAuditStore } from "../src/lib/audit/store.ts";
import { GET as healthGet } from "../src/app/api/health/route.ts";
import { GET as launchGet, POST as launchPost } from "../src/app/api/nuvola/launch/route.ts";
import { POST as mcpPost } from "../src/app/api/nuvola/mcp/route.ts";
import { GET as overviewGet } from "../src/app/api/audit/overview/route.ts";
import { POST as binderPost } from "../src/app/api/audit/binder/route.ts";
import { GET as nudgesGet, POST as nudgesPost } from "../src/app/api/audit/nudges/route.ts";
import { PATCH as nudgePatch } from "../src/app/api/audit/nudges/[id]/route.ts";
import { POST as officerCoursePost } from "../src/app/api/audit/officers/[id]/courses/route.ts";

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

test("GET /api/health returns 200 with nuvola-audit-pack metadata and mode", async () => {
  const res = await healthGet();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.mode, "sandbox");
  assert.equal(body.service, "nuvola-audit-pack");
  assert.equal(body.version, "1.0.0");
  assert.equal(body.product_shape, "nuvola-addon");
  assert.equal(body.ecosystem, "nuvola");
});

test("Mandatory agent-readable discovery files exist and are valid", async () => {
  const agentCardRaw = await readFile(
    path.join(ROOT, "public/.well-known/agent.json"),
    "utf8"
  );
  const agentCard = JSON.parse(agentCardRaw);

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
    assert.ok(agentCard[key] !== undefined, `Missing required agent.json key: ${key}`);
  }

  assert.equal(agentCard.slug, "nuvola-audit-pack");
  assert.equal(agentCard.product_shape, "nuvola-addon");
  assert.equal(agentCard.ecosystem, "nuvola");
  assert.equal(agentCard.mcp_endpoint, "/api/nuvola/mcp");
  assert.equal(agentCard.mcp_tools.length, 3);
  assert.equal(agentCard.ecosystem_links.amos_labs, "https://amoslabs.com");
  assert.equal(agentCard.ecosystem_links.amos_marketplace, "https://marketplace.amoslabs.com");
  assert.equal(
    agentCard.ecosystem_links.amos_whitepaper,
    "https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md"
  );
  assert.equal(
    agentCard.ecosystem_links.nuvola_addons,
    "https://classen.nuvolaacademy.com/addons"
  );

  const llmsTxt = await readFile(path.join(ROOT, "public/llms.txt"), "utf8");
  assert.match(llmsTxt, /nuvola-audit-pack/);
  assert.match(llmsTxt, /\/api\/nuvola\/mcp/);

  const agentContext = await readFile(path.join(ROOT, "public/agent-context.md"), "utf8");
  assert.match(agentContext, /nuvola:plugin:launch/);
  assert.match(agentContext, /nuvola:plugin:call/);
  assert.match(agentContext, /generate_inspection_binder/);
  assert.match(agentContext, /pending_approval/);
});

test("Nuvola HS256 JWT contract: constants, signing, verification, and scope checks", () => {
  assert.equal(NUVOLA_LAUNCH_PURPOSE, "nuvola:plugin:launch");
  assert.equal(NUVOLA_CALL_PURPOSE, "nuvola:plugin:call");
  assert.equal(NUVOLA_SESSION_PURPOSE, "nuvola:addon:session");
  assert.equal(NUVOLA_SESSION_COOKIE, "nuvola_addon_session");

  const launchJwt = signNuvolaToken({
    purpose: NUVOLA_LAUNCH_PURPOSE,
    academy_id: "acad-parmer",
    academy_slug: "parmer-county-so",
    academy_name: "Parmer County Sheriff's Office",
    agency_id: "parmer-county-so",
    agency_name: "Parmer County Sheriff's Office",
    user_name: "Sheriff Randy Geries",
    role: "chief",
    scopes: ["members.read", "compliance.read", "courses.read"],
  });

  const verifiedLaunch = verifyNuvolaLaunchToken(launchJwt);
  assert.equal(verifiedLaunch.ok, true);
  if (verifiedLaunch.ok) {
    assert.equal(verifiedLaunch.claims.academy_id, "acad-parmer");
    assert.deepEqual(verifiedLaunch.claims.scopes, [
      "members.read",
      "compliance.read",
      "courses.read",
    ]);
  }

  const crossPurpose = verifyNuvolaCallToken(launchJwt);
  assert.equal(crossPurpose.ok, false);
  if (!crossPurpose.ok) {
    assert.equal(crossPurpose.code, "purpose_mismatch");
  }

  const expiredJwt = signNuvolaToken(
    {
      purpose: NUVOLA_CALL_PURPOSE,
      academy_id: "acad-parmer",
      scopes: ["members.read"],
    },
    { nowSeconds: Math.floor(Date.now() / 1000) - 600, ttlSeconds: 60 }
  );
  const expiredRes = verifyNuvolaCallToken(expiredJwt);
  assert.equal(expiredRes.ok, false);
  if (!expiredRes.ok) {
    assert.equal(expiredRes.code, "token_expired");
  }

  const wrongSecretJwt = signNuvolaToken(
    {
      purpose: NUVOLA_CALL_PURPOSE,
      academy_id: "acad-parmer",
      scopes: ["members.read"],
    },
    { secret: "wrong-secret" }
  );
  const wrongSecretRes = verifyNuvolaCallToken(wrongSecretJwt);
  assert.equal(wrongSecretRes.ok, false);
  if (!wrongSecretRes.ok) {
    assert.equal(wrongSecretRes.code, "signature_invalid");
  }

  assert.equal(hasScopes(["members.read", "compliance.read"], ["members.read"]), true);
  assert.equal(
    hasScopes(["members.read", "compliance.read"], ["members.read", "courses.read"]),
    false
  );
  assert.equal(hasScopes(["*"], ["members.read", "courses.read"]), true);
});

test("verifyNuvolaSessionToken rejects cross-plugin session slugs and parseCookieHeader tolerates malformed encodings", () => {
  const foreignSession = signNuvolaToken({
    purpose: NUVOLA_SESSION_PURPOSE,
    plugin_slug: "nuvola-instructor-studio",
    agency_id: "parmer-county-so",
    user_id: "chief-001",
    user_name: "Sheriff Randy Geries",
    scopes: ["members.read"],
  });
  const rejected = verifyNuvolaSessionToken(foreignSession);
  assert.equal(rejected.ok, false);
  if (!rejected.ok) {
    assert.equal(rejected.code, "plugin_slug_mismatch");
  }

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

test("Nuvola SSO launch endpoint exchanges launch JWT for httpOnly session cookie and enforces strict Bearer 401", async () => {
  resetAuditStore();
  const launchJwt = signNuvolaToken({
    purpose: NUVOLA_LAUNCH_PURPOSE,
    academy_id: "acad-electra",
    academy_slug: "electra-pd",
    academy_name: "Electra Police Department",
    agency_id: "electra-pd",
    agency_name: "Electra Police Department",
    user_name: "Chief Terry Mitchell",
    role: "chief",
    scopes: ["members.read", "compliance.read", "courses.read"],
  });

  const getRes = await launchGet(
    new Request(`http://localhost:3000/api/nuvola/launch?token=${encodeURIComponent(launchJwt)}`)
  );
  assert.equal(getRes.status, 302);
  assert.equal(getRes.headers.get("location"), "http://localhost:3000/");

  const { pair: cookiePair, rawSetCookie } = extractCookiePair(getRes, NUVOLA_SESSION_COOKIE);
  assert.match(rawSetCookie, /HttpOnly/i);
  assert.match(rawSetCookie, /SameSite=Lax/i);

  const sessionToken = decodeURIComponent(cookiePair.split("=")[1]);
  const verifiedSession = verifyNuvolaSessionToken(sessionToken);
  assert.equal(verifiedSession.ok, true);
  if (verifiedSession.ok) {
    assert.equal(verifiedSession.claims.purpose, NUVOLA_SESSION_PURPOSE);
    assert.equal(verifiedSession.claims.agency_id, "electra-pd");
    assert.equal(verifiedSession.claims.user_name, "Chief Terry Mitchell");
  }

  const overviewRes = await overviewGet(
    new Request("http://localhost:3000/api/audit/overview", {
      headers: { Cookie: cookiePair },
    })
  );
  assert.equal(overviewRes.status, 200);
  const overview = await overviewRes.json();
  assert.equal(overview.mode, "authenticated");
  assert.equal(overview.summary.agency.id, "electra-pd");

  // Invalid Authorization Bearer header fails closed with 401 on UI routes
  const badBearerRes = await overviewGet(
    new Request("http://localhost:3000/api/audit/overview", {
      headers: { Authorization: "Bearer invalid.jwt.token" },
    })
  );
  assert.equal(badBearerRes.status, 401);

  const badRes = await launchPost(
    new Request("http://localhost:3000/api/nuvola/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "not-a-valid-jwt" }),
    })
  );
  assert.equal(badRes.status, 401);
});

test("MCP endpoint enforces Bearer HS256 auth, 403 scopes, and runs all 3 domain tools", async () => {
  resetAuditStore();

  const noAuthRes = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })
  );
  assert.equal(noAuthRes.status, 401);

  // Non-object JSON body is rejected with HTTP 400 / JSON-RPC -32600,
  // and non-object params.arguments with HTTP 400 / JSON-RPC -32602.
  const arrayBodyToken = signNuvolaToken({
    purpose: NUVOLA_CALL_PURPOSE,
    academy_id: "acad-parmer",
    agency_id: "parmer-county-so",
    scopes: ["members.read"],
  });
  const arrayBodyRes = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${arrayBodyToken}`,
      },
      body: JSON.stringify([1, 2, 3]),
    })
  );
  assert.equal(arrayBodyRes.status, 400);
  assert.equal((await arrayBodyRes.json()).error.code, -32600);

  const badArgsToken = signNuvolaToken({
    purpose: NUVOLA_CALL_PURPOSE,
    academy_id: "acad-parmer",
    agency_id: "parmer-county-so",
    scopes: ["members.read"],
  });
  const badArgsRes = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${badArgsToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 9,
        method: "tools/call",
        params: { name: "get_agency_compliance_summary", arguments: ["not", "an", "object"] },
      }),
    })
  );
  assert.equal(badArgsRes.status, 400);
  assert.equal((await badArgsRes.json()).error.code, -32602);

  const limitedCallToken = signNuvolaToken({
    purpose: NUVOLA_CALL_PURPOSE,
    academy_id: "acad-parmer",
    agency_id: "parmer-county-so",
    agency_name: "Parmer County Sheriff's Office",
    scopes: ["members.read", "compliance.read"],
  });

  const fullCallToken = signNuvolaToken({
    purpose: NUVOLA_CALL_PURPOSE,
    academy_id: "acad-parmer",
    agency_id: "parmer-county-so",
    agency_name: "Parmer County Sheriff's Office",
    user_name: "AMOS Audit Agent",
    scopes: ["members.read", "compliance.read", "courses.read"],
  });

  const listRes = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${limitedCallToken}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    })
  );
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  const toolNames = listJson.result.tools.map((t) => t.name);
  assert.deepEqual(toolNames, [
    "get_agency_compliance_summary",
    "generate_inspection_binder",
    "draft_officer_nudge",
  ]);

  const forbiddenRes = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${limitedCallToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "generate_inspection_binder",
          arguments: {},
        },
      }),
    })
  );
  assert.equal(forbiddenRes.status, 403);
  const forbiddenJson = await forbiddenRes.json();
  assert.equal(forbiddenJson.error.code, -32003);
  assert.deepEqual(forbiddenJson.error.data.required_scopes, [
    "members.read",
    "compliance.read",
    "courses.read",
  ]);

  const summaryRes = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${limitedCallToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "get_agency_compliance_summary",
          arguments: {},
        },
      }),
    })
  );
  assert.equal(summaryRes.status, 200);
  const summaryJson = await summaryRes.json();
  const summaryPayload = summaryJson.result.structuredContent;
  assert.equal(summaryPayload.agency.id, "parmer-county-so");
  assert.equal(summaryPayload.metrics.totalOfficers, 12);

  const binderRes = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fullCallToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: "generate_inspection_binder",
          arguments: { requested_by: "Sheriff Randy Geries" },
        },
      }),
    })
  );
  assert.equal(binderRes.status, 200);
  const binderJson = await binderRes.json();
  const binder = binderJson.result.structuredContent.binder;
  assert.match(binder.binderId, /^BND-/);
  assert.equal(binder.rosterChecklist.length, 12);
  assert.equal(binder.integritySha256.length, 64);

  const nudgeRes = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${limitedCallToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: {
          name: "draft_officer_nudge",
          arguments: {
            officer_id: "789412",
            custom_note: "Complete Cultural Diversity before Friday briefing.",
          },
        },
      }),
    })
  );
  assert.equal(nudgeRes.status, 200);
  const nudgeJson = await nudgeRes.json();
  assert.equal(nudgeJson.result.structuredContent.queued, true);
  assert.equal(nudgeJson.result.structuredContent.auto_sent, false);
  assert.equal(nudgeJson.result.structuredContent.nudge.status, "pending_approval");
  assert.equal(nudgeJson.result.structuredContent.nudge.initialDraftDigest.length, 64);
});

test("Cross-agency isolation: Agency A ('agency-alpha') vs Agency B ('agency-beta') via cookies and MCP Bearer tokens", async () => {
  resetAuditStore();

  const alphaLaunchRes = await launchPost(
    new Request("http://localhost:3000/api/nuvola/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: signNuvolaToken({
          purpose: NUVOLA_LAUNCH_PURPOSE,
          corporation_id: "agency-alpha",
          corporation_name: "Alpha Municipal PD",
          user_name: "Chief Alpha",
          scopes: ["members.read", "compliance.read", "courses.read"],
        }),
      }),
    })
  );
  assert.equal(alphaLaunchRes.status, 200);
  const alphaCookie = extractCookiePair(alphaLaunchRes, NUVOLA_SESSION_COOKIE).pair;

  const betaLaunchRes = await launchPost(
    new Request("http://localhost:3000/api/nuvola/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: signNuvolaToken({
          purpose: NUVOLA_LAUNCH_PURPOSE,
          academy_id: "agency-beta",
          academy_name: "Beta County Sheriff",
          user_name: "Sheriff Beta",
          scopes: ["members.read", "compliance.read", "courses.read"],
        }),
      }),
    })
  );
  assert.equal(betaLaunchRes.status, 200);
  const betaCookie = extractCookiePair(betaLaunchRes, NUVOLA_SESSION_COOKIE).pair;

  // Agency A drafts an officer nudge and verifies a mandated course completion
  const alphaDraftRes = await nudgesPost(
    new Request("http://localhost:3000/api/audit/nudges", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alphaCookie },
      body: JSON.stringify({
        agencyId: "agency-beta", // Caller attempt to override agencyId MUST be ignored!
        officerId: "789412",
        customNote: "Alpha-only confidential training directive.",
      }),
    })
  );
  assert.equal(alphaDraftRes.status, 201);
  const alphaDraft = await alphaDraftRes.json();
  assert.equal(alphaDraft.mode, "authenticated");
  assert.equal(alphaDraft.nudge.agencyId, "agency-alpha");

  const alphaCourseRes = await officerCoursePost(
    new Request("http://localhost:3000/api/audit/officers/712985/courses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alphaCookie },
      body: JSON.stringify({ courseKey: "special_investigative" }),
    }),
    { params: Promise.resolve({ id: "712985" }) }
  );
  assert.equal(alphaCourseRes.status, 200);

  // Also test MCP call for Agency A trying to pass agency_id: "agency-beta" -> stays pinned to agency-alpha!
  const alphaCallToken = signNuvolaToken({
    purpose: NUVOLA_CALL_PURPOSE,
    corporation_id: "agency-alpha",
    scopes: ["members.read", "compliance.read", "courses.read"],
  });
  const alphaMcpNudge = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${alphaCallToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 91,
        method: "tools/call",
        params: {
          name: "draft_officer_nudge",
          arguments: {
            agency_id: "agency-beta",
            officer_id: "801246",
            custom_note: "MCP Alpha reminder",
          },
        },
      }),
    })
  );
  assert.equal(alphaMcpNudge.status, 200);

  // Verify Agency A sees 2 nudges and officer 712985 compliant
  const alphaOverviewRes = await overviewGet(
    new Request("http://localhost:3000/api/audit/overview?agencyId=agency-beta", {
      headers: { Cookie: alphaCookie },
    })
  );
  const alphaOverview = await alphaOverviewRes.json();
  assert.equal(alphaOverview.summary.agency.id, "agency-alpha");
  assert.equal(alphaOverview.nudges.length, 2);
  const alphaOff = alphaOverview.summary.officers.find((o) => o.pid === "712985");
  assert.equal(alphaOff.status, "compliant");

  // Verify Agency B sees ZERO of Agency A's nudges, receipts, or course completions!
  const betaOverviewRes = await overviewGet(
    new Request("http://localhost:3000/api/audit/overview?agencyId=agency-alpha", {
      headers: { Cookie: betaCookie },
    })
  );
  const betaOverview = await betaOverviewRes.json();
  assert.equal(betaOverview.mode, "authenticated");
  assert.equal(betaOverview.summary.agency.id, "agency-beta");
  assert.equal(betaOverview.nudges.length, 0);
  assert.equal(betaOverview.receipts.length, 0);
  const betaOff = betaOverview.summary.officers.find((o) => o.pid === "712985");
  assert.equal(betaOff.status, "at_risk");
});

test("Isolated per-session public sandbox: Visitor 1 vs Visitor 2 get distinct nuvola_sandbox_sid cookies and never leak", async () => {
  resetAuditStore();

  // Visitor 1 initial request without auth
  const v1OverviewRes = await overviewGet(
    new Request("http://localhost:3000/api/audit/overview?agencyId=agency-alpha")
  );
  assert.equal(v1OverviewRes.status, 200);
  const v1Cookie = extractCookiePair(v1OverviewRes, NUVOLA_SANDBOX_COOKIE);
  assert.match(v1Cookie.rawSetCookie, /HttpOnly/i);
  assert.match(v1Cookie.rawSetCookie, /SameSite=Lax/i);
  assert.match(v1Cookie.rawSetCookie, /Secure/i);
  assert.match(v1Cookie.rawSetCookie, /Max-Age=7200/i);
  const v1Data = await v1OverviewRes.json();
  assert.equal(v1Data.mode, "sandbox");
  assert.equal(v1Data.summary.agency.id, "parmer-county-so");

  // Visitor 2 initial request without auth gets distinct cookie
  const v2OverviewRes = await overviewGet(
    new Request("http://localhost:3000/api/audit/overview")
  );
  assert.equal(v2OverviewRes.status, 200);
  const v2Cookie = extractCookiePair(v2OverviewRes, NUVOLA_SANDBOX_COOKIE);
  assert.notEqual(v1Cookie.pair, v2Cookie.pair);

  // Visitor 1 drafts a nudge, approves it, verifies a course, and generates an inspection binder
  const createRes = await nudgesPost(
    new Request("http://localhost:3000/api/audit/nudges", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: v1Cookie.pair },
      body: JSON.stringify({
        officerId: "off-parmer-04",
        customNote: "Visitor 1 private sandbox nudge.",
      }),
    })
  );
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.mode, "sandbox");
  assert.equal(created.autoSent, false);

  const approveRes = await nudgePatch(
    new Request(`http://localhost:3000/api/audit/nudges/${created.nudge.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: v1Cookie.pair },
      body: JSON.stringify({ action: "approve", actor: "Lt. Hannah Whitaker" }),
    }),
    { params: Promise.resolve({ id: created.nudge.id }) }
  );
  assert.equal(approveRes.status, 200);
  const approved = await approveRes.json();
  assert.equal(approved.nudge.status, "approved_sent");
  assert.equal(approved.receipt.sha256.length, 64);

  const verifyRes = await officerCoursePost(
    new Request("http://localhost:3000/api/audit/officers/off-parmer-04/courses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: v1Cookie.pair },
      body: JSON.stringify({ courseKey: "special_investigative" }),
    }),
    { params: Promise.resolve({ id: "off-parmer-04" }) }
  );
  assert.equal(verifyRes.status, 200);
  const verifiedCourse = await verifyRes.json();
  assert.equal(verifiedCourse.officer.status, "compliant");

  const binderRes = await binderPost(
    new Request("http://localhost:3000/api/audit/binder", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: v1Cookie.pair },
      body: JSON.stringify({}),
    })
  );
  assert.equal(binderRes.status, 200);

  // Visitor 2 checks nudges & overview -> untouched 2 seed nudges and off-parmer-04 still at_risk!
  const v2NudgesRes = await nudgesGet(
    new Request("http://localhost:3000/api/audit/nudges", {
      headers: { Cookie: v2Cookie.pair },
    })
  );
  const v2NudgesData = await v2NudgesRes.json();
  assert.equal(v2NudgesData.nudges.length, 2);
  assert.equal(
    v2NudgesData.nudges.some((n) => n.id === created.nudge.id),
    false,
    "Visitor 1's nudge must NEVER leak to Visitor 2"
  );
});

test("Bounded LRU+TTL eviction, (initial_draft, final_output) preference pairs, episode emission, and Qwen4 fallback", async () => {
  resetAuditStore();
  clearEmittedEpisodes();

  // 1. Bounded 250-session LRU + 2h TTL eviction
  const store = getAuditPartitionStore();
  const t0 = 1_700_000_000_000;
  for (let i = 1; i <= SANDBOX_MAX_SESSIONS; i += 1) {
    store.get(`sandbox:audit-v-${i}`, t0 + i);
  }
  assert.equal(store.sandboxes.size(t0 + 500), SANDBOX_MAX_SESSIONS);

  store.get("sandbox:audit-v-1", t0 + 1000);
  store.get("sandbox:audit-v-251", t0 + 1001);
  assert.equal(store.sandboxes.size(t0 + 1002), SANDBOX_MAX_SESSIONS);
  assert.equal(store.sandboxes.has("sandbox:audit-v-1", t0 + 1002), true);
  assert.equal(store.sandboxes.has("sandbox:audit-v-2", t0 + 1002), false);
  assert.equal(store.sandboxes.size(t0 + 1002 + SANDBOX_TTL_MS + 1), 0);

  // 2. Authenticated preference pairs + Organism episode POST + Qwen4 procedure-injected drafting
  const launchRes = await launchPost(
    new Request("http://localhost:3000/api/nuvola/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: signNuvolaToken({
          purpose: NUVOLA_LAUNCH_PURPOSE,
          corporation_id: "agency-episodes-audit",
          corporation_name: "Audit Episode Agency",
          user_name: "Lt. Whitaker",
          scopes: ["members.read", "compliance.read", "courses.read"],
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
        body: JSON.parse(String(init?.body)),
      });
      return new Response(JSON.stringify({ ok: true }), { status: 201 });
    }
    if (url.includes("/api/v1/apps/procedures")) {
      return new Response(
        JSON.stringify({
          procedures: [
            {
              procedure_key: "proc_tcole_nudge_v2",
              instructions: "List statutory TCOLE course codes in bullet form.",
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
                content: JSON.stringify({
                  subject: "[Qwen4 Draft] TCOLE Cycle Deficit Reminder",
                  body: "Deputy Holloway, please complete TCOLE #3939, #3232, and #3188 within 14 days.",
                }),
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
    // Draft 2 nudges via Qwen4
    const d1Res = await nudgesPost(
      new Request("http://localhost:3000/api/audit/nudges", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: authCookie },
        body: JSON.stringify({ officerId: "789412" }),
      })
    );
    const d1 = await d1Res.json();
    assert.equal(d1.nudge.draftSource, "amos_qwen4");
    assert.deepEqual(d1.nudge.citedProcedures, ["proc_tcole_nudge_v2"]);
    assert.equal(d1.nudge.initialDraft.subject, "[Qwen4 Draft] TCOLE Cycle Deficit Reminder");

    const d2Res = await nudgesPost(
      new Request("http://localhost:3000/api/audit/nudges", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: authCookie },
        body: JSON.stringify({ officerId: "801246" }),
      })
    );
    const d2 = await d2Res.json();

    // Approve d1 unchanged -> wasEdited: false
    const a1Res = await nudgePatch(
      new Request(`http://localhost:3000/api/audit/nudges/${d1.nudge.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: authCookie },
        body: JSON.stringify({
          action: "approve",
          editedPayload: structuredClone(d1.nudge.initialDraft),
        }),
      }),
      { params: Promise.resolve({ id: d1.nudge.id }) }
    );
    const a1 = await a1Res.json();
    assert.equal(a1.nudge.wasEdited, false);
    assert.deepEqual(a1.nudge.initialDraft, a1.nudge.finalOutput);

    // Approve d2 with coordinator edits -> wasEdited: true, initialDraft preserved!
    const a2Res = await nudgePatch(
      new Request(`http://localhost:3000/api/audit/nudges/${d2.nudge.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: authCookie },
        body: JSON.stringify({
          action: "approve",
          editedPayload: {
            subject: "[URGENT COORDINATOR EDIT] Complete CIT & #3232 by Friday",
            body: "Deputy Pruitt, Sheriff requires completion certificate upload before Friday 17:00.",
          },
          rationale: "Escalated deadline ahead of regional TCOLE audit",
        }),
      }),
      { params: Promise.resolve({ id: d2.nudge.id }) }
    );
    const a2 = await a2Res.json();
    assert.equal(a2.nudge.wasEdited, true);
    assert.equal(a2.nudge.initialDraft.subject, "[Qwen4 Draft] TCOLE Cycle Deficit Reminder");
    assert.equal(
      a2.nudge.finalOutput.subject,
      "[URGENT COORDINATOR EDIT] Complete CIT & #3232 by Friday"
    );
    assert.equal(a2.nudge.subject, "[URGENT COORDINATOR EDIT] Complete CIT & #3232 by Friday");

    assert.equal(interceptedEpisodes.length, 2);
    assert.equal(getEmittedEpisodes().length >= 2, true);
    assert.equal(interceptedEpisodes[0].body.was_edited, false);
    assert.equal(interceptedEpisodes[0].body.verified_outcome, "pass");
    assert.equal(interceptedEpisodes[1].body.app_slug, "nuvola-audit-pack");
    assert.equal(interceptedEpisodes[1].body.was_edited, true);
    assert.equal(
      interceptedEpisodes[1].body.initial_draft.subject,
      "[Qwen4 Draft] TCOLE Cycle Deficit Reminder"
    );
    assert.equal(
      interceptedEpisodes[1].body.final_output.subject,
      "[URGENT COORDINATOR EDIT] Complete CIT & #3232 by Friday"
    );
    assert.deepEqual(interceptedEpisodes[1].body.cited_procedures, ["proc_tcole_nudge_v2"]);
    assert.equal(interceptedEpisodes[1].body.receipt_hash, a2.receipt.sha256);

    // Offline fallback check
    globalThis.fetch = async () => {
      throw new Error("Offline");
    };
    const fb = await generateWithAmosQwen({
      appSlug: "nuvola-audit-pack",
      taskFamily: "tcole_compliance_nudge",
      mode: "authenticated",
      systemPrompt: "sys",
      userPrompt: "usr",
      fallback: () => ({ subject: "det-subj", body: "det-body" }),
    });
    assert.equal(fb.source, "deterministic_fallback");
    assert.equal(fb.output.subject, "det-subj");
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
