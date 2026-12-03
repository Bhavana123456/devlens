# 0001: Local-first, evidence-based analysis core

Status: accepted (2026-12-03)

## Context
The first spec (v1) was a GitHub App driven by webhooks, with a queue, outbox and workers. The v2 spec makes DevLens provider-independent and local-first: the analysis engine must work on a local Git repository with no hosted account, no LLM and no database.

## Decision
- Build the analysis core first as plain TypeScript packages with no GitHub, database or queue dependencies.
- Entry points (CLI, API, GitHub adapter, MCP) come later and call the core.
- Every finding carries evidence and an explicit confidence: `confirmed`, `inferred` or `unknown`.
- Milestone 1 is file-level impact only (changed files -> directly and transitively affected files). Symbol-level analysis is milestone 2.
- Files are read at a given revision with `git show <rev>:<path>`, never from the working tree, so results are reproducible.
- Supported import resolution: relative specifiers (including `.js` pointing at `.ts` under NodeNext) and tsconfig `paths`. Anything else is recorded as an edge with confidence `unknown`.
- The existing API, web shell and Postgres setup stay as they are. They are ahead of what milestone 1 needs and are not built on yet.

## Consequences
- Webhooks, the transactional outbox and BullMQ are deferred, not dropped.
- Graph persistence is open: in memory for milestone 1, a database decision later.
- File-level analysis over-reports impact. This is accepted for now and is why confidence labels exist.
