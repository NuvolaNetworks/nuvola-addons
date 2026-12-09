import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

import { GET as healthGet } from "../src/app/api/health/route.ts";
import { GET as launchGet, POST as launchPost } from "../src/app/api/nuvola/launch/route.ts";
import { GET as sessionGet } from "../src/app/api/nuvola/session/route.ts";
import { POST as mcpPost } from "../src/app/api/nuvola/mcp/route.ts";
import { GET as briefingsGet, POST as briefingsPost } from "../src/app/api/briefings/route.ts";
import { POST as approvePost } from "../src/app/api/briefings/[id]/approve/route.ts";
import { GET as attendanceGet, POST as attendancePost } from "../src/app/api/briefings/attendance/route.ts";
import {
  NUVOLA_CALL_PURPOSE,
  NUVOLA_LAUNCH_PURPOSE,
  NUVOLA_SESSION_COOKIE,
  hasScopes,
  signHs256Jwt,
  verifyNuvolaCallToken,
  verifyNuvolaLaunchToken,
} from "../src/lib/nuvola/token.ts";
import { resetRollCallStore } from "../src/lib/briefings/store.ts";

const TEST_SECRET = "test-nuvola-roll-call-signing-secret-2026";
const ROOT = resolve(import.meta.dirname, "..");

function makeLaunchToken(overrides = {}, secret = TEST_SECRET) {
  const now = Math.floor(Date.now() / 1000);
  return signHs256Jwt(
    {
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
    },
    secret
  );
}

function makeCallToken(scopes = ["courses.read", "members.read", "member_data.write"], overrides = {}, secret = TEST_SECRET) {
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

beforeEach(() => {
  process.env.NUVOLA_PLUGIN_SIGNING_SECRET = TEST_SECRET;
  resetRollCallStore();
});

describe("Health & Agent-Readable Discovery Assets", () => {
  it("GET /api/health returns 200 with nuvola-roll-call metadata", async () => {
    const res = await healthGet();
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, "nuvola-roll-call");
    assert.equal(body.product_shape, "nuvola-addon");
    assert.equal(body.ecosystem, "nuvola");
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
    assert.equal(sessionBody.mode, "nuvola_sso");
    assert.equal(sessionBody.supervisor.corporation_name, "Classen Police Department");

    // POST launch JSON exchange also works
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
  });
});

describe("Scoped Nuvola MCP Endpoint (/api/nuvola/mcp)", () => {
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

  it("returns 401 when Authorization Bearer token is missing", async () => {
    const res = await callMcp({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    assert.equal(res.status, 401);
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

  it("executes list_roll_call_briefings, generate_shift_briefing, and record_shift_attendance", async () => {
    const fullToken = makeCallToken(["courses.read", "members.read", "member_data.write"]);

    // 1. list_roll_call_briefings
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
      fullToken
    );
    assert.equal(listRes.status, 200);
    const listData = (await listRes.json()).result.structuredContent;
    assert.ok(listData.count >= 1);
    assert.equal(listData.briefings[0].topic, "legislative_update");

    // 2. generate_shift_briefing
    const genRes = await callMcp(
      {
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: {
          name: "generate_shift_briefing",
          arguments: {
            topic: "search_seizure",
            focus_area: "Probable Cause Odor & Hemp Distinction",
            jurisdiction: "Texas / TCOLE",
          },
        },
      },
      fullToken
    );
    assert.equal(genRes.status, 200);
    const genData = (await genRes.json()).result.structuredContent;
    assert.equal(genData.status, "pending_approval");
    assert.equal(genData.briefing.status, "pending_approval");
    assert.equal(genData.briefing.quiz.length, 3);
    assert.match(genData.receipt.id, /^rcpt_gen_/);

    // 3. record_shift_attendance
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
      fullToken
    );
    assert.equal(attRes.status, 200);
    const attData = (await attRes.json()).result.structuredContent;
    assert.equal(attData.attendance_record.quizScore, 3);
    assert.equal(attData.attendance_record.passed, true);
    assert.match(attData.receipt.id, /^rcpt_att_/);
  });
});

describe("End-to-End Roll-Call REST Workflow (Generate -> Approve -> Sign-Off -> Export)", () => {
  it("generates a briefing, approves it via Supervisor Queue, logs attendance, and exports CSV/Markdown", async () => {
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
    const created = await createRes.json();
    assert.equal(created.briefing.status, "pending_approval");

    const approveRes = await approvePost(
      new Request(`http://localhost:3000/api/briefings/${created.briefing.id}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "approve", reviewerName: "Sgt. Elena Morales" }),
      }),
      { params: Promise.resolve({ id: created.briefing.id }) }
    );
    assert.equal(approveRes.status, 200);
    const approved = await approveRes.json();
    assert.equal(approved.briefing.status, "approved");
    assert.match(approved.receipt.id, /^rcpt_aprv_/);

    const signOffRes = await attendancePost(
      new Request("http://localhost:3000/api/briefings/attendance", {
        method: "POST",
        headers: { "content-type": "application/json" },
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
        )}&format=csv`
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
        )}&format=markdown`
      )
    );
    assert.equal(mdRes.status, 200);
    const mdText = await mdRes.text();
    assert.match(mdText, /# Roll-Call Training Attendance Roster/);
    assert.match(mdText, /Ofc\. Samira Patel/);

    const listRes = await briefingsGet(new Request("http://localhost:3000/api/briefings"));
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(listBody.briefings.some((b) => b.id === created.briefing.id && b.status === "approved"));
  });
});
