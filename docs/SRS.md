# Software Requirements Specification (SRS)
## Flowboard — Multi-Tenant Project Tracker with Realtime Collaboration and AI

**Version:** 1.0
**Status:** Draft
**Last updated:** 2026-06-18
**Product type:** B2B multi-tenant SaaS (learning / portfolio project)
**Primary stack:** NestJS (TypeScript), PostgreSQL + pgvector, Redis, BullMQ, WebSockets, Claude (Anthropic) API

> *Flowboard* is a placeholder product name — rename freely.

---

## 1. Introduction

### 1.1 Purpose
This document specifies the requirements for **Flowboard**, a multi-tenant issue/project tracker
("Jira-lite") with real-time collaboration and AI-assisted workflows. It is the authoritative
description of *what* the system must do and the quality attributes it must meet. It is written to
be detailed enough to build, test, and review against — and to read like a production design doc.

### 1.2 Scope
Flowboard lets organizations (tenants) manage projects and issues on collaborative Kanban boards.
Multiple users within an org collaborate in real time, and AI features assist with authoring,
triage, search, and agentic actions over the org's own data. The system is strictly multi-tenant:
data of one organization is never accessible to another.

**In scope (Tier 1–3):** tenancy & identity, RBAC, core tracker domain, realtime collaboration,
AI (authoring, triage, per-tenant RAG, RBAC-aware agent), platform plumbing (queue, metering,
billing hooks, observability), and full quality/delivery tooling.

**Out of scope (Tier 4 — future work):** custom fields/workflows per tenant, sprints/epics/
roadmaps, SSO/SAML + SCIM, schema-per-tenant isolation, multi-region data residency, plugin
marketplace, model fine-tuning.

### 1.3 Definitions, Acronyms, Abbreviations
| Term | Meaning |
|------|---------|
| Tenant / Org | An organization; the top-level data-isolation boundary. |
| RBAC | Role-Based Access Control (Owner / Admin / Member). |
| RAG | Retrieval-Augmented Generation — answering from retrieved tenant data. |
| Agent | An LLM that plans and calls tools (functions) to act on the system. |
| Tool use | LLM invoking application functions under controlled permissions. |
| pgvector | PostgreSQL extension for vector similarity search. |
| Embedding | Vector representation of text used for semantic search/RAG. |
| Presence | Realtime indication of which users are viewing a resource. |
| Eval | Automated quality test of AI output against a golden set. |
| DTO | Data Transfer Object (validated request/response shape). |

### 1.4 References
- NestJS documentation (modules, guards, gateways, providers)
- Claude API: tool use, streaming, prompt caching, structured output
- PostgreSQL + pgvector; Redis pub/sub; BullMQ; OpenTelemetry; Prometheus

### 1.5 Overview
Section 2 gives the big picture (actors, constraints, assumptions). Section 3 specifies functional
requirements by domain. Section 4 covers external interfaces. Section 5 covers non-functional
requirements. Section 6 covers the data model. Section 7 covers delivery/quality. Appendices hold
the requirements traceability matrix and build order.

---

## 2. Overall Description

### 2.1 Product Perspective
Flowboard is a self-contained backend-centric SaaS. It exposes a REST + WebSocket API (optionally
documented via OpenAPI). It depends on PostgreSQL (with pgvector), Redis (cache + pub/sub +
BullMQ), and the Claude API. It is designed to run as multiple stateless app instances behind a
load balancer, with realtime state coordinated through Redis.

```
                 ┌───────────────┐
   Clients ───▶  │  NestJS app   │ ◀── WebSocket gateway (Redis pub/sub fan-out)
  (web/API)      │  (stateless)  │
                 │   N instances │
                 └──────┬────────┘
            ┌───────────┼───────────────┬───────────────┐
        PostgreSQL    Redis           BullMQ          Claude API
        + pgvector  (cache/pubsub)   (workers)     (Haiku / Opus)
```

### 2.2 Product Functions (summary)
- Manage organizations, users, teams, and roles.
- Manage projects, issues, comments, labels, and Kanban boards.
- Collaborate in real time (live boards, presence, typing, collaborative editing, notifications).
- AI-assist: author issues, auto-triage, ask-your-workspace (RAG), and an RBAC-aware agent.
- Operate the platform: background jobs, usage metering, billing hooks, observability.

### 2.3 User Classes and Characteristics
| Actor | Description | Key capabilities |
|-------|-------------|------------------|
| Owner | Creator/owner of an org. | Full control incl. billing, delete org. |
| Admin | Org administrator. | Manage teams, members, projects, settings. |
| Member | Regular user. | Work on projects/issues they can access. |
| AI Agent | System actor acting on a user's behalf. | Only what the invoking user may do. |
| System (jobs) | Background workers. | Ingestion, async AI, notifications, digests. |

### 2.4 Operating Environment
- Runtime: Node.js LTS, NestJS.
- Data: PostgreSQL 15+ with pgvector; Redis 7+.
- Deployment: Docker containers; docker-compose for local; CI via GitHub Actions.
- External: Claude API (Opus 4.8 for reasoning/agent, Haiku 4.5 for high-volume tasks).

### 2.5 Design & Implementation Constraints
- **Strict tenant isolation** must be enforced structurally, not by convention.
- No `synchronize: true`; all schema changes via migrations.
- All AI calls must have timeouts, retries, and a fallback path.
- Prompts are versioned config, never inline string literals scattered in code.
- The system must remain functional (degraded) when the AI provider is unavailable.

### 2.6 Assumptions and Dependencies
- A single Postgres database is shared across tenants with row-level scoping (not schema-per-tenant).
- Embeddings and chat use the Claude API; availability and rate limits apply.
- Email delivery (invites/notifications) uses a pluggable provider (can be stubbed locally).

---

## 3. Functional Requirements

> IDs are grouped by domain. Each requirement notes its tier `[T1|T2|T3]`.
> "MUST" = mandatory; "SHOULD" = strongly recommended.

### 3.1 Tenancy & Identity (FR-TEN)

- **FR-TEN-1 `[T1]`** The system MUST allow a new user to sign up and create an organization; the
  creating user becomes the **Owner**. The org is the tenant boundary.
- **FR-TEN-2 `[T1]`** The system MUST authenticate users via JWT access tokens with refresh-token
  rotation. Refresh tokens MUST be revocable.
- **FR-TEN-3 `[T2]`** Owners/Admins MUST be able to invite users by email; an invite link allows
  the recipient to join the org. Invites expire and are single-use.
- **FR-TEN-4 `[T2]`** The system MUST enforce **RBAC** with roles Owner, Admin, Member via route
  guards and a `@Roles()` decorator. Role checks MUST be deny-by-default.
- **FR-TEN-5 `[T2]`** The system MUST support a team hierarchy within an org (org → teams →
  members). A user may belong to multiple teams.
- **FR-TEN-6 `[T1/T2]`** Every data-accessing operation MUST be scoped by `orgId`. A
  `@CurrentTenant()` decorator and a tenant-scoped base repository/guard MUST make cross-tenant
  reads/writes structurally impossible (not merely filtered ad hoc).
- **FR-TEN-7 `[T3]`** Orgs MUST be able to create/revoke **API keys** for programmatic access; API
  keys carry an org + role scope.
- **FR-TEN-8 `[T3]`** Orgs SHOULD be able to register **webhooks** to receive selected domain
  events (issue created/updated, etc.) with signed payloads and retry.

### 3.2 Core Domain — Tracker (FR-CORE)

- **FR-CORE-1 `[T1]`** Users MUST be able to create, read, update, and delete **Projects**; a
  project belongs to a team.
- **FR-CORE-2 `[T1]`** Users MUST be able to CRUD **Issues** with: title, description, status,
  priority, assignee, labels, due date.
- **FR-CORE-3 `[T1]`** Issues MUST move through a status workflow: Todo → In-Progress → In-Review →
  Done. The ordering is fixed in T1 (configurable per tenant is Tier 4).
- **FR-CORE-4 `[T2]`** Users MUST be able to view and manage issues on a **Kanban board** with
  drag-and-drop reordering; card positions MUST be persisted (stable ordering).
- **FR-CORE-5 `[T2]`** Users MUST be able to add **comments** to issues.
- **FR-CORE-6 `[T2]`** The system MUST keep a per-issue **activity log / audit trail** (who changed
  what field, old→new value, timestamp).
- **FR-CORE-7 `[T2]`** Users MUST be able to apply **labels/tags** and **filter/search** issues by
  status, assignee, label, priority, and text.

### 3.3 Realtime Collaboration (FR-RT)

- **FR-RT-1 `[T1→T2]`** The system MUST broadcast issue/card create, move, and update events to all
  clients viewing the relevant board, via a NestJS **WebSocket gateway**, with no manual refresh.
- **FR-RT-2 `[T2]`** Realtime fan-out MUST use **Redis pub/sub** so that multiple app instances
  stay synchronized (horizontal scaling).
- **FR-RT-3 `[T2]`** The system MUST show **presence** — which users are currently viewing a given
  board/issue.
- **FR-RT-4 `[T2]`** The system MUST show **typing indicators** when a user is composing a comment.
- **FR-RT-5 `[T3]`** The system MUST support **collaborative rich-text** editing of issue
  descriptions with concurrent editors, using optimistic concurrency or a CRDT-lite approach
  (chosen approach documented).
- **FR-RT-6 `[T3]`** The system MUST deliver **live notifications** (fan-out) for @mentions,
  assignment changes, and status changes.
- **FR-RT-7 `[T3]`** WebSocket connections MUST handle reconnection and **event resume** so that no
  events are lost across a brief disconnect (sequence/cursor based).
- **FR-RT-8 `[T2/T3]`** All realtime channels MUST be tenant- and authorization-scoped: a client
  only receives events for resources it is permitted to see.

### 3.4 Artificial Intelligence (FR-AI)

- **FR-AI-1 `[T1]`** The system MUST generate an issue **title + description** from a short
  one-line prompt, returning structured output. Uses a fast model (Haiku 4.5).
- **FR-AI-2 `[T2]`** On issue creation, the system MUST run **auto-triage**: classify the issue,
  suggest labels, and suggest a priority (Haiku 4.5). Suggestions are advisory (user can accept).
- **FR-AI-3 `[T2]`** The system MUST provide **per-tenant RAG** ("ask your workspace"):
  - **FR-AI-3.1** Ingestion pipeline MUST chunk issues/comments/docs, compute embeddings, and store
    them in **pgvector**.
  - **FR-AI-3.2** Retrieval MUST filter strictly by tenant via namespace/metadata so that **no
    cross-tenant chunk can ever be retrieved**.
  - **FR-AI-3.3** Retrieval SHOULD use **hybrid search** (semantic + keyword) with re-ranking.
  - **FR-AI-3.4** Answers MUST be **grounded with citations** linking back to source issues/comments.
  - **FR-AI-3.5** The index MUST be updated when underlying data changes (create/update/delete).
- **FR-AI-4 `[T3]`** The system MUST provide an **RBAC-aware AI agent** with tool use:
  - **FR-AI-4.1** The agent MAY call application tools (create issue, assign, query, summarize).
  - **FR-AI-4.2** Tools MUST execute **under the invoking user's permissions** — the agent can do
    nothing the user could not do directly.
  - **FR-AI-4.3** The agent MUST support multi-step planning with guardrails (max steps, allowed
    tools per role).
  - **FR-AI-4.4** Every agent action MUST be recorded in an **audit log**.
- **FR-AI-5 `[T3]`** AI responses MUST support **streaming** of tokens to the client through the
  WS/SSE gateway.
- **FR-AI-6 `[T3]`** The system MUST perform **model routing**: Haiku 4.5 for cheap/high-volume
  tasks, Opus 4.8 for agentic/reasoning tasks.
- **FR-AI-7 `[T3]`** The system MUST use **prompt caching** (Claude) where applicable and SHOULD
  add **semantic caching** of repeated queries to cut cost/latency.
- **FR-AI-8 `[T3]`** Prompts MUST be managed as **versioned configuration**, not inline literals.
- **FR-AI-9 `[T3]`** The system MUST include an **eval suite** that measures RAG answer quality
  against a curated golden set, runnable in CI.
- **FR-AI-10 `[T3]`** AI inputs MUST be validated; the system MUST account for **prompt injection**
  in RAG (treat retrieved user-authored text as untrusted) and handle **PII** appropriately.

### 3.5 Platform / Billing / Cross-cutting (FR-PLAT)

- **FR-PLAT-1 `[T3]`** The system MUST run async work on a **BullMQ** queue: embedding ingestion,
  async AI, notification fan-out, scheduled digests.
- **FR-PLAT-2 `[T3]`** The system MUST track **per-tenant usage metering** (e.g., AI tokens, active
  users) and expose **Stripe billing hooks** (subscription + usage records).
- **FR-PLAT-3 `[T3]`** The system MUST enforce **per-tenant AI budgets/limits**; requests beyond a
  tenant's limit are rejected or throttled with a clear error.
- **FR-PLAT-4 `[T3]`** The system MUST maintain a platform-wide **audit log** (security-relevant and
  agent actions), queryable by Admins.
- **FR-PLAT-5 `[T3]`** AI provider calls MUST have **timeouts, retries with backoff, a fallback
  model, and graceful degradation** when the provider is unavailable.

### 3.6 API & Data Quality (FR-API)

- **FR-API-1 `[T2→T3]`** The HTTP API MUST be documented via **OpenAPI/Swagger**.
- **FR-API-2 `[T1]`** All request payloads MUST be validated via DTOs (`class-validator`); invalid
  input returns a consistent **error envelope** with field-level detail.
- **FR-API-3 `[T3]`** The API MUST support **versioning** (e.g., `/v1`).
- **FR-API-4 `[T2→T3]`** Persistence MUST use **migrations** (no auto-sync); schema MUST include
  appropriate indexes; queries MUST avoid N+1 and use connection pooling.

---

## 4. External Interface Requirements

### 4.1 User / Client Interfaces
- REST + WebSocket API consumed by a web client (frontend out of scope for this SRS but assumed).
- Swagger UI for interactive API exploration.

### 4.2 API Interfaces (representative)
| Area | Method/Channel | Path/Event |
|------|----------------|-----------|
| Auth | POST | `/v1/auth/signup`, `/v1/auth/login`, `/v1/auth/refresh` |
| Orgs | CRUD | `/v1/orgs`, `/v1/orgs/:id/members`, `/v1/orgs/:id/invites` |
| Teams | CRUD | `/v1/teams` |
| Projects | CRUD | `/v1/projects` |
| Issues | CRUD | `/v1/issues`, `/v1/issues/:id/comments` |
| Board | GET/PATCH | `/v1/boards/:projectId`, reorder endpoint |
| AI | POST | `/v1/ai/draft-issue`, `/v1/ai/ask` (SSE), `/v1/ai/agent` (SSE) |
| Realtime | WS events | `board.update`, `presence`, `typing`, `notification` |
| Webhooks | CRUD | `/v1/webhooks` |

### 4.3 External Service Interfaces
- **Claude API** — chat completions (streaming), tool use, embeddings (or chosen embedding model),
  prompt caching.
- **Stripe** — subscriptions, usage records, webhook receipt (signature verification).
- **Email provider** — invites and notification emails (pluggable, stubbable).

---

## 5. Non-Functional Requirements

### 5.1 Security (NFR-SEC)
- **NFR-SEC-1** Tenant isolation MUST be enforced structurally and MUST be covered by an automated
  **cross-tenant leakage test**.
- **NFR-SEC-2** Passwords hashed (argon2/bcrypt); secrets via env/secret store, never committed.
- **NFR-SEC-3** All endpoints authenticated/authorized by default (deny-by-default).
- **NFR-SEC-4** Input validation on all external input; output encoding to prevent injection.
- **NFR-SEC-5** RAG-retrieved content treated as untrusted (prompt-injection hardening).
- **NFR-SEC-6** Stripe/webhook signatures verified; rate limiting on auth and AI endpoints.

### 5.2 Performance & Scalability (NFR-PERF)
- **NFR-PERF-1** App instances are stateless; realtime scales horizontally via Redis pub/sub.
- **NFR-PERF-2** Standard read endpoints SHOULD respond < 200 ms p95 (excluding AI).
- **NFR-PERF-3** AI responses MUST stream first token quickly; long work runs async via BullMQ.
- **NFR-PERF-4** Database queries MUST be indexed and free of N+1; use connection pooling.

### 5.3 Reliability & Availability (NFR-REL)
- **NFR-REL-1** AI/provider failures MUST degrade gracefully, never crash a request path.
- **NFR-REL-2** Background jobs MUST be retryable and idempotent.
- **NFR-REL-3** Health checks (`@nestjs/terminus`) MUST cover DB, Redis, and queue.

### 5.4 Observability (NFR-OBS)
- **NFR-OBS-1** Structured logging (Pino) with correlation/tenant IDs.
- **NFR-OBS-2** Distributed tracing via OpenTelemetry across HTTP, WS, queue, and AI calls.
- **NFR-OBS-3** Prometheus metrics (request rates, latencies, queue depth, AI tokens/cost).

### 5.5 Maintainability (NFR-MAINT)
- **NFR-MAINT-1** Clean NestJS module boundaries; dependency injection throughout.
- **NFR-MAINT-2** Versioned prompts and centralized AI client abstraction.
- **NFR-MAINT-3** Consistent error handling and DTO validation.

### 5.6 Testability (NFR-TEST)
- **NFR-TEST-1** Unit + integration + e2e tests; integration uses **Testcontainers** for real
  Postgres/Redis.
- **NFR-TEST-2** Cross-tenant isolation test is mandatory and runs in CI.
- **NFR-TEST-3** RAG eval suite runs in CI against a golden set.

---

## 6. Data Model (logical)

Core entities and key relationships (multi-tenant; every business table carries `org_id`):

- **Organization** (id, name, plan, created_at)
- **User** (id, email, password_hash, name) — membership via OrgMember
- **OrgMember** (org_id, user_id, role: owner|admin|member)
- **Team** (id, org_id, name) / **TeamMember** (team_id, user_id)
- **Project** (id, org_id, team_id, name, key)
- **Issue** (id, org_id, project_id, title, description, status, priority, assignee_id, due_date,
  board_position)
- **Label** (id, org_id, name, color) / **IssueLabel** (issue_id, label_id)
- **Comment** (id, org_id, issue_id, author_id, body, created_at)
- **ActivityLog** (id, org_id, issue_id, actor_id, field, old_value, new_value, created_at)
- **ApiKey** (id, org_id, hashed_key, scope, created_at, revoked_at)
- **Webhook** (id, org_id, url, events[], secret)
- **EmbeddingChunk** (id, org_id, source_type, source_id, content, embedding vector, metadata) —
  pgvector; **org_id is part of every retrieval filter**
- **PromptVersion** (id, key, version, template, model, created_at)
- **AgentAction** (id, org_id, user_id, tool, input, output, status, created_at) — agent audit
- **UsageRecord** (id, org_id, metric, quantity, period, created_at) — metering/billing

> Isolation rule: no query touches a business table without an `org_id` predicate, enforced by the
> tenant-scoped base repository. The cross-tenant test asserts this for every entity.

---

## 7. Delivery & Quality

- **Containers:** multi-stage Dockerfile; docker-compose (app + Postgres/pgvector + Redis).
- **CI (GitHub Actions):** lint → typecheck → unit → integration (Testcontainers) → build →
  (optional) deploy. RAG eval runs as a gated job.
- **Docs:** README written as a **design doc** — architecture diagram, key trade-offs (row-level vs
  schema-per-tenant, CRDT vs OT, model routing rationale), and a "what I'd do at scale" section
  pointing at Tier 4.

---

## Appendix A — Build Order (recommended)
1. **§3.1 Tenancy & Identity** (FR-TEN) — foundation + isolation primitives.
2. **§3.2 Core Domain** (FR-CORE) — projects/issues/board/comments.
3. **§3.5 Platform plumbing** (FR-PLAT: queue, Redis, observability) — needed by realtime + AI.
4. **§3.3 Realtime** (FR-RT) — live board, presence, typing, collaboration, notifications.
5. **§3.4 AI** (FR-AI) — authoring, triage, RAG, agent, streaming, evals.
- **§3.6 / §5–§7 quality** run **continuously** from day one (tests, migrations, CI, docs).

## Appendix B — Tier Map
| Tier | Theme | Domains |
|------|-------|---------|
| T1 | MVP / skeleton | FR-TEN 1–2,6; FR-CORE 1–3; FR-RT 1; FR-AI 1; FR-API 2 |
| T2 | Portfolio-ready | FR-TEN 3–6; FR-CORE 4–7; FR-RT 1–4,8; FR-AI 2–3; FR-API 1,4 |
| T3 | Full senior signal | FR-TEN 7–8; FR-RT 5–7; FR-AI 4–10; FR-PLAT 1–5; FR-API 1,3,4 |
| T4 | Market-ready (future) | Custom fields/workflows, sprints, SSO/SAML+SCIM, schema-per-tenant, multi-region, marketplace, fine-tuning |

## Appendix C — Out of Scope (Tier 4, future work)
Custom fields & per-tenant configurable workflows; sprints/epics/roadmaps; SSO/SAML + SCIM
provisioning; schema-per-tenant isolation option; multi-region data residency; plugin/marketplace
ecosystem; model fine-tuning and per-tenant prompt training.
