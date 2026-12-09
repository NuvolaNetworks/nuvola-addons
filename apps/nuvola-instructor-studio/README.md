# Instructor Course Studio & Demand Radar (`nuvola-instructor-studio`)

A production-grade **Nuvola Academy Add-on** (`hybrid` product shape) hosted on AMOS Labs ECS for law enforcement subject-matter experts (SMEs) and TCOLE/POST instructors contributing continuing-education courses to the **Nuvola Instructor Revenue Pool** (15% revenue share + expert review bounties).

- **Pricing:** `$19/mo instructor · Free for active Nuvola Pool SMEs` (sold via Nuvola Academy `/addons` Stripe Checkout with 80/20 payout ledger)
- **Protocol:** RFC 7519 HS256 Nuvola SSO Launch (`nuvola:plugin:launch` -> `HttpOnly` `nuvola_addon_session`) + Scoped JSON-RPC 2.0 MCP server (`nuvola:plugin:call`)
- **Governance:** Explicit human-in-the-loop Instructor Approval Queue & SHA-256 Receipt Log — AI agents and MCP tools **never auto-publish**

---

## Core Capabilities

1. **Live Course Demand Radar (`/`, `/api/demand`)**
   - Ranked high-demand TCOLE/POST catalog gaps (*Texas Legislative Update 2027*, *Alzheimer's & Dementia Patrol Response*, *Advanced Digital Evidence Preservation*, *Courtroom Testimony for Patrol Officers*, *Peer Support & Mental Health First Aid*, *CMV Human Trafficking Interdiction*).
   - Shows demand score, learner & agency request counts, target CE hours, statutory hooks, estimated monthly Instructor Pool revenue share, and one-click **Build Course From Demand**.

2. **TCOLE Course & Exam Bank Studio (`/`, `/api/drafts`)**
   - Interactive syllabus builder with course metadata, TCOLE subject area, CE hours (1–8 hrs), Texas/federal statutory citations, measurable Bloom's learning objectives, timed module breakdown, and auto-generated 10-question exam bank with answer key & statutory rationales.
   - Real-time **4-Gate TCOLE Compliance Checklist Meter** verifying learning objectives, instructional hour math (50+ min/CE hr), quiz coverage, and statutory citations.

3. **Submission Approval Queue & Receipt Log (`PATCH /api/drafts`)**
   - Drafts park in `pending_approval` and require explicit instructor **Approve & Queue for Nuvola Review** sign-off.
   - Emits immutable SHA-256 receipts (`NUV-REV-...`) and downloadable **Markdown (`.md`)** & **JSON (`.json`)** TCOLE course packages.

4. **Scoped JSON-RPC 2.0 MCP Server (`POST /api/nuvola/mcp`)**
   - `get_course_demand_radar` — requires `["courses.read"]`
   - `scaffold_tcole_syllabus` — requires `["courses.read", "member_data.write"]`
   - `queue_course_submission` — requires `["courses.read", "member_data.write"]` (validates TCOLE compliance and parks in `pending_approval`)

---

## Architecture

```
src/
├── app/
│   ├── api/
│   │   ├── health/route.ts          # ECS health probe
│   │   ├── demand/route.ts          # Demand Radar API
│   │   ├── drafts/route.ts          # Syllabus CRUD, Compliance & Human Approval Queue API
│   │   └── nuvola/
│   │       ├── launch/route.ts      # HS256 launch token -> HttpOnly session cookie
│   │       ├── session/route.ts     # Verified SSO or Demo Preview session status
│   │       └── mcp/route.ts         # Scoped JSON-RPC 2.0 MCP endpoint
│   ├── nuvola/launch/page.tsx       # Nuvola /addons SSO launch landing page
│   ├── layout.tsx
│   └── page.tsx                     # Main Instructor Course Studio & Demand Radar UI
├── components/
│   ├── InstructorStudioApp.tsx
│   └── NuvolaLaunchClient.tsx
└── lib/
    ├── nuvola/token.ts              # RFC 7519 HS256 JWT verifier/signer & scope guards
    └── domain/
        ├── types.ts
        ├── tcole.ts                 # TCOLE compliance engine, syllabus scaffolder, MD export
        └── store.ts                 # Seeded Demand Radar, Drafts & Receipt Log store
public/
├── .well-known/agent.json           # Machine-readable Agent Card
├── llms.txt                         # AI + human orientation page
└── agent-context.md                 # Full agent operational runbook
```

---

## Local Development

```bash
npm install
export NUVOLA_PLUGIN_SIGNING_SECRET="local-dev-secret-change-me"
npm run dev
```

Visit `http://localhost:3000` (Preview / Demo Instructor Mode) or launch via `http://localhost:3000/nuvola/launch?token=<signed_hs256_jwt>`.

### Verify Tests, Lint & Production Build

```bash
npm test          # node --experimental-strip-types --test tests/*.test.mjs
npm run lint      # ESLint (Next.js core-web-vitals + TypeScript)
npm run build     # Next.js 16 standalone production build
```

---

## AMOS Deploy

Configured with `amos.yaml` (port `3000`, `/api/health`, secret `NUVOLA_PLUGIN_SIGNING_SECRET`) and a multi-stage `Dockerfile` based on `public.ecr.aws/docker/library/node:20-alpine` with `output: "standalone"`.

---

## Ecosystem Links

- **Nuvola Academy Add-ons:** https://classen.nuvolaacademy.com/addons
- **AMOS Labs:** https://amoslabs.com
- **AMOS Marketplace:** https://marketplace.amoslabs.com
- **AMOS Whitepaper:** https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md
