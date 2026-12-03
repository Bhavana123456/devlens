# Contributing to DevLens

Thanks for your interest. DevLens is early-stage, so please open an issue to discuss larger changes before writing code.

## Setup

Requirements: Node 22+ (`.nvmrc` pins 24), pnpm (`corepack enable pnpm`), Docker.

```bash
pnpm install
cp .env.example .env
pnpm db:up
pnpm typecheck && pnpm test
```

## Ground rules

- **Tests first for analysis code.** Findings must be reproducible, so add or update a fixture under `tests/fixtures/` with a known expected answer.
- **Evidence over assertion.** A finding states what it found, where, how, and with what confidence (`confirmed`, `inferred`, `unknown`). Never present an inference as a fact.
- **Never run repository code.** Source under analysis is untrusted input. Call git and other tools with `execFile` and argument arrays, never a shell string.
- **Keep the core independent.** `packages/domain` has no dependencies. Provider-specific code (GitHub, etc.) is an adapter and must not leak into the analysis core.
- **Small pull requests.** One concern per PR; CI (`typecheck`, `test`, `build`) must pass.
- **Record decisions.** Significant architecture choices get a short ADR in `docs/decisions/`.

## Licence

By contributing you agree your contribution is licensed under Apache 2.0.
