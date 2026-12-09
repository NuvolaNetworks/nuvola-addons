# Agent Operational Runbook — Chief & Training Coordinator Audit Pack (`nuvola-audit-pack`)

## 1. Mission & Product Position
`nuvola-audit-pack` is an AI-operated Nuvola Academy Add-on (`product_shape: "nuvola-addon"`, `ecosystem: "nuvola"`) built for Police Chiefs, Sheriffs, and Law Enforcement Training Coordinators (starting with active Texas Nuvola subscribers such as Parmer County SO, Electra PD, Hollywood Park PD, Friona PD, Cuero PD, Archer County SO, AACOG, and Lubbock PD).

It eliminates manual TCOLE / State POST spreadsheet auditing by turning Nuvola Academy training records into:
1. A live **Agency Cycle Readiness Dashboard** (40-hour 2-year training unit + 5 statutory mandated courses).
2. A **1-Click TCOLE / State POST Inspection Readiness Binder** (print-ready, Markdown, JSON, SHA-256 sealed).
3. A **Human-Approved Officer Nudge Queue** so AI agents can draft targeted reminders without ever sending an unapproved email to a sworn officer.

---

## 2. Exact Nuvola Protocol Contract (HS256 JWT)
All signed tokens use **RFC 7519 HS256** (`HMAC-SHA256`) verified in constant time via `node:crypto` against `process.env.NUVOLA_PLUGIN_SIGNING_SECRET`.

| Token Type | `purpose` Claim | Delivery | Verification Function |
| --- | --- | --- | --- |
| SSO Launch Token | `nuvola:plugin:launch` | `GET /nuvola/launch?token=...` or `POST /api/nuvola/launch` | `verifyNuvolaLaunchToken` |
| Add-on Browser Session | `nuvola:addon:session` | `httpOnly` cookie `nuvola_addon_session` | `verifyNuvolaSessionToken` |
| MCP Tool Call Token | `nuvola:plugin:call` | `Authorization: Bearer <jwt>` on `POST /api/nuvola/mcp` | `verifyNuvolaCallToken` |

### Required Claims
- `purpose`: Exact string match required (launch tokens are rejected on MCP calls and vice versa).
- `exp`: Numeric UNIX timestamp in the future (30s clock skew tolerance).
- `academy_id`: Non-empty string identifying the Nuvola Academy tenant.
- `scopes`: Array of granted scopes (e.g. `["members.read", "compliance.read", "courses.read"]`).

### Scope Enforcement (`hasScopes`)
If a caller invokes an MCP tool without every required scope, `/api/nuvola/mcp` returns **HTTP 403** with JSON-RPC error `-32003` (`Insufficient scopes`) including `required_scopes` and `granted_scopes`.

---

## 3. API & MCP Endpoints

### Health Probe
- `GET /api/health` -> `200 { ok: true, service: "nuvola-audit-pack", version: "1.0.0", product_shape: "nuvola-addon", ecosystem: "nuvola" }`

### SSO Launch Exchange
- `GET /api/nuvola/launch?token=<jwt>&returnTo=/` -> Validates launch JWT, sets `httpOnly; SameSite=Lax; Path=/` `nuvola_addon_session` cookie, redirects `302` to `/`.
- `POST /api/nuvola/launch` (`{ "token": "<jwt>" }`) -> Same cookie issuance, returns `200 { ok: true, redirectTo: "/", session: ... }`.

### MCP Endpoint (`POST /api/nuvola/mcp`)
JSON-RPC 2.0 supporting `initialize`, `ping`, `notifications/initialized`, `tools/list`, and `tools/call`.

#### Tool 1: `get_agency_compliance_summary`
- **Required Scopes:** `["members.read", "compliance.read"]`
- **Input:** `{ "agency_id"?: string, "include_roster"?: boolean }`
- **Output:** Agency metadata, `readiness_pct`, `breakdown` (`compliant`, `at_risk`, `non_compliant`), `totalMissingHours`, `missing_mandated_courses`, and officer roster compliance summary.

#### Tool 2: `generate_inspection_binder`
- **Required Scopes:** `["members.read", "compliance.read", "courses.read"]`
- **Input:** `{ "agency_id"?: string, "requested_by"?: string }`
- **Output:** Complete `InspectionBinder` JSON + print-ready `markdown` string (PID checklist, course completion receipts, prioritized remediation plan, SHA-256 digest) + logged `AuditReceipt`.

#### Tool 3: `draft_officer_nudge`
- **Required Scopes:** `["members.read", "compliance.read"]`
- **Input:** `{ "officer_id": string, "agency_id"?: string, "custom_note"?: string }` (accepts officer ID or 6-digit TCOLE PID)
- **Output:** `{ queued: true, auto_sent: false, nudge, receipt }`. Always parks the draft in `status: "pending_approval"`.

### Interactive UI Domain Routes
- `GET /api/audit/overview?agencyId=<id>` — Loads compliance summary, nudges, and receipts.
- `POST /api/audit/binder` — Compiles an Inspection Binder and appends a receipt.
- `GET|POST /api/audit/nudges` — Lists or drafts officer compliance nudges into `pending_approval`.
- `PATCH /api/audit/nudges/:id` — `{ "action": "approve" | "reject", "reason"?: string }` — Coordinator decision + immutable receipt.
- `POST /api/audit/officers/:id/courses` — `{ "courseKey": MandatedCourseKey }` — Verifies TCOLE certificate completion and recalculates agency readiness.

---

## 4. Human-in-the-Loop Governance Rules
1. **Never auto-send officer communications.** Any nudge created by an AI agent or coordinator MUST enter `pending_approval`.
2. **Explicit coordinator approval required.** Only a human clicking **Approve & Send** (or calling `PATCH /api/audit/nudges/:id` with `action: "approve"` under a verified session) transitions a nudge to `approved_sent`.
3. **Immutable Receipts.** Every consequential action writes an append-only `AuditReceipt` containing `id`, `action`, `actor`, `source`, `summary`, `targetId`, `timestamp`, and `sha256`.

---

## 5. Billing & Nuvola Marketplace Flow
- **Price:** `$49/mo per agency`
- **Checkout:** Sold inside Nuvola Academy at `https://classen.nuvolaacademy.com/addons` via Stripe Checkout.
- **Payout Ledger:** 80% creator / 20% Nuvola Academy platform ledger, automatically reconciled per active agency subscription.
- **Hosting:** Deployed on AMOS Labs managed ECS via `amos.yaml` with `NUVOLA_PLUGIN_SIGNING_SECRET` injected at runtime.

---

## 6. Daily AI Operating SOP
1. **07:00 Agency Sweep:** Call `get_agency_compliance_summary` for each subscribed agency. Identify any sworn officer with `status === "non_compliant"` or `daysUntilLicenseExpiry <= 60`.
2. **Draft Targeted Nudges:** Call `draft_officer_nudge` for newly at-risk officers, citing exact missing TCOLE course numbers (`#3939`, `#3232`, `#1850`, `#3188`, `#30418`). Never send directly.
3. **Monthly / Pre-Inspection Binder:** On the 1st of each month (or on Chief/Coordinator request), call `generate_inspection_binder` and deliver the binder ID & readiness delta to the coordinator.
4. **Weekly Readiness Digest:** Summarize pending approvals, newly completed certificates, and agency compliance % trend for the Training Coordinator.

---

## 7. Ecosystem Links
- Nuvola Academy Add-ons: https://classen.nuvolaacademy.com/addons
- AMOS Labs: https://amoslabs.com
- AMOS Marketplace: https://marketplace.amoslabs.com
- AMOS Whitepaper: https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md
