# Implementation Plan & Roadmap — Flowboard

**Version:** 1.5
**Status:** M4 complete — M5 next
**Last updated:** 2026-06-21
**Companions:** [SRS.md](./SRS.md) · [ARCHITECTURE.md](./ARCHITECTURE.md)

This plan turns the SRS into a sequenced, milestone-by-milestone build. Each milestone is a
**shippable checkpoint** with its own demo and tests. The order follows the architecture's
dependency direction: foundation → domain → plumbing → realtime → AI, with quality running
continuously.

The product is a **monorepo**: a `backend/` (NestJS + Postgres + TypeORM) and a `frontend/`
(Next.js). Each milestone has a backend track and, where it produces user-visible behavior, a
frontend track.

> Effort estimates assume one developer working part-time and are planning aids, not commitments.

---

## 0. Sequencing at a glance

```
M0 Foundation ─▶ M1 Tenancy/Auth ─▶ M2 Core Tracker ─▶ M3 Platform plumbing
                                                              │
                                          M4 Realtime ◀───────┘
                                                              │
   M5 AI: authoring+triage ─▶ M6 AI: RAG ─▶ M7 AI: agent ─▶ M8 Billing/Hardening
```

| Milestone | Theme | Tier | Rough effort |
|-----------|-------|------|--------------|
| M0 | Project foundation & infra | — | 2–4 days |
| M1 | Tenancy, auth, RBAC, isolation | T1/T2 | 1–1.5 wk |
| M2 | Core tracker domain + board | T1/T2 | 1.5–2 wk |
| M3 | Platform plumbing (queue, Redis, observability) | T3 | 4–6 days |
| M4 | Realtime collaboration | T2/T3 | 1.5–2 wk |
| M5 | AI authoring + triage | T1/T2 | 4–6 days |
| M6 | AI per-tenant RAG | T2 | 1.5–2 wk |
| M7 | RBAC-aware AI agent | T3 | 1–1.5 wk |
| M8 | Billing, metering, hardening, evals | T3 | 1–1.5 wk |

---

## M0 — Project Foundation & Infrastructure
**Goal:** a running, observable, testable NestJS backend + a Next.js frontend wired to it.

### M0 — Backend track (NestJS + Postgres + TypeORM)
- [x] NestJS app scaffold; `core/config` env schema + validation (fail-fast boot).
- [x] Database module (**TypeORM** + Postgres) + **migration setup** (no auto-sync); shared
      `data-source.options` used by both runtime and CLI.
- [x] `core/errors`: global exception filter + consistent error envelope.
- [x] `core/logger`: Pino structured logging (pretty in dev, JSON in prod).
- [x] `observability`: Prometheus `/metrics` (default runtime metrics) + `/health` (terminus, DB ping).
- [x] `api`: Swagger at `/docs`; URI API versioning (`/v1`, health/metrics version-neutral).
- [x] Jest unit test (green offline) + **Testcontainers** e2e (real Postgres) wired.
- [ ] OpenTelemetry tracing — deferred to M3 (wired alongside queue/Redis spans).
- [x] First real migration — landed in M1 with the identity entities.

### M0 — Frontend track (Next.js)
- [x] Next.js (App Router) + TypeScript scaffold.
- [x] `lib/api.ts` typed backend client; `.env` → `NEXT_PUBLIC_API_URL`.
- [x] Landing page showing live **backend health + DB status** (connectivity proof).
- [x] Base layout, global styles.

### M0 — Infra / delivery
- [x] `docker-compose`: postgres + redis + backend + frontend (healthchecks, depends_on).
- [x] Multi-stage Dockerfiles for backend and frontend.
- [x] GitHub Actions CI: backend (build → unit → e2e) + frontend (lint → build).

**Exit:** `docker compose up --build` runs the stack; the Next.js page shows "Backend online" with
DB status; `/docs`, `/health`, `/metrics` respond; CI green.
**SRS:** NFR-OBS-*, NFR-TEST-1, FR-API-1/2/3, FR-API-4 (migrations).
**Note:** pgvector image swap (`postgres` → `pgvector/pgvector`) is deferred to M6 when RAG needs it.

---

## M1 — Tenancy, Identity, Auth, RBAC
**Goal:** secure multi-tenant foundation with structural isolation.

- [x] `identity/orgs`, `identity/users`: signup creates org + Owner *(FR-TEN-1)*.
- [x] `core/auth`: JWT + **refresh rotation**, revocation *(FR-TEN-2)*.
- [x] `core/tenancy`: `TenantContext` (request-scoped) + `@CurrentTenant()` + **TenantScopedRepository** *(FR-TEN-6)*.
- [x] `core/rbac`: `@Roles()` + `RolesGuard`, deny-by-default *(FR-TEN-4)*.
- [x] `identity/members`, `identity/teams`: membership + team hierarchy *(FR-TEN-4/5)*.
- [x] `identity/invites`: email invite → join (expiring, single-use) *(FR-TEN-3)*.
- [x] **Cross-tenant isolation test** in CI (asserts no entity leaks across orgs) *(NFR-SEC-1)*.

**Exit:** two orgs can't see each other's data — proven by an automated test.
**SRS:** FR-TEN-1..6, NFR-SEC-1..3.

---

## M2 — Core Tracker Domain
**Goal:** the actual product — projects, issues, board.

- [x] `tracker/projects` CRUD (belongs to team) *(FR-CORE-1)*.
- [x] `tracker/issues` CRUD: title, description, status, priority, assignee, labels, due date *(FR-CORE-2)*.
- [x] Status workflow Todo→In-Progress→In-Review→Done *(FR-CORE-3)*.
- [x] `tracker/board`: Kanban with **persisted drag-and-drop ordering** (sparse-float `position`) *(FR-CORE-4)*.
- [x] `tracker/comments` *(FR-CORE-5)*.
- [x] `tracker/activity`: per-issue audit trail (field, old→new, actor) *(FR-CORE-6)*.
- [x] `tracker/labels` + filter/search by status/assignee/label/priority/text *(FR-CORE-7)*.
- [x] Indexes on `org_id` + hot query paths (composite board index); N+1 avoided via join-loaded labels *(FR-API-4)*.
- [x] **Brought forward from M4:** a board WebSocket gateway broadcasting issue/comment
      create/update/move/delete to tenant-scoped rooms, JWT-authed at the handshake
      *(FR-RT-1/8)*. Redis fan-out for multi-instance scale (FR-RT-2) stays in M4.

**Exit:** a user can run a real project on a board via the API; Swagger documents it all.
Frontend Kanban board with native drag-and-drop + live updates. Verified by unit tests
(issue service, board math), a Testcontainers e2e (workflow + isolation), and a React
component test.
**SRS:** FR-CORE-1..7, FR-RT-1/8.

---

## M3 — Platform Plumbing
**Goal:** the shared infrastructure realtime + AI depend on.

- [x] `platform/jobs`: **BullMQ** root (retry + backoff defaults) + a worker process
      role (`worker.ts`, compose `worker` service, `APP_ROLE` gating); the audit
      processor is retryable and idempotent (stable `event_id` + unique index)
      *(FR-PLAT-1, NFR-REL-2)*.
- [x] `core/redis`: shared ioredis client + JSON cache service; **Redis pub/sub adapter**
      wired into the board gateway so `server.to(room).emit()` fans out across
      instances *(FR-RT-2, ADR-3)*.
- [x] `platform/audit`: platform audit log (entity + migration), recorded off the queue
      and queryable by Admins, org-scoped; wired into `issue.created` *(FR-PLAT-4)*.
- [x] Observability: `bullmq_queue_jobs{queue,state}` queue-depth gauge at `/metrics`;
      `/health` now covers DB **+ Redis + queue** *(NFR-REL-3)*. (Full OpenTelemetry
      span export still deferred — needs a collector; structured job logging is in place.)

**Exit:** issue creation enqueues an audit event, the worker persists it, and an Admin
reads it back; Redis cache round-trips — all proven by a Testcontainers e2e (real
Postgres + Redis). The three earlier e2e suites now boot against Redis too via a shared
test harness.
**SRS:** FR-PLAT-1/4, NFR-REL-2/3, FR-RT-2.

---

## M4 — Realtime Collaboration
**Goal:** live, multi-user boards.

- [x] WS gateway with Redis-adapter fan-out + JWT-authed, tenant-scoped channels
      *(FR-RT-1/2/8)* — landed in M2/M3, extended here.
- [x] Live board: create/move/update/delete broadcast as one ordered `board`
      envelope stream, no refresh *(FR-RT-1)*.
- [x] Presence (Redis-backed, de-duped per user) *(FR-RT-3)* and typing relay
      *(FR-RT-4)*.
- [x] Collaborative descriptions via **optimistic concurrency** (version check →
      409 on a stale base, live broadcast of the new text). OT/CRDT remains the
      Tier-4 upgrade per ADR-4 *(FR-RT-5)*.
- [x] Notifications for assignment / status / @mention, **delivered via a BullMQ
      job** (persist + live push to the user's room), with a REST + bell UI
      *(FR-RT-6)*.
- [x] Reconnection + **event resume**: per-board sequence + a Redis replay buffer;
      the client resubscribes with its last seq and is replayed what it missed
      *(FR-RT-7)*.

**Exit:** two sessions see each other's board changes, presence, and typing live;
proven by a real socket.io e2e (broadcast, presence, typing, resume-after-disconnect)
plus HTTP coverage of optimistic editing and notification delivery. Frontend: presence
avatars, typing indicator, notifications bell, and a collaborative description editor.
**SRS:** FR-RT-1..8.

---

## M5 — AI: Authoring & Triage
**Goal:** first AI value; establish the resilient AI core.

- [x] `ai/llm`: **LlmService** — single entry point with model routing (per-call →
      tenant config → provider default), per-request **timeout** + **retry/backoff** on
      transient (429/5xx/network) faults, and graceful 503 degradation. Provider-agnostic
      bring-your-own-key core (Anthropic/Gemini/OpenAI-compatible) resolving tenant config
      with a global env **fallback** *(FR-AI-5/6/7, FR-PLAT-5)*. (Prompt caching is a
      provider-specific optimisation deferred until token cost warrants it.)
- [x] `ai/prompts`: **versioned prompt registry** — every prompt is version-pinned and
      built from typed vars; features reference templates instead of inlining text *(FR-AI-8)*.
- [x] `ai/authoring`: draft issue title+description from a one-liner via **structured
      JSON output**, parsed and bounded *(FR-AI-1)*. (Uses the tenant's configured model
      rather than hard-coding Haiku, so BYOK stays honoured.)
- [x] `ai/triage`: advisory priority + label suggestions, constrained to the org's own
      labels and the fixed priority scale — anything off-list is dropped *(FR-AI-2)*.
- [x] AI input validation (bounded DTOs) + basic **PII redaction** (emails/phones/card &
      SSN-shaped runs) applied before text leaves the system *(FR-AI-10)*.

**Exit:** drafting an issue from a one-liner works; issues get advisory triage suggestions;
AI provider outage / misconfig degrades gracefully to a clean 503. Verified by unit tests
(PII redaction, triage validation) with the AI core wired into Swagger.
**SRS:** FR-AI-1/2/5..8/10, FR-PLAT-5.

---

## M6 — AI: Per-Tenant RAG ("Ask Your Workspace")
**Goal:** grounded Q&A over the org's own data, strictly isolated.

- [x] pgvector `embedding_chunk` table carrying `org_id`, with an HNSW cosine
      index + a GIN index on a generated `content_tsv`; migration + image swap to
      `pgvector/pgvector:pg16` *(ADR-6)*.
- [x] Ingestion job (**BullMQ**): chunk → embed → upsert, replace-by-source so it's
      idempotent; re-index enqueued from issue/comment create/update/delete, plus an
      Owner/Admin backfill endpoint *(FR-AI-3.1/3.5)*. Embeddings are app-level
      (OpenAI-compatible, 1536-dim) since the vector column is shared; unconfigured
      degrades to no-op.
- [x] Retrieval **filters by `org_id` as the first SQL predicate, before similarity**
      *(FR-AI-3.2)* — tenant isolation is a hard predicate, not a ranking hint.
- [x] **Hybrid search** (semantic cosine + keyword full-text) fused with **Reciprocal
      Rank Fusion** *(FR-AI-3.3)*.
- [x] Grounded answers **with citations** over **SSE** (a `citations` event then an
      `answer` event); retrieved text treated as untrusted data, not instructions
      *(FR-AI-3.4, FR-AI-5, NFR-SEC-5)*. (SSE emits the answer as one event; true
      token-level streaming awaits a streaming `LlmService`.)
- [x] **Semantic cache** of repeated queries — keyed by the question embedding
      (cosine ≥ 0.95), per-tenant, short-lived in Redis *(FR-AI-7)*.
- [x] **Cross-tenant retrieval e2e** (Testcontainers + pgvector): an org's chunk with a
      vector identical to the query still never surfaces for another org *(NFR-SEC-1/5)*.

**Exit:** ask a natural-language question, get a cited answer from only your org's data
over SSE; the index stays in sync with writes; isolation proven by an automated test.
**SRS:** FR-AI-3.*, FR-AI-5/7, NFR-SEC-5.

---

## M7 — AI: RBAC-Aware Agent
**Goal:** an assistant that can *act*, never beyond the user's authority.

- [x] `ai/agent`: a tool registry bound to the invoking user's `TenantContext` +
      role; tools reuse the real `IssuesService`, so an agent action takes the same
      audited / broadcast / re-indexed path as a human one *(FR-AI-4.1/4.2, ADR-8)*.
- [x] Tools: `query_issues`, `create_issue`, `assign_issue`, `delete_issue` (Admin+),
      each gated by a per-tool `minRole` **re-checked before every call** — a
      disallowed call is denied and audited, never executed *(FR-AI-4.2)*. (Summarize
      is the agent's final synthesized answer, not a side-effecting tool.)
- [x] A bounded ReAct loop: the model proposes a JSON action, the agent executes or
      denies, feeds the result back, and finalizes — **guardrails**: `MAX_STEPS=8` and
      a per-role allow-list *(FR-AI-4.3)*.
- [x] **Agent action audit log** (`agent_actions`) — one row per tool attempt incl.
      denials, grouped by run, Admin-readable *(FR-AI-4.4)*.
- [x] Agent steps **streamed over SSE** (one event per step, then the answer) *(FR-AI-5)*.
- [x] Tests: a Member's attempt at the Admin-only delete tool is denied + audited and
      never executes; plus happy-path, Admin-elevation, and step-budget guardrail.

**Exit:** "summarize overdue bugs and assign them" works for an Admin and is blocked
appropriately for a Member; every action is audited. Verified by unit tests.
**SRS:** FR-AI-4.*, FR-AI-5.

**Exit:** "summarize overdue bugs and assign them" works for an Admin and is blocked appropriately for a Member.
**SRS:** FR-AI-4.*, FR-AI-5.

---

## M8 — Billing, Metering, Hardening & Evals
**Goal:** make it production-shaped and prove AI quality.

- [x] `platform/metering`: per-tenant usage — AI **tokens** as an atomic per-period
      counter in Postgres, **active users** as a per-period Redis set; metered at the
      single `LlmService` chokepoint so every token is counted once *(FR-PLAT-2)*.
- [x] Per-tenant **AI budgets/limits**: an optional monthly token cap (Owner/Admin
      sets it); the chokepoint throttles with a clear **429 `ai_budget_exceeded`**
      before spending tokens, and a `/v1/usage` endpoint shows usage + remaining *(FR-PLAT-3)*.
- [ ] `platform/billing`: **Stripe** subscriptions + usage records + webhook signature verify *(FR-PLAT-2, NFR-SEC-6)*.
- [ ] `identity/api-keys` *(FR-TEN-7)* and `platform/webhooks` (signed, retried) *(FR-TEN-8)*.
- [ ] `ai/evals`: **golden-set RAG eval** harness, gated in CI *(FR-AI-9, NFR-TEST-3)*.
- [ ] Security pass: rate limits on auth + AI, prompt-injection hardening review *(NFR-SEC-4/5/6)*.
- [ ] **README as design doc**: architecture diagram, trade-offs, "what I'd do at scale" → Tier 4.

**Exit:** metered, billed, budget-enforced, eval-gated, documented. Portfolio-ready.
**SRS:** FR-PLAT-2/3, FR-TEN-7/8, FR-AI-9, NFR-SEC-4..6, NFR-TEST-3.

---

## Continuous (every milestone)
- Write **unit + integration (Testcontainers) + e2e** tests as features land — never deferred.
- Keep **migrations** in lock-step with schema changes.
- Update **Swagger** + the README design doc.
- Keep CI green; add the eval gate once M6 lands.

---

## Risk register
| Risk | Impact | Mitigation |
|------|--------|-----------|
| Tenant leakage | Critical (security) | Structural base repo + mandatory cross-tenant tests (M1, M6). |
| Realtime scale-out bugs | High | Redis fan-out + multi-instance test in M4. |
| AI cost/latency blow-up | Medium | Model routing, caching, budgets, async jobs (M5/M6/M8). |
| Claude API details drift | Medium | Verify model IDs/pricing/API shapes before M5 (see note below). |
| CRDT complexity | Medium | Start optimistic/OT; upgrade only if needed (ADR-4). |

## Pre-M5 checklist (AI accuracy)
Before starting M5, confirm against current docs: **Claude model IDs**, **pricing**, and the
**streaming / tool-use / embedding API** shapes. The model references in these docs (Opus 4.8,
Haiku 4.5) come from general knowledge and must be validated against the live API.

---

## Definition of Done (per milestone)
1. Code merged with green CI (lint, typecheck, unit, integration, build).
2. New endpoints documented in Swagger; DTOs validated.
3. Tests cover happy path + tenant isolation + key failure modes.
4. Migrations present; no auto-sync.
5. Observability hooks (logs/traces/metrics) on new paths.
6. README/design-doc updated for the milestone.
