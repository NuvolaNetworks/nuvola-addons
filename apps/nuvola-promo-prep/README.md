# `nuvola-promo-prep` — Promotional Exam & Sergeant/Detective Prep Coach

**Hybrid Nuvola Academy Add-on + AMOS ECS Micro-Business** built for Texas peace officers across Classen-Buck (2,569 officers), CLEAT, AACOG, and Lubbock PD preparing for **Sergeant**, **Lieutenant**, **Detective**, and **TCOLE Proficiency** promotional exams.

- **Product Shape:** `hybrid` (interactive Next.js 16 study UI + signed HS256 Nuvola SSO + scoped JSON-RPC 2.0 MCP server)
- **Ecosystem:** `nuvola` (hosted on AMOS ECS, sold through Nuvola Academy `/addons` Stripe Checkout with 80/20 payout ledger)
- **Pricing:** `$19/mo member · $79/mo agency`

---

## Architecture

| Layer | Implementation |
| --- | --- |
| Framework | Next.js 16 (App Router, TypeScript, `output: "standalone"`), React 19, Tailwind CSS v4, Lucide icons |
| Nuvola SSO & Call Auth | Zero-dependency RFC 7519 HS256 JWT (`src/lib/nuvola/token.ts` using `node:crypto` + `timingSafeEqual`) |
| Launch Handoff | `GET /nuvola/launch?nuvola_token=...` → `POST /api/nuvola/launch` → `HttpOnly` `nuvola_addon_session` cookie |
| Scoped MCP Server | `POST /api/nuvola/mcp` (JSON-RPC 2.0: `initialize`, `tools/list`, `tools/call`) with `hasScopes` 403 enforcement |
| Domain Engine | 4 rank tracks, 5 Texas law enforcement domains, 20 statutory questions, 5-dimension oral-board rubrics |
| Governance Rails | Live AMOS Human Approval Queue & SHA-256 Immutable Receipt Log (`/api/governance`) |

### MCP Tools Exposed (`/api/nuvola/mcp`)
1. `get_promo_readiness` — scopes: `["members.read", "courses.read"]`
2. `generate_mock_quiz` — scopes: `["courses.read"]`
3. `record_exam_attempt` — scopes: `["courses.read", "member_data.write"]`

---

## Local Development

```bash
npm install
export NUVOLA_PLUGIN_SIGNING_SECRET="dev-local-nuvola-secret"
npm run dev
```

Open `http://localhost:3000` (runs immediately in **Preview / Officer Demo Mode** when visited without a signed Nuvola token).

### Verification Suite

```bash
npm test          # node --experimental-strip-types --test tests/*.test.mjs
npm run lint      # ESLint (Next.js 16 + TypeScript)
npm run build     # Next.js standalone production build
```

---

## AMOS ECS Deployment

Deployment manifest (`amos.yaml`) configures port `3000`, `/api/health` probe, and the `NUVOLA_PLUGIN_SIGNING_SECRET` runtime secret. The multi-stage `Dockerfile` builds from `public.ecr.aws/docker/library/node:20-alpine` to avoid Docker Hub rate limits in AWS CodeBuild.

---

## Agent-Readable Discovery & Ecosystem Links
- Agent Card: [`public/.well-known/agent.json`](public/.well-known/agent.json) (`/.well-known/agent.json`)
- LLM Orientation: [`public/llms.txt`](public/llms.txt) (`/llms.txt`)
- Agent Operational Runbook: [`public/agent-context.md`](public/agent-context.md) (`/agent-context.md`)
- Nuvola Academy Add-ons: https://classen.nuvolaacademy.com/addons
- AMOS Labs: https://amoslabs.com
- AMOS Marketplace: https://marketplace.amoslabs.com
- AMOS Whitepaper: https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md
