# 0002: Local LLM (Ollama via LangChain) with grounding checks

Status: accepted (2026-12-03)

## Context
DevLens should use AI, but its value is findings that are explainable and evidence-backed. A model that invents dependencies would destroy that. Source code must also stay on the user's machine by default.

## Decision
- The model runs locally through **Ollama**, called with **LangChain's `ChatOllama`**. Default model: `llama3.2`. No paid or hosted provider is required.
- `LlmProvider` is a one-method interface, so other providers can be added later without touching the analyzer.
- The model **explains** a `ChangeImpactReport`; it never decides what is affected. Its prompt contains paths, relationships and confidence labels only, never source code.
- Its answer is validated: well-formed JSON, no files outside the report, names a changed file, true file counts, no placeholders. One correction attempt, then a deterministic fallback.
- Suggested tests and caveats are always deterministic.
- A non-local Ollama host is refused unless `allowRemote: true`.
- **Langfuse tracing is deferred.** Self-hosting needs Postgres, ClickHouse, Redis and object storage; the cloud version would send prompts off-machine. Revisit when there is something to evaluate.

## Consequences
- A small local model (3B) writes plain explanations; the checks matter more than its prose. Live testing showed it copying prompt placeholders and misreporting counts, which is why those checks exist.
- Larger models can be selected with `--model`.
- Wrong-but-grounded statements are still possible (e.g. vague checklist items); the review caveats and evidence remain the source of truth.
