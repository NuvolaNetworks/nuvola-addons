# Roll-Call Briefing & Shift Training Generator (`nuvola-roll-call`)

A production-grade **Nuvola Academy Add-on** (`product_shape: nuvola-addon`, `ecosystem: nuvola`) built for Patrol Sergeants, Field Training Officers (FTOs), and Training Coordinators to deliver crisp 5-minute roll-call briefings on legislative updates, TCOLE mandated topics, and policy refreshers — complete with 3-question shift sign-off quizzes, human-in-the-loop Supervisor Approvals, and printable/CSV/Markdown attendance rosters.

- **Pricing:** `$29/mo supervisor · $79/mo department` (sold through [Nuvola Academy Add-ons](https://classen.nuvolaacademy.com/addons) via Stripe Checkout with 80/20 payout ledger)
- **Hosting:** AMOS ECS (`amos.yaml`, port `3000`, `/api/health`)

## Architecture

- **Framework:** Next.js 16 (App Router, TypeScript, Tailwind CSS v4, `output: "standalone"`)
- **Nuvola SSO & Auth (`src/lib/nuvola/token.ts`):** Exact RFC 7519 HS256 JWT verification using Node's native `node:crypto` (`nuvola:plugin:launch`, `nuvola:plugin:call`, `nuvola:addon:session`, `nuvola_addon_session` `httpOnly` cookie, and `hasScopes` enforcement).
- **Scoped MCP Server (`src/app/api/nuvola/mcp/route.ts`):** JSON-RPC 2.0 server implementing `initialize`, `tools/list`, and `tools/call` for:
  - `list_roll_call_briefings` (`["courses.read"]`)
  - `generate_shift_briefing` (`["courses.read", "member_data.write"]`)
  - `record_shift_attendance` (`["members.read", "member_data.write"]`)
- **Interactive Shift Workspace (`/`):**
  - Filterable Shift Briefing Library + **"Generate New Briefing"** builder (`POST /api/briefings`)
  - Printable 5-Minute Supervisor Roll-Call Card (`window.print()` stylesheet)
  - Interactive 3-Question Officer Shift Sign-Off (`POST /api/briefings/attendance`) with instant graded rationales and downloadable CSV/Markdown attendance rosters
  - Supervisor Approval Queue (`POST /api/briefings/[id]/approve`) & immutable AMOS Audit Receipt Log
- **Agent-Readable Discovery:**
  - `public/.well-known/agent.json`
  - `public/llms.txt`
  - `public/agent-context.md`

## Local Development

```bash
npm install
export NUVOLA_PLUGIN_SIGNING_SECRET="dev-local-signing-secret"
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to explore Preview / Demo Supervisor Mode, or launch via `/nuvola/launch?token=<HS256-launch-jwt>`.

## Testing, Linting & Production Build

```bash
npm test
npm run lint
npm run build
```

## AMOS ECS Deployment

`amos.yaml` configures the public `web` service on port `3000` with `/api/health` and the `NUVOLA_PLUGIN_SIGNING_SECRET` secret. The multi-stage `Dockerfile` builds from `public.ecr.aws/docker/library/node:20-alpine` and runs Next.js standalone `node server.js`.

## Ecosystem Links

- [Nuvola Academy Add-ons](https://classen.nuvolaacademy.com/addons)
- [AMOS Labs](https://amoslabs.com)
- [AMOS Marketplace](https://marketplace.amoslabs.com)
- [AMOS Whitepaper](https://github.com/amos-labs/.github/blob/main/WHITEPAPER.md)
