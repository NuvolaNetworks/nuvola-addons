# Agent Operational Runbook — `nuvola-instructor-studio`

## 1. Service Identity & Product Shape
- **Name:** Instructor Course Studio & Demand Radar
- **Slug:** `nuvola-instructor-studio`
- **Product Shape:** `hybrid` (standalone Next.js 16 workspace + Nuvola Academy `/addons` HS256 SSO + scoped MCP JSON-RPC 2.0 endpoint)
- **Ecosystem:** `nuvola` (deployed on AMOS Labs ECS)
- **Target Buyer:** Law enforcement subject-matter experts (SMEs) and TCOLE/POST instructors contributing continuing-education courses to the Nuvola Instructor Revenue Pool (15% revenue share + expert review bounties).

## 2. Authentication & Nuvola Protocol Contract
All cryptographic tokens use **RFC 7519 HS256 JWT** signed with `NUVOLA_PLUGIN_SIGNING_SECRET`.

### A. Browser SSO Launch (`nuvola:plugin:launch`)
1. Nuvola Academy redirects or iframes `/nuvola/launch?token=<jwt>`.
2. `/api/nuvola/launch` (`GET` or `POST`) verifies:
   - `alg === "HS256"`
   - Valid HMAC-SHA256 signature via constant-time comparison (`timingSafeEqual`)
   - Unexpired `exp` (30s clock skew tolerance)
   - `purpose === "nuvola:plugin:launch"`
   - Non-empty `academy_id` (or `academy_slug`)
3. On success, sets `HttpOnly; SameSite=Lax; Path=/` cookie `nuvola_addon_session` signed with `purpose: "nuvola:addon:session"` (8-hour TTL) and redirects to `/`.
4. Direct visits without a session cookie enter **Preview / Demo Instructor Mode** with a link to `https://classen.nuvolaacademy.com/addons`.

### B. Server-to-Server / Agent MCP Calls (`nuvola:plugin:call`)
- Endpoint: `POST /api/nuvola/mcp`
- Header: `Authorization: Bearer <HS256_JWT>`
- Required JWT claim: `purpose === "nuvola:plugin:call"` and `scopes: string[]`.
- Missing/invalid token -> HTTP `401` JSON-RPC error `-32001`.
- Missing required scope for a tool -> HTTP `403` JSON-RPC error `-32003` with `{ code: "insufficient_scope", requiredScopes, grantedScopes }`.

## 3. MCP Tool Reference (`POST /api/nuvola/mcp`)

### `get_course_demand_radar`
- **Required scopes:** `["courses.read"]`
- **Arguments:** `{ subjectArea?: string, urgency?: "all"|"critical"|"high"|"rising", minDemandScore?: number, limit?: number }`
- **Returns:** Ranked unfulfilled TCOLE/POST course demand gaps with learner/agency request counts, target CE hours, statutory hooks, review bounty, and estimated monthly pool revenue share.

### `scaffold_tcole_syllabus`
- **Required scopes:** `["courses.read", "member_data.write"]`
- **Arguments:** `{ demandId?: string, title?: string, tcoleSubjectArea?: string, targetCeHours?: number, outlineNotes?: string, targetAudience?: string }`
- **Returns:** Newly created `CourseDraft` (`status: "draft"`) containing >=4 measurable learning objectives, timed modules matching 55 min/CE hr pacing, Texas/federal statutory references, a 10-question exam bank with rationales, and live TCOLE compliance report.

### `queue_course_submission`
- **Required scopes:** `["courses.read", "member_data.write"]`
- **Arguments:** `{ draftId: string, notes?: string }`
- **Behavior:** Runs the 4-gate TCOLE compliance audit (`learning_objectives`, `hour_math`, `quiz_coverage`, `statutory_citations`). If all 4 gates pass (`readyForSubmission === true`), parks the draft in `status: "pending_approval"` inside the Instructor Approval Queue.
- **Governance Rail:** **NEVER auto-publishes** and NEVER bypasses human SME sign-off.

## 4. REST API Endpoints
- `GET /api/health` — ECS liveness probe (`{ ok: true, service: "nuvola-instructor-studio", version: "1.0.0", product_shape: "hybrid", ecosystem: "nuvola" }`)
- `GET /api/nuvola/session` — Returns active SSO session context or Demo Preview metadata
- `GET /api/demand` — Returns ranked Demand Radar items and studio KPI summary
- `GET /api/drafts` — Lists all course drafts, immutable submission receipts, and summary
- `POST /api/drafts` — Scaffolds a new TCOLE course draft from a `demandId` or custom outline
- `PATCH /api/drafts` — Supports:
  - `action: "update"` — Persists studio edits and recalculates live TCOLE compliance
  - `action: "park_for_approval"` — Validates TCOLE checklist and moves draft to `pending_approval`
  - `action: "approve_and_queue"` — Explicit human SME sign-off; moves draft to `queued_for_nuvola_review` and emits an immutable SHA-256 `SubmissionReceipt` (`NUV-REV-...`)
  - `action: "request_changes"` — Returns draft to `changes_requested` with audit receipt

## 5. Billing & Stripe Connect Economics
- **Standard Instructor Plan:** `$19/mo` via Nuvola Academy `/addons` Stripe Checkout (80% add-on creator / 20% Nuvola platform ledger).
- **Nuvola Instructor Pool SME Waiver:** Waived ($0/mo) for active Nuvola Instructor Pool SMEs who earn 15% revenue share across course completions plus per-course expert review bounties ($200–$350).

## 6. Daily AI Operating SOP
1. **07:00 CST — Demand Radar Refresh:** Call `get_course_demand_radar` (`minDemandScore: 85`) to identify top unserved Texas legislative and patrol CE gaps.
2. **08:00 CST — Draft Scaffolding:** For instructors requesting a draft, call `scaffold_tcole_syllabus` using the target `demandId` and desired CE hours.
3. **Compliance Verification:** Verify all 4 TCOLE gates score 100/100 (especially >=50 min/CE hr math and >=2 formal Texas/federal citations).
4. **Approval Parking:** Call `queue_course_submission` to park ready courses in `pending_approval` with clear reviewer notes.
5. **Human Sign-Off:** Notify the SME instructor to review the syllabus & 10-question exam bank in the Approval Queue UI and explicitly click **Approve & Queue for Nuvola Review** to generate the immutable SHA-256 submission receipt.
