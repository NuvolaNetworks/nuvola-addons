# Multi-State Lateral & Out-of-State CE Passport (`nuvola-ce-passport`)

A production-ready **Nuvola Academy Add-on** (hybrid Next.js 16 + signed HS256 SSO + scoped JSON-RPC 2.0 MCP server) helping peace officers licensed in multiple states, lateral transfers relocating across state lines, and out-of-state officers completing Classen-Buck / Nuvola Academy courses map TCOLE/Nuvola continuing education credit against **10 target state POST boards** (`MO`, `OK`, `AR`, `LA`, `NM`, `CO`, `FL`, `GA`, `TN`, `AZ`) and assemble **officer-approved POST filing packets**.

- **Product Shape:** `hybrid` (standalone interactive UI + Nuvola Academy `/addons` SSO & MCP)
- **Ecosystem:** `nuvola` (hosted on AMOS ECS; sold via Nuvola Academy `/addons` Stripe Checkout with 80/20 payout ledger)
- **Pricing:** `$9/mo member · $29 one-time filing packet`

---

## Architecture

- **Framework:** Next.js 16 (App Router, `output: "standalone"`), React 19, TypeScript, Tailwind CSS v4, Lucide icons
- **Nuvola Protocol (`src/lib/nuvola/token.ts`):**
  - Exact RFC 7519 HS256 JWT verification via `node:crypto` (`timingSafeEqual`)
  - Purposes: `nuvola:plugin:launch`, `nuvola:plugin:call`, `nuvola:addon:session`
  - Cookie: `httpOnly` `nuvola_addon_session`
  - Secret: `NUVOLA_PLUGIN_SIGNING_SECRET`
  - Scoped enforcement helper: `hasScopes(granted, required)`
- **SSO Launch:** `GET /nuvola/launch?token=...` → `GET /api/nuvola/launch` sets `httpOnly` `nuvola_addon_session` cookie and redirects to `/` (with clean Preview / Demo Officer Mode banner when opened directly)
- **MCP Endpoint (`POST /api/nuvola/mcp`):**
  - Verifies `Authorization: Bearer <nuvola:plugin:call JWT>` (401 on invalid/missing token, 403 on missing scopes)
  - Tools:
    - `check_state_reciprocity` (`["members.read", "courses.read"]`)
    - `assemble_post_packet` (`["members.read", "courses.read", "compliance.read"]`)
    - `list_filing_packets` (`["members.read"]`)
- **Governance Guardrail:** Assembled POST filing packets are always parked in the **Officer Approval Queue** (`awaiting_officer_approval`) and never auto-submitted without explicit officer sign-off, emitting an immutable SHA-256 `rcpt_*` audit receipt on every decision.

---

## Local Development

```bash
npm install
export NUVOLA_PLUGIN_SIGNING_SECRET="dev-local-signing-secret"
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Verification

```bash
npm test          # node --experimental-strip-types --test tests/*.test.mjs
npm run lint      # eslint
npm run build     # next build (standalone)
```

---

## AMOS ECS Deployment

Deployment is defined in [`amos.yaml`](./amos.yaml) and [`Dockerfile`](./Dockerfile) (multi-stage build using `public.ecr.aws/docker/library/node:20-alpine`, port `3000`, health check `/api/health`, secret `NUVOLA_PLUGIN_SIGNING_SECRET`).

---

## Agent-Readable Discovery & Ecosystem Links

- Agent Card: [`public/.well-known/agent.json`](./public/.well-known/agent.json) (`/.well-known/agent.json`)
- LLM Orientation: [`public/llms.txt`](./public/llms.txt) (`/llms.txt`)
- Agent Operational Runbook: [`public/agent-context.md`](./public/agent-context.md) (`/agent-context.md`)
- Nuvola Academy Add-ons: https://classen.nuvolaacademy.com/addons
- AMOS Labs: https://amoslabs.com
- AMOS Marketplace: https://marketplace.amoslabs.com
- AMOS Whitepaper: https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md
