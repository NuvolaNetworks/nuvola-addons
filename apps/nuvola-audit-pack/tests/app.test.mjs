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
  signNuvolaToken,
  verifyNuvolaCallToken,
  verifyNuvolaLaunchToken,
  verifyNuvolaSessionToken,
} from "../src/lib/nuvola/token.ts";
import { resetAuditStore } from "../src/lib/audit/store.ts";
import { GET as healthGet } from "../src/app/api/health/route.ts";
import { GET as launchGet, POST as launchPost } from "../src/app/api/nuvola/launch/route.ts";
import { POST as mcpPost } from "../src/app/api/nuvola/mcp/route.ts";
import { GET as overviewGet } from "../src/app/api/audit/overview/route.ts";
import { POST as binderPost } from "../src/app/api/audit/binder/route.ts";
import { POST as nudgesPost } from "../src/app/api/audit/nudges/route.ts";
import { PATCH as nudgePatch } from "../src/app/api/audit/nudges/[id]/route.ts";
import { POST as officerCoursePost } from "../src/app/api/audit/officers/[id]/courses/route.ts";

test("GET /api/health returns 200 with nuvola-audit-pack metadata", async () => {
  const res = await healthGet();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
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
  assert.match(llmsTxt, /classen\.nuvolaacademy\.com\/addons/);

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

  // Launch token must be rejected by call verifier (purpose mismatch)
  const crossPurpose = verifyNuvolaCallToken(launchJwt);
  assert.equal(crossPurpose.ok, false);
  if (!crossPurpose.ok) {
    assert.equal(crossPurpose.code, "purpose_mismatch");
  }

  // Expired token rejected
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

  // Tampered signature rejected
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

test("Nuvola SSO launch endpoint exchanges launch JWT for httpOnly session cookie", async () => {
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

  // GET redirect flow
  const getRes = await launchGet(
    new Request(`http://localhost:3000/api/nuvola/launch?token=${encodeURIComponent(launchJwt)}`)
  );
  assert.equal(getRes.status, 302);
  assert.equal(getRes.headers.get("location"), "http://localhost:3000/");

  const setCookie = getRes.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /nuvola_addon_session=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);

  // Extract and verify minted session token
  const cookiePair = setCookie.split(";")[0];
  const sessionToken = decodeURIComponent(cookiePair.split("=")[1]);
  const verifiedSession = verifyNuvolaSessionToken(sessionToken);
  assert.equal(verifiedSession.ok, true);
  if (verifiedSession.ok) {
    assert.equal(verifiedSession.claims.purpose, NUVOLA_SESSION_PURPOSE);
    assert.equal(verifiedSession.claims.agency_id, "electra-pd");
    assert.equal(verifiedSession.claims.user_name, "Chief Terry Mitchell");
  }

  // Verified cookie scopes /api/audit/overview to verified_sso mode
  const overviewRes = await overviewGet(
    new Request("http://localhost:3000/api/audit/overview", {
      headers: { Cookie: `${NUVOLA_SESSION_COOKIE}=${encodeURIComponent(sessionToken)}` },
    })
  );
  assert.equal(overviewRes.status, 200);
  const overview = await overviewRes.json();
  assert.equal(overview.mode, "verified_sso");
  assert.equal(overview.summary.agency.id, "electra-pd");

  // POST flow rejects bad token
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

  // 1. Missing Bearer token -> 401
  const noAuthRes = await mcpPost(
    new Request("http://localhost:3000/api/nuvola/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })
  );
  assert.equal(noAuthRes.status, 401);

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

  // 2. initialize & tools/list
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

  // 3. 403 scope enforcement: limitedCallToken lacks 'courses.read' for generate_inspection_binder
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

  // 4. get_agency_compliance_summary succeeds with limitedCallToken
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
  assert.ok(summaryPayload.breakdown.compliant >= 1);
  assert.ok(summaryPayload.breakdown.non_compliant >= 1);

  // 5. generate_inspection_binder succeeds with fullCallToken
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
  assert.match(binder.markdown, /TCOLE \/ State POST Inspection Readiness Binder/);
  assert.equal(binder.integritySha256.length, 64);

  // 6. draft_officer_nudge parks in pending_approval (never auto-sends)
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
  assert.equal(nudgeJson.result.structuredContent.nudge.autoSent, false);
});

test("Domain workflows: Inspection binder, Coordinator Approval Queue, and Course Verification", async () => {
  resetAuditStore();

  // Draft a nudge via UI API
  const createRes = await nudgesPost(
    new Request("http://localhost:3000/api/audit/nudges", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agencyId: "parmer-county-so",
        officerId: "off-parmer-04",
        customNote: "Please wrap up Special Investigative Topics this month.",
      }),
    })
  );
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.autoSent, false);
  assert.equal(created.nudge.status, "pending_approval");

  // Approve & Send the drafted nudge
  const approveRes = await nudgePatch(
    new Request(`http://localhost:3000/api/audit/nudges/${created.nudge.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve", actor: "Lt. Hannah Whitaker" }),
    }),
    { params: Promise.resolve({ id: created.nudge.id }) }
  );
  assert.equal(approveRes.status, 200);
  const approved = await approveRes.json();
  assert.equal(approved.nudge.status, "approved_sent");
  assert.match(approved.nudge.deliveryReference, /^NUV-MAIL-/);
  assert.equal(approved.receipt.action, "nudge_approved_sent");
  assert.equal(approved.receipt.sha256.length, 64);

  // Verify a missing mandated course for off-parmer-04 -> officer becomes compliant
  const verifyRes = await officerCoursePost(
    new Request("http://localhost:3000/api/audit/officers/off-parmer-04/courses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agencyId: "parmer-county-so",
        courseKey: "special_investigative",
      }),
    }),
    { params: Promise.resolve({ id: "off-parmer-04" }) }
  );
  assert.equal(verifyRes.status, 200);
  const verifiedCourse = await verifyRes.json();
  assert.equal(verifiedCourse.officer.cycleHoursCompleted, 40);
  assert.equal(verifiedCourse.officer.status, "compliant");

  // Generate 1-click inspection binder via UI API
  const binderRes = await binderPost(
    new Request("http://localhost:3000/api/audit/binder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agencyId: "parmer-county-so" }),
    })
  );
  assert.equal(binderRes.status, 200);
  const binderBody = await binderRes.json();
  assert.equal(binderBody.ok, true);
  assert.equal(binderBody.receipt.action, "binder_generated");
  assert.ok(binderBody.binder.completionReceipts.length > 40);
});
