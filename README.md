# DevLens

Repository-aware pull request intelligence for GitHub. DevLens aims to answer "what else might break if this change merges?" by analysing dependency relationships, not just the diff.

> **Status: early foundation.** Only the project skeleton exists today. Everything under [Roadmap](#roadmap) is planned, not built.

## What works today

- A TypeScript monorepo (pnpm workspaces).
- A Fastify API with a `GET /health` endpoint that reports database connectivity.
- A React + Vite frontend that calls the API and shows its status.
- **Change-impact analysis** for TypeScript/JavaScript repos: given two revisions of a local Git repo, which files may be affected, with file/line evidence.
- **Optional local AI explanations** (Ollama + LangChain) that are checked against the analysis before being shown.
- A CLI to run all of the above.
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

## Try it on a local repo

```bash
pnpm devlens analyze <repo-path> <from-rev> <to-rev>           # deterministic, no AI
pnpm devlens analyze . HEAD~3 HEAD --ai                        # + plain-English explanation from a local model
```

![DevLens analysing a change, explained by a local model](docs/screenshot.png)

Add `--json` for machine-readable output. The AI option needs [Ollama](https://ollama.com) running locally with a model pulled (`ollama pull llama3.2`); nothing leaves your machine, and DevLens refuses a non-local Ollama host unless you opt in in code.

## How the AI is used (and kept honest)

The analyzer decides *what* is affected. The model only explains it, and never sees source code, just file paths, import relationships and confidence labels. Its answer is accepted only if it:

1. is valid JSON of the expected shape,
2. mentions no file that is not in the report,
3. names the changed file(s) and states true file counts, and
4. contains no unfilled placeholders.

Otherwise it gets one correction attempt, then DevLens falls back to a deterministic summary. Test suggestions and caveats (such as unresolvable `import(variable)` calls) are always computed deterministically. With no model, or Ollama down, everything still works. See [ADR 0002](docs/decisions/0002-local-llm-with-grounding-checks.md).

## Repository layout

```text
apps/
  api/        Fastify HTTP API
  web/        React dashboard
  cli/        `pnpm devlens ...` command line
packages/
  shared/     Types shared between api and web
  domain/     Core types: Finding, DependencyEdge, Confidence
  local-git/  Safe git access: list files, diff and read files at a revision
  analyzer/   Import extraction, dependency graph, change-impact analysis
  ai/         Optional local-LLM explanations with grounding checks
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
