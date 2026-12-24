# Flowboard (Jira-lite)

A multi-tenant, Jira-style issue tracker with live Kanban boards and an AI layer that stays inside each tenant's data and each user's permissions.

[![CI](https://github.com/mrmizan97/AI-powered-Jira-lite/actions/workflows/ci.yml/badge.svg)](https://github.com/mrmizan97/AI-powered-Jira-lite/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-10-E0234E?logo=nestjs&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=nextdotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7%20%2B%20BullMQ-DC382D?logo=redis&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4-010101?logo=socketdotio&logoColor=white)

Organizations get their own teams, projects and boards. Teammates see each other's edits, presence and typing live. On top of that, AI drafts and triages issues, answers questions from the org's own data with citations, and runs an agent that can act on the tracker.

The hard part is keeping all of that inside one tenant and one role. Tenant isolation is enforced in the repository layer, not left to each query. The agent re-checks RBAC before every tool call and audits each attempt. Every LLM call is metered against a per-tenant token budget.

**Stack:** NestJS, TypeORM, PostgreSQL + pgvector, Redis, BullMQ, Socket.IO, Passport JWT, prom-client, Next.js, Jest and Testcontainers.

## Highlights

- **Tenant isolation by construction.** The `orgId` comes from the verified JWT, never from request input. `TenantScopedRepository` ([backend/src/core/tenancy](backend/src/core/tenancy)) adds it to every find, save and delete. Another org's resource returns 404, not 403. E2E suites check this for teams, projects, issues, audit, notifications and RAG.
- **RBAC-aware AI agent with audited tool use** ([backend/src/ai/agent](backend/src/ai/agent)). A bounded loop of at most 8 steps. Each tool has a minimum role (`delete_issue` needs Admin), and that role is checked again before every call. Denied calls are written to the `agent_actions` table and never run. Tools call the real `IssuesService`, so an agent edit goes through the same tenant checks, board broadcast and search re-index as a human edit. Steps stream over SSE.
- **Per-tenant usage metering and AI budgets** ([backend/src/platform/metering](backend/src/platform/metering)). All LLM traffic goes through one `LlmService`. It checks the org's monthly token budget before the call (HTTP 429 `ai_budget_exceeded` when spent) and records tokens afterwards with an atomic Postgres upsert. Active users are counted in a Redis set. `GET /v1/usage` shows usage; Owners and Admins set the cap with `PUT /v1/usage/budget`.
- **Per-tenant RAG** ([backend/src/ai/rag](backend/src/ai/rag)). Hybrid search: pgvector cosine (HNSW index) plus Postgres full-text, merged with Reciprocal Rank Fusion. `org_id` is the first `WHERE` predicate on every query, and an e2e test checks that another org's chunk with an identical vector never comes back. Answers include citations and can stream over SSE. Near-duplicate questions (cosine similarity of 0.95 or more) are answered from a per-tenant cache in Redis.
- **Realtime that can scale out** ([backend/src/realtime](backend/src/realtime)). Socket.IO with the Redis adapter, presence stored in Redis, and a per-board sequence number plus a capped Redis replay log, so a client that reconnects gets the events it missed. Description edits use optimistic concurrency: a stale version gets a 409 with the current text.
- **Background jobs and ops basics.** BullMQ queues (`audit`, `notifications`, `rag-ingest`) with retries and exponential backoff. The audit processor is idempotent through a unique `event_id`. The same build runs as API or worker (`APP_ROLE`, [backend/src/worker.ts](backend/src/worker.ts)). `/metrics` exposes Prometheus metrics including `bullmq_queue_jobs{queue,state}`, and `/health` checks Postgres, Redis and the queue.
- **Bring-your-own-key LLM providers** ([backend/src/ai/llm](backend/src/ai/llm)). Anthropic, Gemini, or any OpenAI-compatible API, set per org. Keys are encrypted at rest with AES-256-GCM. Calls have a timeout and retry with backoff on 429/5xx; failures turn into a clean 503. Emails, phone numbers and card-like numbers are redacted before authoring and triage prompts leave the system.

## Architecture

```mermaid
flowchart LR
    Browser["Next.js frontend<br/>localhost:3000"]
    subgraph API["NestJS API (APP_ROLE=api or all)"]
        REST["REST /v1 + SSE"]
        WS["Socket.IO /board"]
        LLM["LlmService<br/>budget check + metering"]
    end
    Worker["Worker (worker.ts)<br/>BullMQ processors"]
    PG[("PostgreSQL 16<br/>+ pgvector")]
    Redis[("Redis 7")]
    Providers["LLM provider<br/>Anthropic / Gemini / OpenAI-compatible"]
    Embed["Embeddings API<br/>OpenAI-compatible"]

    Browser -->|HTTP, SSE| REST
    Browser <-->|WebSocket| WS
    REST --> PG
    REST --> LLM --> Providers
    REST -->|query embedding| Embed
    REST -->|enqueue jobs| Redis
    WS <-->|adapter, presence, replay log| Redis
    Redis -->|audit, notifications, rag-ingest| Worker
    Worker --> PG
    Worker --> Embed
```

One NestJS codebase runs as two process types. The API serves REST under `/v1`, SSE streams and the Socket.IO `/board` namespace. The worker runs the BullMQ processors for audit events, notifications and RAG ingestion. `APP_ROLE` defaults to `all`, so in development one process does both. `docker-compose.yml` defines `backend` and `worker` as separate services from the same image.

App instances keep no state of their own. Presence, the board replay log and Socket.IO fan-out all live in Redis, so the API is built to run as more than one instance. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full design. That doc also covers planned parts (billing, evals, webhooks) that aren't built yet.

## Tech stack

| Layer | Tech |
|-------|------|
| API | NestJS 10, TypeScript, class-validator, Swagger/OpenAPI at `/docs` |
| Auth | Passport JWT, short-lived access tokens, rotating refresh tokens, bcrypt |
| Data | PostgreSQL 16, TypeORM (migrations only, no auto-sync), pgvector, Postgres full-text search |
| Realtime | Socket.IO with `@socket.io/redis-adapter` |
| Jobs and cache | Redis 7 (ioredis), BullMQ |
| AI | Provider adapters for Anthropic, Gemini and OpenAI-compatible APIs; OpenAI-compatible embeddings (1536-dim) |
| Observability | Pino structured logs (nestjs-pino), prom-client, @nestjs/terminus |
| Frontend | Next.js 14 (App Router), React 18, socket.io-client |
| Testing | Jest, Supertest, Testcontainers, React Testing Library |
| Delivery | Docker, Docker Compose, GitHub Actions |

## Features

- **Workspaces:** sign-up creates an org with you as Owner. Roles are Owner, Admin and Member. Teams can be nested. Invites are single-use, expiring tokens (the API returns the token; it doesn't send email yet).
- **Tracker:** projects with a key prefix; issues with status (Todo, In Progress, In Review, Done), priority, assignee, labels and due date; comments; a per-issue activity log; filtering by status, assignee, label, priority and text.
- **Board:** drag-and-drop Kanban with live updates, presence avatars, typing indicators, a collaborative description editor, and a notifications bell for assignments, status changes and mentions.
- **AI:** draft an issue from a one-line idea, get triage suggestions limited to the org's own labels, ask questions about the workspace, and run the agent. AI features and usage are API-only for now; try them from Swagger at `/docs`.
- **Admin:** platform audit log and agent action log (Owner/Admin), per-org AI provider config, usage and AI budget.

## Getting started

**Prerequisites:** Node.js 22 (what CI and the Dockerfiles use) and Docker (for Postgres, Redis and the e2e tests).

1. Start Postgres (pgvector image) and Redis:

   ```bash
   git clone https://github.com/mrmizan97/AI-powered-Jira-lite.git
   cd AI-powered-Jira-lite
   docker compose up -d postgres redis
   ```

2. Start the backend:

   ```bash
   cd backend
   cp .env.example .env
   npm install
   npm run migration:run
   npm run start:dev        # API on http://localhost:3001, Swagger UI at /docs
   ```

3. Start the frontend in a second terminal:

   ```bash
   cd frontend
   cp .env.example .env.local
   npm install
   npm run dev              # http://localhost:3000
   ```

4. Optional: load demo data. The seeder is idempotent and prints the login credentials when it finishes. See [docs/DEMO_DATA.md](docs/DEMO_DATA.md) for what it creates.

   ```bash
   cd backend
   npm run seed
   ```

On Windows, `cp` works in Git Bash. In PowerShell, use `Copy-Item .env.example .env` (and `.env.local` for the frontend).

**Check it works:** `curl http://localhost:3001/health` should report `database`, `redis` and `queue` as `up`. Open http://localhost:3000 for the landing page, then `/dashboard` to sign in and `/board` for the Kanban board.

### Configuration

The defaults in `backend/.env.example` match `docker-compose.yml`. The ones worth knowing:

| Variable | Purpose |
|----------|---------|
| `PORT` | API port (3001) |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` | Postgres connection |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Required. Dev placeholders in the example; use long random values anywhere else |
| `APP_ENCRYPTION_KEY` | Encrypts tenant AI provider keys at rest |
| `LLM_PROVIDER` + `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` / `OPENAI_API_KEY` | Optional global AI fallback. Without it, an Owner or Admin sets a key per org with `PUT /v1/ai/config` |
| `EMBEDDING_API_KEY`, `EMBEDDING_MODEL` | Turns on RAG. Leave the key empty to disable it; the model must produce 1536-dim vectors |
| `NEXT_PUBLIC_API_URL` (frontend) | Backend URL, `http://localhost:3001` |

`REDIS_HOST`, `REDIS_PORT`, `CORS_ORIGIN` and `APP_ROLE` are optional and default to `localhost`, `6379`, `http://localhost:3000` and `all` ([env.validation.ts](backend/src/core/config/env.validation.ts)). The app checks its config at startup and refuses to boot if a required value is missing.

## Tests

```bash
cd backend
npm test             # unit tests (Jest)
npm run test:e2e     # e2e against real Postgres (pgvector) + Redis via Testcontainers; needs Docker
npm run test:cov     # unit tests with coverage

cd ../frontend
npm test             # Jest + React Testing Library
npm run lint
```

The e2e suites in [backend/test](backend/test):

| Suite | What it covers |
|-------|----------------|
| `identity.e2e-spec.ts` | Sign-up, refresh rotation and reuse rejection, single-use invites, RBAC, cross-org isolation |
| `tracker.e2e-spec.ts` | Projects, issues, workflow, moves, filters, comments, cross-org isolation |
| `platform.e2e-spec.ts` | Audit job through the queue, Admin-only audit reads, notification delivery, isolation |
| `realtime.e2e-spec.ts` | Socket broadcast, presence, typing, replay after disconnect, optimistic description edits |
| `rag-isolation.e2e-spec.ts` | Semantic and keyword retrieval never cross orgs |
| `app.e2e-spec.ts` | `/health` reports DB, Redis and queue |

Unit tests cover the agent (denied tool is audited and not run, step limit), AI budget enforcement, RRF, chunking, PII redaction, triage validation and the issue service. CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs the backend build, unit and e2e tests, plus the frontend lint and build, on every push and pull request to `main`.

## Project structure

```
.
├── backend/
│   ├── src/          core/ (auth, tenancy, rbac, config, database), identity/, tracker/,
│   │                 realtime/, ai/ (llm, prompts, authoring, triage, rag, agent), platform/
│   └── test/         Testcontainers e2e suites
├── frontend/
│   ├── app/          pages: / (health), /dashboard (auth, teams, invites), /board (Kanban)
│   └── lib/          API client, Socket.IO client, board ordering math
├── docs/             SRS, architecture, roadmap, demo data
├── .github/workflows/ci.yml
└── docker-compose.yml
```

## Design decisions and trade-offs

- **Shared schema, row-level tenancy.** One database, `org_id` on every business row. Simpler to run and migrate than schema-per-tenant, with weaker physical isolation. The scoped repository and the isolation tests make up for that.
- **404, not 403, across tenants.** A caller can't tell whether another org's resource exists.
- **pgvector instead of a separate vector database.** One datastore, and the tenant filter is a plain SQL predicate. The catch: the vector column has a fixed size, so embeddings are configured app-wide, not per tenant.
- **Optimistic concurrency instead of OT/CRDT** for issue descriptions. Much simpler; a conflicting editor gets a 409 with the latest text and tries again. CRDT is the documented upgrade path (ADR-4).
- **JSON actions instead of native tool calling.** The agent asks the model for one JSON action per step, so it works the same on all three provider adapters.
- **Budget check before the call, metering after.** The call that crosses the cap still finishes; the next one gets a 429. Metering is best-effort and never fails an AI call.
- **Bounded replay.** The board keeps the last 200 events for an hour. A client that has been gone longer needs a full refetch.
- **Simple frontend auth.** The demo frontend keeps JWTs in `localStorage`. That's easy to work with but readable by any script on the page; httpOnly cookies would be safer.

## Status and what's next

Milestones M0 to M7 are done. M8 is partly done: usage metering and AI budgets are in. Still open, from [docs/PLAN.md](docs/PLAN.md):

- Stripe billing on top of the usage counters
- API keys and signed, retried outbound webhooks
- A golden-set RAG eval suite, gated in CI
- Rate limits on auth and AI endpoints, plus a prompt-injection review
- OpenTelemetry tracing (structured logs and Prometheus metrics are in place)
- Token-by-token streaming (SSE currently sends the answer as one event)

## Documentation

- [Software Requirements Specification](docs/SRS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Implementation Plan and Roadmap](docs/PLAN.md)
- [Demo Data](docs/DEMO_DATA.md)

## Author

Built by [@mrmizan97](https://github.com/mrmizan97).
