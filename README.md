# Vantage

Voice-first multi-agent engineering mentor, background researcher, zero-noise stack monitor, and job/freelance lead hunter.

## Architecture Overview

Vantage is organized as an npm-workspaces monorepo:

- `packages/shared` (`@vantage/shared`) — Shared TypeScript types and Zod contracts for commands, agents, research jobs, reports, job leads, and stack alerts.
- `apps/api` (`@vantage/api`) — Node.js + Fastify API server, WebSocket gateway, `pg-boss` async background worker, and the 5-agent crew (`Commander`, `Mentor`, `Scout`, `Analyst`, `Publisher`).
- `apps/web` (`@vantage/web`) — Angular + Tailwind CSS + PWA dark Mission Control workspace (Voice Orb, Action Cards, Live Agent Crew Drawer, Reports Vault, Stack Sync onboarding, and Email Preview Card).
- `supabase/migrations` — PostgreSQL + `pgvector` schema and Row Level Security policies.

## 5-Agent Crew

1. **Commander** — Real-time voice/text router and speech sanitizer.
2. **Mentor** — Stack-aware teaching and code/comparison Action Cards.
3. **Scout** — Live release watcher, zero-noise stack CVE/breaking monitor, and job/freelance hunter.
4. **Analyst** — Background deep researcher with multi-source verification and dated citations.
5. **Publisher** — HTML report builder, Email Preview confirmation, Resend delivery, and Reports Vault archivist.

## Quick Start

1. Copy `.env.example` to `.env` and fill in your credentials (`GEMINI_API_KEY`, `SUPABASE_*`, `TAVILY_API_KEY`, `RESEND_API_KEY`, and optionally `LIVEKIT_*`, `GITHUB_TOKEN`, `ADZUNA_*`).
2. Install dependencies from the repo root:
   ```bash
   npm install
   ```
3. Apply the SQL schema in `supabase/migrations/0001_initial_schema.sql` to your Supabase/PostgreSQL database.
4. Run the shared package build, API server, background worker, and Angular frontend:
   ```bash
   npm run build:shared
   npm run dev:api
   npm run dev:worker
   npm run dev:web
   ```
