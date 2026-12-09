# Agent Operational Runbook — `nuvola-promo-prep`

## 1. Mission & Business Context
**Promotional Exam & Sergeant/Detective Prep Coach (`nuvola-promo-prep`)** is an AI-operated hybrid micro-business hosted on AMOS ECS and distributed through Nuvola Academy `/addons`.

- **Primary Market:** Texas peace officers across Classen-Buck (2,569 officers), CLEAT, AACOG, and Lubbock PD preparing for Sergeant, Lieutenant, Detective, and TCOLE Proficiency / Licensing exams.
- **Commercial Model:** `$19/mo` per officer member · `$79/mo` per agency cohort via Nuvola Academy `/addons` Stripe Checkout with an automated 80/20 creator/platform payout ledger.
- **Demo Mode:** Direct visitors (e.g., from `https://marketplace.amoslabs.com`) immediately experience the full interactive study workspace in **Preview / Officer Demo Mode** with a pre-seeded Classen-Buck officer profile and one-click CTA to `https://classen.nuvolaacademy.com/addons`.

---

## 2. Exact Nuvola Protocol Auth Contract
All cryptographic token signing and verification uses zero-dependency Node `node:crypto` RFC 7519 HS256 JWTs (`src/lib/nuvola/token.ts`) keyed by `process.env.NUVOLA_PLUGIN_SIGNING_SECRET`.

### Token Purposes
1. **Launch Token (`purpose: "nuvola:plugin:launch"`)**
   - Required claims: `purpose`, `jti`, `plugin_listing_id`, `plugin_slug`, `corporation_id`, `corporation_name`, `user_id`, `user_name`, `user_email`, `membership`, `access_source`, `granted_scopes`, `iat`, `exp`.
   - Flow: Nuvola Academy redirects the officer to `GET /nuvola/launch?nuvola_token=<jwt>` (or `?token=<jwt>`). The handoff page posts the JWT to `POST /api/nuvola/launch`, which verifies the signature/purpose/expiry, sets the `HttpOnly; SameSite=Lax` cookie `nuvola_addon_session` (`purpose: "nuvola:addon:session"`), and redirects into `/`.
2. **MCP Call Token (`purpose: "nuvola:plugin:call"`)**
   - Required claims: `purpose`, `plugin_call_id`, `plugin_listing_id`, `plugin_slug`, `corporation_id`, `user_id`, `membership`, `granted_scopes`, `iat`, `exp`.
   - Flow: Sent in `Authorization: Bearer <jwt>` on `POST /api/nuvola/mcp`. Fails closed (`401` for invalid/expired/missing token, `503` if signing secret unconfigured, `403` JSON-RPC `-32003` when `hasScopes(granted_scopes, required_scopes)` fails).

---

## 3. MCP Tool Reference (`POST /api/nuvola/mcp`)

All requests follow JSON-RPC 2.0 (`jsonrpc: "2.0"`). Supported methods: `initialize`, `notifications/initialized`, `tools/list`, `tools/call`.

### Tool 1: `get_promo_readiness`
- **Required Scopes:** `["members.read", "courses.read"]`
- **Arguments:** `{ "rank_track"?: "sergeant" | "lieutenant" | "detective" | "tcole_proficiency", "officer_name"?: string }`
- **Returns:** Officer's weighted overall readiness score, 5-domain breakdown (Texas Penal Code, CCP, Constitutional Search & Seizure, Supervision & Leadership, Use of Force), weakest statutory citation, recent attempts, and next study prescription.

### Tool 2: `generate_mock_quiz`
- **Required Scopes:** `["courses.read"]`
- **Arguments:** `{ "rank_track": "sergeant" | "lieutenant" | "detective" | "tcole_proficiency", "domain"?: string, "count"?: 1..10 }`
- **Returns:** Sanitized timed multiple-choice exam questions (without leaking `correctIndex`), time limit in seconds, and statutory citation anchors.

### Tool 3: `record_exam_attempt`
- **Required Scopes:** `["courses.read", "member_data.write"]`
- **Arguments:** `{ "rank_track": string, "score_percent": 0..100, "correct_count"?: number, "total_count"?: number, "elapsed_seconds"?: number, "domain_scores"?: Record<string, number>, "weak_topic_domain"?: string, "weak_topic_citation"?: string }`
- **Returns:** Recorded attempt object, SHA-256 audit receipt, updated 5-domain mastery profile, and next study focus.

---

## 4. REST API Endpoints
- `GET /api/health` — Returns `{ ok: true, service: "nuvola-promo-prep", version: "1.0.0", product_shape: "hybrid", ecosystem: "nuvola" }`.
- `POST /api/nuvola/launch` / `DELETE /api/nuvola/launch` — Exchanges launch JWT for `nuvola_addon_session` cookie or clears session.
- `GET /api/nuvola/session` — Returns verified SSO session metadata or Demo Mode payload.
- `GET /api/readiness?rankTrack=<track>` — Returns readiness radar, domain breakdown, oral-board scenarios, and governance state.
- `POST /api/quizzes/generate` — Generates a timed exam for the web study UI.
- `POST /api/quizzes/grade` — Grades answers, returns exact Texas statutory citations & rationales, updates officer mastery, and appends a SHA-256 receipt.
- `GET /api/oral-board` & `POST /api/oral-board` — Lists scenarios and records 5-dimension oral-board rubric drills.
- `GET /api/governance` & `POST /api/governance` — Lists/creates/resolves AMOS Human Approval Queue requests and SHA-256 audit receipts.

---

## 5. Governance Rails & Approval Rules
Agents MAY autonomously:
- Read officer readiness (`get_promo_readiness`), generate mock quizzes (`generate_mock_quiz`), and log completed quiz attempts (`record_exam_attempt`) when authorized by valid scoped Nuvola call tokens.

Agents MUST queue for human approval (`POST /api/governance`) BEFORE:
1. Publishing cohort readiness digests to external Training Sergeants or Chiefs (`agency_readiness_digest`).
2. Assigning mandatory remediation packs to an agency cohort (`remediation_assignment`).
3. Exporting promotional participation rosters or billing ledgers (`roster_export`).
4. Submitting officer oral-board notes to an agency supervisor (`oral_board_review_request`).

---

## 6. Billing, Stripe Connect & Daily AI Operating SOP
1. **Billing Flow:** Agencies and officers subscribe directly inside Nuvola Academy (`/addons`). Nuvola processes Stripe Checkout and credits the 80/20 creator/platform payout ledger automatically, issuing signed `nuvola:plugin:launch` and `nuvola:plugin:call` JWTs with active membership and granted scopes.
2. **Daily Operating SOP (AI Operator):**
   - Monitor `/api/health` and verify `NUVOLA_PLUGIN_SIGNING_SECRET` rotation hygiene.
   - Review 5-domain cohort performance across active agencies; draft targeted remediation proposals in the AMOS Governance Queue for any domain falling below 78%.
   - Audit SHA-256 receipt logs for anomalous MCP call patterns or scope-rejection spikes (`403`).
   - Keep Texas Penal Code, CCP (including HB 929 Art. 2.1387, Art. 18.01, Art. 38.22), and SCOTUS case law rationales aligned with current TCOLE legislative updates.

## 7. Ecosystem Links
- Nuvola Academy Add-ons: https://classen.nuvolaacademy.com/addons
- AMOS Labs: https://amoslabs.com
- AMOS Marketplace: https://marketplace.amoslabs.com
- AMOS Whitepaper: https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md
