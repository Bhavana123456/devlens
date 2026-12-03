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
  domain/     Core types: Finding, DependencyEdge, Confidence
tests/fixtures/sample-repo/   Known-answer repo for impact analysis tests
docs/decisions/               Architecture decision records
docker-compose.yml   Local PostgreSQL
```

## Architecture

DevLens is **local-first and provider-independent**: the analysis core works on a local Git repository with no hosted account, no database and no LLM. GitHub, GitLab, the CLI, the API and MCP are entry points that call the core. See [ADR 0001](docs/decisions/0001-local-first-evidence-based-core.md).

Planned core flow (all of this is milestone 1; entry points come later):

```text
local-git  ->  analyzer (parse imports)  ->  dependency graph  ->  impact traversal  ->  findings + evidence
                                                                                          |
                                                                          CLI / web / API / MCP (later)
```

Design decisions so far:

- **Evidence-backed findings.** Every finding records the revision, file, line, import edge and method that produced it, with a confidence of `confirmed`, `inferred` or `unknown`. Confidence is a category, not a probability.
- **Revision-accurate.** Files are read with `git show <rev>:<path>`, not from the working tree.
- **The domain package has no dependencies.** `packages/domain` holds the shared vocabulary; everything else depends on it.
- **Dependencies are injected.** `buildApp({ db })` in `apps/api/src/app.ts` receives its database as an argument, so tests use a fake.
- **`/health` returns 503 when the database is down**, so load balancers stop routing traffic instead of seeing a healthy-looking response.
- **AI is optional.** Core analysis is deterministic and never requires an LLM.
- **Modular monolith, not microservices.** One deployable with clear boundaries; extract services only if real load justifies it.

## Roadmap

1. **Milestone 1:** changed files -> directly and transitively affected files, with evidence (file-level, TS/JS).
2. Symbol-level impact, risk classification, test discovery, CLI report.
3. Web dashboard and analysis history.
4. Provider adapters (GitHub, GitLab) and MCP server.

## License

Apache License 2.0. See [LICENSE](LICENSE).
