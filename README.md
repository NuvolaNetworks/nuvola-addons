# Nuvola Academy Add-ons Monorepo

First-party and micro-business Add-ons for **Nuvola Academy** (`https://classen.nuvolaacademy.com/addons`), hosted on **AMOS Managed Platform** and auto-synced into **AMOS Marketplace** (`https://marketplace.amoslabs.com`) via `GET /addons/catalog.json`.

Every add-on implements the exact Nuvola Add-ons protocol:
- **Signed HS256 SSO Launch (`nuvola:plugin:launch` → `httpOnly` `nuvola_addon_session` cookie)**
- **Scoped Bearer MCP JSON-RPC 2.0 (`nuvola:plugin:call` with HTTP 403 scope enforcement)**
- **Agent-Readable Discovery (`/.well-known/agent.json`, `/llms.txt`, `/agent-context.md`)**
- **Human Approval Queues & SHA-256 Audit Receipts**

## Add-ons (`apps/*`)

| Add-on | Path | Live URL | Pricing |
|---|---|---|---|
| **Promotional Exam & Sergeant/Detective Prep Coach** | `apps/nuvola-promo-prep` | https://amos-labs-nuvola-promo-prep.custom.amoslabs.com | $19/mo member · $79/mo agency |
| **Chief & Training Coordinator Audit Pack** | `apps/nuvola-audit-pack` | https://amos-labs-nuvola-audit-pack.custom.amoslabs.com | $49/mo per agency |
| **Multi-State Lateral & Out-of-State CE Passport** | `apps/nuvola-ce-passport` | https://amos-labs-nuvola-ce-passport.custom.amoslabs.com | $9/mo member · $29 filing packet |
| **Roll-Call Briefing & Shift Training Generator** | `apps/nuvola-roll-call` | https://amos-labs-nuvola-roll-call.custom.amoslabs.com | $29/mo supervisor · $79/mo dept |
| **Instructor Course Studio & Demand Radar** | `apps/nuvola-instructor-studio` | https://amos-labs-nuvola-instructor-studio.custom.amoslabs.com | $19/mo instructor · Free for Pool SMEs |

## Deploying From This Monorepo

Each add-on defines `apps/<slug>/amos.yaml` pointing to `dockerfile: apps/<slug>/Dockerfile` (built from the monorepo root via AWS Public ECR `node:20-alpine`). Configure `NUVOLA_PLUGIN_SIGNING_SECRET` on the app's AMOS secrets page (`https://app.amoslabs.com/apps/<slug>/secrets`) and wire the Launch + MCP URLs inside Nuvola `/dashboard/addons`.
