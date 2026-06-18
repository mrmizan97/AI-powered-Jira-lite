# Architecture — Flowboard
## Multi-Tenant Project Tracker with Realtime + AI

**Version:** 1.0
**Status:** Draft
**Last updated:** 2026-06-18
**Companion to:** [SRS.md](./SRS.md)
**Stack:** NestJS (TypeScript), PostgreSQL + pgvector, Redis, BullMQ, WebSockets, Claude API

---

## 1. Architectural Goals

Derived directly from the SRS quality attributes:

1. **Structural tenant isolation** — isolation is enforced by the framework layer, not by remembering to add a `where org_id = …`.
2. **Horizontal scalability** — app instances are stateless; realtime + jobs coordinate through Redis.
3. **Resilient AI** — every model call is wrapped (timeout, retry, fallback, degrade); AI never takes down a request path.
4. **Clean module boundaries** — one NestJS module per SRS domain; dependencies flow inward.
5. **Observability by default** — tracing, metrics, and structured logs threaded through HTTP, WS, queue, and AI.

---

## 2. System Context (C4 Level 1)

```
        ┌──────────────┐        ┌───────────────┐        ┌──────────────┐
        │  Web client  │  HTTP  │               │  API   │ External API │
        │  (browser)   │◀──────▶│   Flowboard   │◀──────▶│  consumers   │
        └──────────────┘   WS   │   backend     │        └──────────────┘
                                │  (NestJS)     │
                                └──────┬────────┘
             ┌───────────┬────────────┼────────────┬──────────────┐
        PostgreSQL     Redis        BullMQ        Claude         Stripe /
        + pgvector  (cache/pubsub) (workers)    (Haiku/Opus)     Email
```

External dependencies: **Claude API** (chat/stream/tools/embeddings), **Stripe** (billing),
**Email provider** (invites/notifications).

---

## 3. Container View (C4 Level 2)

The system is one deployable backend that runs in two process roles sharing the same codebase:

| Container | Role | Notes |
|-----------|------|-------|
| **API/WS node** | Serves REST + WebSocket. Stateless. | Scale to N replicas behind a load balancer. |
| **Worker node** | Runs BullMQ processors. | Embedding ingestion, async AI, notifications, digests. |
| **PostgreSQL + pgvector** | Primary store + vector store. | Single DB, row-level tenant scoping. |
| **Redis** | Cache, pub/sub fan-out, BullMQ broker. | Backs realtime horizontal scaling. |

> Sticky sessions are **not** required: WS events are published to Redis and fanned out to all
> nodes, so any client can connect to any node.

---

## 4. Component View — NestJS Modules (C4 Level 3)

One module per SRS domain. Cross-cutting concerns live in shared infrastructure modules consumed
via DI.

```
src/
├── main.ts
├── app.module.ts
│
├── core/                         # cross-cutting, imported everywhere
│   ├── auth/                     # FR-TEN-2: JWT, refresh rotation, guards
│   ├── tenancy/                  # FR-TEN-6: @CurrentTenant(), TenantContext, base repo
│   ├── rbac/                     # FR-TEN-4: @Roles(), RolesGuard, permission service
│   ├── config/                   # env schema + validation
│   ├── observability/            # Pino logger, OTel tracing, Prometheus metrics
│   ├── errors/                   # global exception filter + error envelope
│   └── database/                 # TypeORM/Prisma datasource, migrations, base repository
│
├── identity/
│   ├── orgs/                     # FR-TEN-1: organizations
│   ├── users/                    # users
│   ├── members/                  # FR-TEN-4/5: org membership + roles
│   ├── teams/                    # FR-TEN-5: team hierarchy
│   ├── invites/                  # FR-TEN-3: email invites
│   └── api-keys/                 # FR-TEN-7
│
├── tracker/
│   ├── projects/                 # FR-CORE-1
│   ├── issues/                   # FR-CORE-2/3
│   ├── board/                    # FR-CORE-4: kanban ordering
│   ├── comments/                 # FR-CORE-5
│   ├── labels/                   # FR-CORE-7
│   └── activity/                 # FR-CORE-6: audit trail
│
├── realtime/
│   ├── gateway/                  # FR-RT-1: WS gateway
│   ├── pubsub/                   # FR-RT-2: Redis adapter / fan-out
│   ├── presence/                 # FR-RT-3
│   ├── typing/                   # FR-RT-4
│   ├── collab/                   # FR-RT-5: collaborative editing
│   └── notifications/            # FR-RT-6/7: fan-out + resume
│
├── ai/
│   ├── llm/                      # AI client abstraction: routing, retry, fallback, caching
│   ├── prompts/                  # FR-AI-8: versioned prompt registry
│   ├── authoring/                # FR-AI-1: draft issue
│   ├── triage/                   # FR-AI-2: classify/tag/priority
│   ├── rag/                      # FR-AI-3: ingestion + retrieval + answer
│   ├── agent/                    # FR-AI-4: RBAC-aware tool-use agent
│   └── evals/                    # FR-AI-9: golden-set eval harness
│
├── platform/
│   ├── jobs/                     # FR-PLAT-1: BullMQ queues + processors
│   ├── metering/                 # FR-PLAT-2/3: usage + budgets
│   ├── billing/                  # FR-PLAT-2: Stripe hooks
│   ├── audit/                    # FR-PLAT-4: platform audit log
│   └── webhooks/                 # FR-TEN-8: outbound webhooks
│
└── api/
    ├── http/                     # controllers, DTOs (class-validator), versioning /v1
    └── openapi/                  # FR-API-1: Swagger setup
```

**Dependency direction:** `api → domain (identity/tracker/realtime/ai/platform) → core`.
Domain modules never import each other's internals; they communicate via services or domain events.

---

## 5. Key Architectural Decisions (ADRs in brief)

### ADR-1 — Row-level multi-tenancy (shared schema)
**Decision:** Single database, every business row carries `org_id`; a tenant-scoped base repository
injects the predicate automatically.
**Why:** Lowest operational overhead, simplest migrations, fine for the target scale.
**Trade-off:** Weaker physical isolation than schema-per-tenant. Mitigated by the structural guard +
mandatory cross-tenant test (NFR-SEC-1). Schema-per-tenant is a Tier 4 option.

### ADR-2 — Tenant context via request-scoped provider + base repository
**Decision:** Resolve `orgId` from JWT/API key into a `TenantContext`; a `TenantScopedRepository`
applies `org_id` to every read/write. Direct unscoped repo access is forbidden by lint/review.
**Why:** Makes cross-tenant access *structurally* impossible (FR-TEN-6), not convention-based.

### ADR-3 — Realtime via WS gateway + Redis pub/sub adapter
**Decision:** NestJS gateway with a Redis adapter; domain events publish to Redis, all nodes fan out.
**Why:** Stateless nodes, horizontal scale (FR-RT-2), no sticky sessions.
**Trade-off:** At-least-once delivery; clients use a sequence cursor for resume (FR-RT-7).

### ADR-4 — Collaborative editing: start OT/optimistic, evaluate CRDT
**Decision:** Begin with optimistic concurrency + server-ordered ops for issue descriptions; adopt a
CRDT only if conflict UX demands it.
**Why:** Lower complexity first; document the upgrade path (FR-RT-5).

### ADR-5 — AI client abstraction with model routing + resilience
**Decision:** A single `LlmService` is the only thing that talks to Claude. It owns routing
(Haiku 4.5 vs Opus 4.8), prompt-cache usage, semantic cache, timeout/retry/backoff, and fallback.
**Why:** Centralizes FR-AI-5/6/7 + FR-PLAT-5; keeps providers swappable and behavior testable.

### ADR-6 — pgvector for RAG with tenant as a hard filter
**Decision:** Embeddings live in `embedding_chunk` with `org_id`; retrieval filters by `org_id`
(namespace/metadata) **before** similarity. Reuses Postgres — one datastore.
**Why:** Strict per-tenant retrieval (FR-AI-3.2); avoids a second vector DB to operate.
**Trade-off:** At very large scale a dedicated vector store may win — Tier 4.

### ADR-7 — Async-by-default for heavy AI via BullMQ
**Decision:** Ingestion/embedding, long agent runs, notification fan-out, and digests run as jobs;
interactive chat streams synchronously.
**Why:** Keeps request paths fast and resilient (NFR-PERF-3, NFR-REL-2).

### ADR-8 — Agent tools execute under caller identity
**Decision:** The agent receives a tool registry bound to the invoking user's `TenantContext` +
roles; each tool re-checks RBAC. Max-steps + allow-list guardrails; every call audited.
**Why:** The agent can never exceed the user's authority (FR-AI-4.2/4.4).

---

## 6. Critical Data Flows

### 6.1 Authenticated request (tenant scoping)
```
Request → AuthGuard (verify JWT) → TenantContext (orgId, roles)
        → RolesGuard (@Roles) → Controller (DTO validate)
        → Service → TenantScopedRepository (auto org_id) → Postgres
```

### 6.2 Realtime board update
```
PATCH issue → Service persists → emits domain event
        → publish to Redis channel(org/project)
        → all API nodes' gateways fan out to authorized sockets
        → clients update board (with sequence cursor for resume)
```

### 6.3 RAG "ask your workspace"
```
Write path (async):  issue/comment change → job → chunk → embed → upsert into pgvector (org_id)
Read path (stream):  question → embed → hybrid search filtered by org_id → re-rank
                     → build grounded prompt → LlmService (stream) → answer + citations (SSE)
```

### 6.4 RBAC-aware agent
```
User goal → Agent (Opus 4.8) plans → selects tool
        → tool runs under user's TenantContext + RBAC re-check
        → result fed back → loop (max steps) → final answer
        → every tool call written to AgentAction audit log
```

---

## 7. Cross-Cutting Concerns

- **Security:** deny-by-default guards; argon2 password hashing; secrets via env/secret store;
  rate limiting on auth + AI; RAG-retrieved text treated as untrusted (prompt-injection hardening);
  Stripe/webhook signature verification.
- **Observability:** Pino structured logs with `traceId` + `orgId`; OTel spans across HTTP/WS/queue/
  AI; Prometheus metrics incl. AI tokens/cost and queue depth; `/health` via terminus.
- **Error handling:** one global exception filter → consistent error envelope (FR-API-2).
- **Config:** validated env schema at boot; fail fast on missing/invalid config.
- **Persistence:** migrations only (no auto-sync); indexes on `org_id` + hot query paths; pooling.

---

## 8. Deployment & Environments

```
docker-compose (local):  app  +  worker  +  postgres(pgvector)  +  redis
CI (GitHub Actions):     lint → typecheck → unit → integration(Testcontainers) → build → eval(gated)
Prod (target):           N× API/WS replicas + M× workers, managed Postgres + Redis, LB in front
```

- **Stateless nodes** → scale API and workers independently.
- **Secrets** injected via environment/secret manager, never baked into images.

---

## 9. Technology Choices (summary)

| Concern | Choice | Rationale |
|---------|--------|-----------|
| Framework | NestJS | Modules, DI, guards, gateways fit the domains cleanly. |
| DB / ORM | PostgreSQL + TypeORM or Prisma | Mature; pgvector in-DB; pick one and justify in README. |
| Vector | pgvector | One datastore; tenant filter as hard predicate. |
| Cache/PubSub/Queue | Redis + BullMQ | Backs realtime scale-out and async jobs. |
| Realtime | NestJS WS gateway + Redis adapter | Stateless fan-out. |
| LLM | Claude (Opus 4.8 / Haiku 4.5) | Routing: reasoning vs high-volume. |
| Observability | Pino + OpenTelemetry + Prometheus | Logs/traces/metrics. |
| Tests | Jest + Supertest + Testcontainers | Real DB/Redis in integration. |
| Billing | Stripe | Subscriptions + usage records. |

> **Verify before building the AI module:** confirm current Claude model IDs, pricing, and the
> streaming/tool-use/embedding API shapes — the values above are from general knowledge.
