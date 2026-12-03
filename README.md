# DevLens

Repository-aware pull request intelligence for GitHub. DevLens aims to answer "what else might break if this change merges?" by analysing dependency relationships, not just the diff.

> **Status: early foundation.** Only the project skeleton exists today. Everything under [Roadmap](#roadmap) is planned, not built.

## What works today

- A TypeScript monorepo (pnpm workspaces).
- A Fastify API with a `GET /health` endpoint that reports database connectivity.
- A React + Vite frontend that calls the API and shows its status.
- PostgreSQL via Docker Compose.
- Automated tests for the health endpoint (Vitest).

## Quick start

Requirements: Node 22+, pnpm (`corepack enable pnpm`), Docker.

```bash
pnpm install
cp .env.example .env
pnpm db:up          # start PostgreSQL
pnpm dev:api        # API on http://localhost:3001
pnpm dev:web        # web on http://localhost:5173 (proxies /api to the API)
```

Check it:

```bash
curl -i localhost:3001/health   # 200 {"status":"ok","checks":{"database":"up"}}
docker compose stop postgres
curl -i localhost:3001/health   # 503 {"status":"degraded","checks":{"database":"down"}}
```

Run checks: `pnpm test` and `pnpm typecheck`.

## Repository layout

```text
apps/
  api/        Fastify HTTP API
  web/        React dashboard
packages/
  shared/     Types shared between api and web
docker-compose.yml   Local PostgreSQL
```

## Architecture

DevLens is a **modular monolith with asynchronous background workers**. One deployable backend with clear internal boundaries is simpler to build, test and self-host than microservices, and the boundaries let us extract a service later if real load justifies it.

Planned flow:

```text
GitHub webhook -> API (verify signature, persist) -> PostgreSQL
                                                        |
                                              outbox dispatcher
                                                        v
                                             Redis/BullMQ job queue
                                                        v
                         Worker: ingest -> parse -> dependency graph -> analysis
                                                        v
                                   PostgreSQL -> API -> React dashboard
```

Design decisions so far:

- **PostgreSQL is the source of truth.** Redis (later) is only a queue and cache, never the permanent store.
- **Dependencies are injected.** `buildApp({ db })` in `apps/api/src/app.ts` receives its database as an argument, so tests use a fake instead of a real database.
- **`/health` returns 503 when the database is down**, so load balancers and orchestrators stop routing traffic instead of seeing a healthy-looking response.
- **The analysis engine will stay independent of GitHub.** GitHub is an adapter, so the same engine can later serve GitLab or local repositories.
- **AI is optional.** Core analysis will be deterministic and must not require an LLM.

## Roadmap

1. GitHub App auth and webhook ingestion (signature verification, idempotency, transactional outbox).
2. TypeScript/JavaScript parsing and dependency graph.
3. PR impact analysis with evidence for every finding.
4. Dashboard for PRs, graphs and history.
5. Reliability, security hardening, self-hosting docs.

## License

Apache License 2.0. See [LICENSE](LICENSE).
