# Chief & Training Coordinator Audit Pack (`nuvola-audit-pack`)

An in-platform **Nuvola Academy Add-on** (`$49/mo per agency`) built for Police Chiefs, Sheriffs, and Law Enforcement Training Coordinators who need **1-click TCOLE / State POST inspection readiness binders**, sworn officer cycle compliance tracking, and human-approved officer compliance nudges.

---

## Features

- **Nuvola Academy HS256 SSO Launch (`/nuvola/launch` & `/api/nuvola/launch`):** Verifies signed RFC 7519 HS256 `nuvola:plugin:launch` tokens via `node:crypto` (`timingSafeEqual`), issues an `httpOnly` `nuvola_addon_session` cookie (`nuvola:addon:session`), and scopes the dashboard to the authenticated agency. Direct visits without a token cleanly open **Preview / Demo Agency Mode** (pre-seeded with Texas TCOLE agencies including Parmer County SO, Electra PD, Hollywood Park PD, and Archer County SO).
- **Scoped JSON-RPC 2.0 MCP Server (`/api/nuvola/mcp`):** Authenticates `Authorization: Bearer <HS256 nuvola:plugin:call JWT>` tokens and enforces per-tool scopes (`403` on missing scopes) across 3 domain tools:
  - `get_agency_compliance_summary` (`members.read`, `compliance.read`)
  - `generate_inspection_binder` (`members.read`, `compliance.read`, `courses.read`)
  - `draft_officer_nudge` (`members.read`, `compliance.read`) — parks drafts in `pending_approval`; never auto-sends.
- **Agency Cycle Readiness Dashboard (`/`):**
  - 4-card KPI Strip (Roster Compliance %, Officers At Risk / Non-Compliant, Missing Mandated Hours, Pending Officer Nudges)
  - Sworn Officer Roster & Statutory Mandated Course Matrix (`#3939` Cultural Diversity, `#3232` Special Investigative Topics, `#1850` Crisis Intervention Training, `#3188` State & Federal Law Update, `#30418` Civilian Interaction Training) with interactive certificate verification
  - **1-Click TCOLE / State POST Inspection Binder** modal with print-ready (`window.print()`) executive report, Markdown (`.md`) export, JSON (`.json`) export, and SHA-256 integrity sealing
  - **Training Coordinator Approval Queue & Immutable Audit Receipt Log** enforcing zero auto-send governance

---

## Local Development

```bash
npm install
export NUVOLA_PLUGIN_SIGNING_SECRET="dev-local-nuvola-secret"
npm run dev
```

Visit `http://localhost:3000` (Preview / Demo Agency Mode) or test SSO launch at `http://localhost:3000/nuvola/launch`.

---

## Test, Lint & Build

```bash
npm test       # node --experimental-strip-types --test tests/*.test.mjs
npm run lint   # eslint
npm run build  # next build (standalone output)
```

---

## AMOS Managed ECS Deployment

This repository includes `amos.yaml` and a multi-stage `Dockerfile` based on `public.ecr.aws/docker/library/node:20-alpine`:

```yaml
name: nuvola-audit-pack
services:
  - name: web
    dockerfile: Dockerfile
    public: true
    port: 3000
    health_check:
      path: /api/health
    secrets:
      - NUVOLA_PLUGIN_SIGNING_SECRET
```

Configure `NUVOLA_PLUGIN_SIGNING_SECRET` in AMOS secrets to match the shared signing secret configured in `NuvolaNetworks/nuvola_academy`.

---

## Agent-Readable Discovery & Ecosystem Links

- Agent Card: `/.well-known/agent.json`
- AI Orientation: `/llms.txt`
- Operational Runbook: `/agent-context.md`
- Nuvola Academy Add-ons Marketplace: https://classen.nuvolaacademy.com/addons
- AMOS Labs: https://amoslabs.com
- AMOS Marketplace: https://marketplace.amoslabs.com
- AMOS Whitepaper: https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md
