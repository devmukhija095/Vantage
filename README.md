# Graviton Pulse

**Graviton Pulse** is a light-theme Frontend Production Intelligence & Architecture Governance platform built to run strictly without external LLM or third-party email keys, keeping proprietary code and user data private.

## Core Capabilities

1. **Zero-PII Time-Travel Action Replay & Commit Correlation** — `@graviton/pulse-sdk` masks PAN, Aadhaar, phone numbers, JWTs, and form input values in the browser, captures masked user action trails, and maps frontend faults to recent Git commits deterministically.
2. **HTTP 200 Silent API Drift & Latency Radar** — Learns value-free JSON schema shapes from live responses, catches missing fields, unexpected nulls, type changes, and enum shifts inside `200 OK` responses, and tracks endpoint P95 latency and UI stalls (`INP`).
3. **Architecture Map, Role Guards & Bus Factor** — Runs strictly read-only TypeScript AST + `git log` analysis on local frontend repositories to map routes, guards, services, and single-owner risk files, syncing automatically after deploys via webhook.
4. **Code, Memory Leak & Release Patrol** — Flags uncleaned RxJS `.subscribe()` calls, unreachable files, duplicate npm libraries, XSS/secret sinks, reachable CVEs via public `osv.dev`, and archives shareable release briefs (`/share/:token`).

## Workspace Structure

- `packages/shared` (`@vantage/shared`) — Zod contracts and shared domain types.
- `packages/sdk` (`@graviton/pulse-sdk`) — Zero-dependency browser telemetry SDK and Angular integration helpers.
- `apps/api` (`@vantage/api`) — Fastify API server, AST/Git analyzer, WebSocket hub (`/ws/pulse`), and `pg-boss` worker.
- `apps/web` (`@vantage/web`) — Angular + Tailwind CSS light-theme workspace (Login + 4 feature screens + Share view).

## Quick Start

1. Copy `.env.example` to `.env` (optional: configure company `DATABASE_URL` and Supabase keys, or leave empty for in-memory mode).
2. Run in three terminals:

```powershell
npm run dev:api
npm run dev:worker
npm run dev:web
```
