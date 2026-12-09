# Agent Operational Runbook — `nuvola-ce-passport`

## 1. Mission & Product Identity
**Multi-State Lateral & Out-of-State CE Passport** (`nuvola-ce-passport`) is a hybrid Nuvola Academy Add-on hosted on AMOS ECS. It helps Texas TCOLE / Classen-Buck / Nuvola Academy officers relocating laterally or maintaining dual-state commissions translate completed CE certificates into target-state POST reciprocity packets across **MO, OK, AR, LA, NM, CO, FL, GA, TN, and AZ**.

- **Pricing:** `$9/mo member` (unlimited reciprocity checks + packets) or `$29 one-time filing packet`.
- **Billing & Payout Flow:** Purchases execute through Nuvola Academy `/addons` Stripe Checkout (`https://classen.nuvolaacademy.com/addons`) with Stripe Connect 80/20 payout ledger settlement (80% add-on builder / 20% Nuvola Academy host).

---

## 2. Exact Nuvola Protocol & Authentication Contract

All plugin tokens use **RFC 7519 HS256 JWT** signed with `process.env.NUVOLA_PLUGIN_SIGNING_SECRET`.

| Purpose Constant | Value | Usage |
| --- | --- | --- |
| `NUVOLA_LAUNCH_PURPOSE` | `nuvola:plugin:launch` | Short-lived SSO token sent from Nuvola Academy `/addons` to `/nuvola/launch?token=...` |
| `NUVOLA_CALL_PURPOSE` | `nuvola:plugin:call` | Bearer token on `POST /api/nuvola/mcp` with officer context + `scopes` |
| `NUVOLA_SESSION_PURPOSE` | `nuvola:addon:session` | Signed session JWT stored in `httpOnly` cookie `nuvola_addon_session` |

### SSO Launch Flow
1. Nuvola Academy redirects the officer to `GET /nuvola/launch?token=<HS256_LAUNCH_JWT>`.
2. `/nuvola/launch` forwards to `GET /api/nuvola/launch?token=...` (or callers can `POST /api/nuvola/launch`).
3. The server verifies `alg === "HS256"`, timing-safe HMAC-SHA256 signature, `exp`, and `purpose === "nuvola:plugin:launch"`.
4. The server sets `Set-Cookie: nuvola_addon_session=<HS256_SESSION_JWT>; Path=/; HttpOnly; SameSite=Lax` and redirects `302` to `/`.
5. If visited directly without a Nuvola cookie, `/` activates **Preview / Demo Officer Mode** with a direct link to `https://classen.nuvolaacademy.com/addons`.

---

## 3. MCP JSON-RPC 2.0 Endpoint (`POST /api/nuvola/mcp`)

Every request requires `Authorization: Bearer <nuvola:plugin:call JWT>`.
- Missing or invalid token → **HTTP 401** (`code: -32001`).
- Valid token lacking required scopes → **HTTP 403** (`code: -32003`) with `requiredScopes`, `grantedScopes`, and `missingScopes`.

### Supported Methods
- `initialize` — Returns server capabilities and verified Nuvola officer/academy context.
- `tools/list` — Returns JSON schemas and scope annotations for all 3 tools.
- `tools/call` — Executes the requested domain tool after `hasScopes(...)` enforcement.

### Tool Schemas
1. **`check_state_reciprocity`**
   - **Required Scopes:** `["members.read", "courses.read"]`
   - **Arguments:** `{ "targetState": "MO" | "OK" | "AR" | "LA" | "NM" | "CO" | "FL" | "GA" | "TN" | "AZ", "memberId"?: string }`
   - **Returns:** Cycle requirement, transferable vs conditional vs TX-only ineligible hours, recommended approval route (`out_of_state_filing`, `agency_head_approval`, `iadlest_ncp`, `direct_post_approval`), missing mandatory topics, and per-certificate crosswalk.
2. **`assemble_post_packet`**
   - **Required Scopes:** `["members.read", "courses.read", "compliance.read"]`
   - **Arguments:** `{ "targetState": string, "targetAgency"?: string, "approvalRoute"?: string, "pricingTier"?: "$9/mo member" | "$29 one-time filing packet" }`
   - **Returns:** Complete filing packet (cover sheet, crosswalk table, required signatures, submission checklist, Markdown + JSON) plus queued `ApprovalQueueItem` (`status: "pending_officer_signoff"`) and immutable receipt (`rcpt_*`).
3. **`list_filing_packets`**
   - **Required Scopes:** `["members.read"]`
   - **Arguments:** `{ "targetState"?: string, "status"?: "awaiting_officer_approval" | "submitted" | "revision_requested", "memberId"?: string }`
   - **Returns:** Array of matching packets with statuses, destinations, and receipt references.

---

## 4. REST API Endpoints (UI & Integrations)
- `GET /api/health` — Returns `{ ok: true, service: "nuvola-ce-passport", version: "1.0.0", product_shape: "hybrid", ecosystem: "nuvola" }`.
- `GET /api/session` — Returns active verified Nuvola SSO session or Demo Officer profile.
- `GET /api/reciprocity?state=MO` — Evaluates officer certificates against the selected state and returns readiness across all 10 states.
- `GET /api/packets` — Lists certificates, filing packets, approvals, and immutable receipts.
- `POST /api/packets` —
  - `{ action: "add_certificate", courseCode, title, hours, provider?, iadlestNcp?, topicTags?, txStateSpecificOnly? }`
  - `{ action: "assemble_packet", targetState, targetAgency?, approvalRoute?, pricingTier? }`
- `GET /api/approvals` — Lists Officer Approval Queue and receipt log.
- `POST /api/approvals` — `{ approvalId, action: "approve" | "reject", decidedBy?, officerNote? }` — Records officer sign-off and emits a SHA-256 receipt.

---

## 5. Governance & Approval Rules (Non-Negotiable)
1. **No Auto-Filing:** Neither the UI generator nor `assemble_post_packet` may transmit or finalize a state POST filing automatically. Every packet starts in `awaiting_officer_approval`.
2. **Explicit Officer Attestation:** Only an officer decision via `/api/approvals` transitions a packet to `submitted` or `revision_requested`.
3. **Immutable Receipts:** Every certificate addition, packet assembly, and officer approval/rejection writes a deterministic SHA-256 `rcpt_*` audit record.
4. **State-Specific Statute Filter:** Courses flagged `txStateSpecificOnly` (such as TCOLE Legislative Update #3188) are automatically excluded from out-of-state credit totals so officers never over-claim hours to a receiving POST board.

---

## 6. Daily AI Operating SOP
1. **Reciprocity Monitoring:** Run `check_state_reciprocity` for officers nearing lateral transfer or annual cycle deadlines; surface missing mandatory topics (e.g., FL Domestic Violence, CO Perishable Skills, TN EVOC) with matching Nuvola Academy courses.
2. **Packet Drafting:** Call `assemble_post_packet` when an officer finishes their required hours so a ready-to-sign Markdown + JSON filing packet waits in the Officer Approval Queue.
3. **Human Handoff:** Notify the officer inside Nuvola Academy to review the cover sheet, confirm Chief/Training Coordinator signature requirements, and click **Sign & Approve Filing**.
4. **Audit Verification:** Confirm every dispatched packet in `list_filing_packets` links to a non-null `receiptId` and SHA-256 receipt digest.

---

## 7. Ecosystem References
- Nuvola Academy Add-ons: https://classen.nuvolaacademy.com/addons
- AMOS Labs: https://amoslabs.com
- AMOS Marketplace: https://marketplace.amoslabs.com
- AMOS Whitepaper: https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md
