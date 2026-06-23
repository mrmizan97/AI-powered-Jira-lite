# Jira-lite

A multi-tenant project tracker with real-time collaboration and AI, built with **NestJS**.

This is a learning/portfolio project that aims for production-shaped engineering rather than a toy
CRUD app: strict tenant isolation, horizontally-scalable realtime, and resilient AI features
(per-tenant RAG and an RBAC-aware agent).

## What it is

Think "Jira-lite": organizations (tenants) manage projects and issues on collaborative Kanban
boards. Multiple users in an org work together in real time, and AI assists with authoring, triage,
search over their own data, and agentic actions — all within strict per-tenant boundaries.

## Highlights

- **Multi-tenant** — single database, structural row-level isolation (cross-tenant access is made
  impossible at the framework layer and proven by tests).
- **Realtime** — live Kanban boards, presence, typing indicators, collaborative editing, and
  notifications, fanned out via Redis pub/sub so app nodes stay stateless.
- **AI** — per-tenant RAG ("ask your workspace") with citations, an RBAC-aware tool-use agent,
  AI issue authoring and auto-triage, streaming responses, model routing, and an eval suite.
- **Production plumbing** — background jobs (BullMQ), usage metering + Stripe billing hooks,
  observability (OpenTelemetry, Prometheus, structured logs), and full CI.

## Tech stack

**Backend:** NestJS · PostgreSQL + pgvector · TypeORM · Redis · BullMQ · WebSockets · Claude (Anthropic) API
**Frontend:** Next.js (App Router) · React · TypeScript
**Infra:** Docker · GitHub Actions

## Repository layout

```
saas-tracker/
├── backend/     NestJS API (Postgres + TypeORM)
├── frontend/    Next.js app
├── docs/        SRS, architecture, plan
└── docker-compose.yml
```

## Quick start

Prerequisites: Node 22+, Docker.

```bash
# 1. Start Postgres + Redis
docker compose up -d postgres redis

# 2. Backend
cd backend
cp .env.example .env
npm install
npm run start:dev          # http://localhost:3001  (Swagger at /docs)

# 3. Frontend (new terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev                # http://localhost:3000
```

Health: `GET http://localhost:3001/health` · Metrics: `GET http://localhost:3001/metrics`

Or run the whole stack: `docker compose up --build`.

### Demo data

Load a presentation-ready dataset (3 orgs, 19 users across Owner/Admin/Member roles, 8 projects,
72 issues with labels and comments):

```bash
cd backend
npm run migration:run      # ensure schema is up to date
npm run seed               # idempotent — prints all login credentials
```

All demo accounts use the password `Passw0rd!`. See [docs/DEMO_DATA.md](docs/DEMO_DATA.md) for the
full credential list and RBAC/tenant-isolation test snippets.

## Documentation

- [Software Requirements Specification](docs/SRS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Implementation Plan & Roadmap](docs/PLAN.md)
- [Demo Data & Test Credentials](docs/DEMO_DATA.md)

## Status

Early stage — specification and architecture are done; implementation follows the milestone plan
(M0 → M8) in [docs/PLAN.md](docs/PLAN.md).
