import type { ChangeImpactReport, DependencyEdge, Finding } from "@devlens/domain";
import type { LlmProvider } from "../src/types.js";

const edge = (from: string, to: string | null, line = 1): DependencyEdge => ({
  from, to, specifier: to ?? "name", kind: "import", line, confidence: to ? "confirmed" : "unknown",
});

const finding = (changed: string, path: string[], edges: DependencyEdge[]): Finding => ({
  id: `${changed}->${path.at(-1)}`,
  category: "change-impact",
  confidence: "confirmed",
  summary: "",
  changedFile: changed,
  affectedFile: path.at(-1)!,
  impact: path.length === 2 ? "direct" : "transitive",
  path,
  evidence: edges.map((e) => ({ revision: "abc", filePath: e.from, line: e.line, method: "test", edge: e })),
});

/** Mirrors the fixture repo: date.ts changed. */
export function sampleReport(): ChangeImpactReport {
  const e1 = edge("src/lib/index.ts", "src/lib/date.ts");
  const e2 = edge("src/pages/About.tsx", "src/lib/date.ts");
  const e3 = edge("tests/date.test.ts", "src/lib/date.ts");
  const e4 = edge("src/components/Header.tsx", "src/lib/index.ts");
  return {
    fromRevision: "a".repeat(40),
    toRevision: "b".repeat(40),
    changedFiles: ["src/lib/date.ts"],
    findings: [
      finding("src/lib/date.ts", ["src/lib/date.ts", "src/lib/index.ts"], [e1]),
      finding("src/lib/date.ts", ["src/lib/date.ts", "src/pages/About.tsx"], [e2]),
      finding("src/lib/date.ts", ["src/lib/date.ts", "tests/date.test.ts"], [e3]),
      finding("src/lib/date.ts", ["src/lib/date.ts", "src/lib/index.ts", "src/components/Header.tsx"], [e1, e4]),
    ],
    unresolvedEdges: [{ ...edge("src/dynamic.ts", null, 2), kind: "dynamic-import" }],
    skippedFiles: [],
  };
}

/** A model that replies with the given answers in order, recording every request. */
export function fakeProvider(...answers: (string | Error)[]): LlmProvider & { calls: { system: string; prompt: string }[] } {
  const calls: { system: string; prompt: string }[] = [];
  let i = 0;
  return {
    name: "fake",
    calls,
    async generate(req) {
      calls.push({ system: req.system, prompt: req.prompt });
      const a = answers[Math.min(i++, answers.length - 1)]!;
      if (a instanceof Error) throw a;
      return a;
    },
  };
}

export const answer = (summary: string, checklist: { item: string; files: string[] }[] = []) =>
  JSON.stringify({ summary, checklist });
