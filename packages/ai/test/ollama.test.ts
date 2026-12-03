import { describe, expect, it } from "vitest";
import { explainImpact, OllamaProvider } from "../src/index.js";
import { sampleReport } from "./helpers.js";

describe("OllamaProvider construction", () => {
  it("defaults to local llama3.2", () => {
    expect(new OllamaProvider().name).toBe("ollama:llama3.2");
  });

  it("accepts localhost variants", () => {
    expect(() => new OllamaProvider({ baseUrl: "http://127.0.0.1:11434" })).not.toThrow();
    expect(() => new OllamaProvider({ baseUrl: "http://localhost:9999" })).not.toThrow();
  });

  it("refuses a remote host unless explicitly allowed (source must not leave the machine by default)", () => {
    expect(() => new OllamaProvider({ baseUrl: "http://gpu-box.example.com:11434" })).toThrow(/non-local/);
    expect(() => new OllamaProvider({ baseUrl: "http://gpu-box.example.com:11434", allowRemote: true })).not.toThrow();
  });
});

// Real model, real Ollama. Skipped automatically when Ollama or the model is not available:
//   ollama pull llama3.2 && pnpm --filter @devlens/ai test
async function ollamaHasModel(): Promise<boolean> {
  try {
    const res = await fetch("http://localhost:11434/api/tags", { signal: AbortSignal.timeout(1500) });
    const body = (await res.json()) as { models?: { name: string }[] };
    return (body.models ?? []).some((m) => m.name.startsWith("llama3.2"));
  } catch {
    return false;
  }
}
const live = await ollamaHasModel();

describe.skipIf(!live)("live Ollama (llama3.2)", () => {
  it("produces an explanation that passes grounding, or falls back safely", async () => {
    const r = await explainImpact(sampleReport(), { provider: new OllamaProvider({ timeoutMs: 180_000 }) });
    // A small model may need the fallback; what must never happen is an ungrounded answer being accepted.
    expect(["ai", "deterministic"]).toContain(r.source);
    expect(r.summary.length).toBeGreaterThan(10);
    expect(r.suggestedTests.map((t) => t.file)).toEqual(["tests/date.test.ts"]);
    console.log(JSON.stringify(r, null, 2));
  }, 200_000);
});
