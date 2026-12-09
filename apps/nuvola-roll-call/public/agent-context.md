# Agent Operational Context — `nuvola-roll-call`

## 1. Service Identity & Commercial Model
- **Service Name:** Roll-Call Briefing & Shift Training Generator (`nuvola-roll-call`)
- **Product Shape:** `nuvola-addon`
- **Hosting:** AMOS ECS (`amos.yaml`, port `3000`, health check `/api/health`)
- **Commerce & Payout Flow:** Purchased by law enforcement supervisors and agencies inside Nuvola Academy (`https://classen.nuvolaacademy.com/addons`) via Stripe Checkout (`$29/mo supervisor` or `$79/mo department`). Revenue is settled through the Nuvola 80/20 add-on payout ledger.
- **Standalone Preview Mode:** Direct visitors without a signed Nuvola SSO launch token enter Preview / Demo Supervisor Mode with realistic pre-seeded TCOLE briefings and a direct upgrade link to `https://classen.nuvolaacademy.com/addons`.

## 2. Authentication & Nuvola Protocol Contract
All cryptographic tokens use RFC 7519 HS256 (`HMAC-SHA256`) verified in constant time (`crypto.timingSafeEqual`) with `process.env.NUVOLA_PLUGIN_SIGNING_SECRET`:

1. **SSO Launch Handshake (`GET /nuvola/launch?token=<jwt>` -> `GET/POST /api/nuvola/launch`)**
   - Verifies JWT with `purpose: "nuvola:plugin:launch"`, valid `iat`/`exp`, and required claims (`jti`, `user_id`, `corporation_id`, `plugin_slug`, `granted_scopes`).
   - Mints a signed `purpose: "nuvola:addon:session"` JWT stored in an `httpOnly`, `SameSite=Lax` cookie named `nuvola_addon_session` (`Max-Age=28800`), then redirects `302` to `/`.
2. **MCP Server-to-Server Call (`POST /api/nuvola/mcp`)**
   - Requires header `Authorization: Bearer <jwt>` signed with `purpose: "nuvola:plugin:call"`.
   - Enforces per-tool scope authorization via `hasScopes(claims.granted_scopes, tool.requiredScopes)`.
   - Missing/invalid JWT returns HTTP `401`; missing scope returns HTTP `403` with JSON-RPC error code `-32003` and `{ required_scopes, granted_scopes, tool }`.

## 3. REST API Endpoints
| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness probe returning `{ ok: true, service: "nuvola-roll-call", version: "1.0.0", product_shape: "nuvola-addon", ecosystem: "nuvola" }` |
| `GET/POST` | `/api/nuvola/launch` | Exchanges `nuvola:plugin:launch` JWT for `nuvola_addon_session` cookie |
| `GET/DELETE` | `/api/nuvola/session` | Inspects active supervisor context or clears session cookie |
| `GET/POST` | `/api/nuvola/mcp` | JSON-RPC 2.0 MCP endpoint (`initialize`, `tools/list`, `tools/call`) |
| `GET` | `/api/briefings` | Lists briefings, attendance, receipts, and stats (`?topic=&status=&search=`) |
| `POST` | `/api/briefings` | Generates a new 5-minute roll-call briefing card parked in `pending_approval` |
| `POST` | `/api/briefings/:id/approve` | Approves (`action: "approve"`) or archives (`action: "reject"`) a pending briefing |
| `GET` | `/api/briefings/attendance` | Lists attendance JSON or exports downloadable roster (`?briefingId=&format=csv|markdown`) |
| `POST` | `/api/briefings/attendance` | Records officer badge/name sign-off, grades 3-question quiz, returns receipt |

## 4. MCP Tool Schemas (`POST /api/nuvola/mcp`)

### `list_roll_call_briefings`
- **Required Scopes:** `["courses.read"]`
- **Arguments:**
  - `topic` (optional enum): `all | legislative_update | use_of_force | search_seizure | crisis_intervention | de_escalation | officer_wellness`
  - `status` (optional enum): `all | approved | pending_approval | archived`
  - `search` (optional string)
- **Behavior:** Returns matching 5-minute roll-call cards and logs an `mcp.tool_called` receipt.

### `generate_shift_briefing`
- **Required Scopes:** `["courses.read", "member_data.write"]`
- **Arguments:**
  - `topic` (required enum): topic slug
  - `focus_area` (required string): specific statutory/tactical focus
  - `title` (optional string)
  - `jurisdiction` (optional string, default `"Texas / TCOLE"`)
  - `statutory_focus` (optional string)
  - `target_shifts` (optional string[])
- **Governance Rule:** ALWAYS creates the briefing in `status: "pending_approval"` inside the Supervisor Approval Queue. Never auto-publishes to patrol squads.

### `record_shift_attendance`
- **Required Scopes:** `["members.read", "member_data.write"]`
- **Arguments:**
  - `briefing_id` (required string)
  - `badge_number` (required string)
  - `officer_name` (required string)
  - `shift_name` (optional string, default `"Alpha Shift (0600-1400)"`)
  - `squad` (optional string)
  - `answers` (required integer[3], values `0..3`)
- **Behavior:** Grades the 3-question sign-off check (passing score >= 2/3), stores the attendance record, emits `rcpt_att_*`, and returns the updated shift summary.

## 5. Governance Rails & Daily AI Operator SOP
1. **Morning Legislative & Policy Scan (0500 local):** Query `list_roll_call_briefings` to check coverage gaps across active TCOLE mandates (`legislative_update`, `use_of_force`, `search_seizure`, `crisis_intervention`, `de_escalation`).
2. **Drafting New 5-Minute Briefings:** Call `generate_shift_briefing` for any new bill effective date or department policy memo. Verify that the output lands in `pending_approval` and notify the on-duty Sergeant or Training Coordinator.
3. **Human-in-the-Loop Gate:** Wait for explicit Sergeant approval (`POST /api/briefings/:id/approve`) before distributing printed or digital cards to Alpha/Bravo/Charlie shifts.
4. **Shift Completion Audit:** After each roll call, log officer completions via `record_shift_attendance` (or supervisor UI), flag scores below `2/3` for FTO remediation, and export CSV/Markdown rosters for TCOLE audit binders.

## 6. Ecosystem References
- Nuvola Academy Add-ons: https://classen.nuvolaacademy.com/addons
- AMOS Labs: https://amoslabs.com
- AMOS Marketplace: https://marketplace.amoslabs.com
- AMOS Whitepaper: https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md
