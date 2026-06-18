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

NestJS · PostgreSQL + pgvector · Redis · BullMQ · WebSockets · Claude (Anthropic) API · Docker

## Documentation

- [Software Requirements Specification](docs/SRS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Implementation Plan & Roadmap](docs/PLAN.md)

## Status

Early stage — specification and architecture are done; implementation follows the milestone plan
(M0 → M8) in [docs/PLAN.md](docs/PLAN.md).
