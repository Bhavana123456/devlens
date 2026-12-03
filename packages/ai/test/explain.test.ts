import { describe, expect, it } from "vitest";
import { explainImpact } from "../src/index.js";
import { answer, fakeProvider, sampleReport } from "./helpers.js";

const GOOD = answer("Changing date.ts may affect index.ts, About.tsx and a test. Header.tsx may be affected through index.ts.", [
  { item: "Check About.tsx still formats dates correctly", files: ["src/pages/About.tsx"] },
  { item: "Run the date test", files: ["tests/date.test.ts"] },
]);

describe("explainImpact without a model", () => {
  it("returns a complete deterministic explanation", async () => {
    const r = await explainImpact(sampleReport());
    expect(r.source).toBe("deterministic");
    expect(r.model).toBeUndefined();
    expect(r.summary).toContain("4 other file(s) may be affected: 3 directly and 1 transitively");
    expect(r.suggestedTests).toEqual([{ file: "tests/date.test.ts", reason: "imports changed file src/lib/date.ts" }]);
    expect(r.checklist[0]?.files).toEqual(["src/lib/index.ts", "src/pages/About.tsx", "tests/date.test.ts"]);
  });

  it("always reports unresolved imports as a caveat", async () => {
    const r = await explainImpact(sampleReport());
    expect(r.caveats.some((c) => c.includes("could not be resolved") && c.includes("src/dynamic.ts:2"))).toBe(true);
  });

  it("does not call the model when there is nothing to explain", async () => {
    const provider = fakeProvider(GOOD);
    const report = { ...sampleReport(), findings: [] };
    const r = await explainImpact(report, { provider });
    expect(provider.calls).toHaveLength(0);
    expect(r.source).toBe("deterministic");
  });
});

describe("explainImpact with a model", () => {
  it("accepts a grounded answer", async () => {
    const provider = fakeProvider(GOOD);
    const r = await explainImpact(sampleReport(), { provider });
    expect(r.source).toBe("ai");
    expect(r.model).toBe("fake");
    expect(r.summary).toContain("date.ts");
    expect(r.checklist).toHaveLength(2);
    expect(r.notes).toEqual([]);
  });

  it("only gives the model paths and relationships, never source code", async () => {
    const provider = fakeProvider(GOOD);
    await explainImpact(sampleReport(), { provider });
    const { prompt } = provider.calls[0]!;
    expect(prompt).toContain("src/pages/About.tsx [direct, confirmed] imports src/lib/date.ts (line 1)");
    expect(prompt).toContain("src/dynamic.ts line 2: dynamic-import(name)");
    expect(prompt).not.toContain("export function");
  });

  it("keeps test suggestions and caveats deterministic even when the model answers", async () => {
    const r = await explainImpact(sampleReport(), { provider: fakeProvider(GOOD) });
    expect(r.suggestedTests.map((t) => t.file)).toEqual(["tests/date.test.ts"]);
    expect(r.caveats.length).toBeGreaterThan(1);
  });

  it("retries once when the summary invents a file, then accepts a corrected answer", async () => {
    const provider = fakeProvider(answer("This may also break src/auth/login.ts."), GOOD);
    const r = await explainImpact(sampleReport(), { provider });
    expect(r.source).toBe("ai");
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[1]!.prompt).toContain("CORRECTION");
    expect(provider.calls[1]!.prompt).toContain("src/auth/login.ts");
    expect(r.notes[0]).toContain("src/auth/login.ts");
  });

  it("falls back to the deterministic explanation if the model keeps inventing files", async () => {
    const provider = fakeProvider(answer("Affects src/auth/login.ts."));
    const r = await explainImpact(sampleReport(), { provider });
    expect(r.source).toBe("deterministic");
    expect(r.summary).not.toContain("login.ts");
    expect(provider.calls).toHaveLength(2);
    expect(r.notes.at(-1)).toContain("deterministic");
  });

  it("recovers from invalid JSON, including code-fenced JSON", async () => {
    const r1 = await explainImpact(sampleReport(), { provider: fakeProvider("sorry, here you go: not json", GOOD) });
    expect(r1.source).toBe("ai");
    const r2 = await explainImpact(sampleReport(), { provider: fakeProvider("```json\n" + GOOD + "\n```") });
    expect(r2.source).toBe("ai");
  });

  it("rejects answers with the wrong shape", async () => {
    const r = await explainImpact(sampleReport(), { provider: fakeProvider(JSON.stringify({ summary: 5 })) });
    expect(r.source).toBe("deterministic");
  });

  it("drops checklist items and files that are not in the report", async () => {
    const provider = fakeProvider(
      answer("Changing date.ts may affect a few files.", [
        { item: "Check About.tsx", files: ["About.tsx", "src/ghost.ts"] }, // basename resolves; ghost removed
        { item: "Review src/payments/pay.ts too", files: [] }, // mentions an unknown file: dropped
        { item: "Run the date test", files: ["tests/date.test.ts"] },
      ]),
    );
    const r = await explainImpact(sampleReport(), { provider });
    expect(r.source).toBe("ai");
    expect(r.checklist).toEqual([
      { item: "Check About.tsx", files: ["src/pages/About.tsx"] },
      { item: "Run the date test", files: ["tests/date.test.ts"] },
    ]);
    expect(r.notes.join("\n")).toContain("src/ghost.ts");
    expect(r.notes.join("\n")).toContain("src/payments/pay.ts");
  });

  it("does not treat product names like Node.js as files", async () => {
    const r = await explainImpact(sampleReport(), { provider: fakeProvider(answer("date.ts is used by Node.js and React.js code.")) });
    expect(r.source).toBe("ai");
  });

  it("falls back immediately, without retrying, when the model is unavailable", async () => {
    const provider = fakeProvider(new Error("connect ECONNREFUSED 127.0.0.1:11434"));
    const r = await explainImpact(sampleReport(), { provider });
    expect(r.source).toBe("deterministic");
    expect(provider.calls).toHaveLength(1);
    expect(r.notes[0]).toContain("ECONNREFUSED");
  });
});

describe("answer quality gate", () => {
  it("rejects a grounded but useless summary, then accepts a better one", async () => {
    const provider = fakeProvider(answer("Static dependency analysis results"), GOOD);
    const r = await explainImpact(sampleReport(), { provider });
    expect(r.source).toBe("ai");
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[1]!.prompt).toContain("too short");
  });

  it("rejects a long summary that never names the changed file", async () => {
    const provider = fakeProvider(answer("Several files in the project depend on the modified code and should be reviewed carefully."));
    const r = await explainImpact(sampleReport(), { provider });
    expect(r.source).toBe("deterministic");
    expect(r.notes.join(" ")).toContain("does not name the changed file");
  });
});

describe("count check", () => {
  it("rejects a summary with a wrong file count and tells the model the right totals", async () => {
    const provider = fakeProvider(answer("src/lib/date.ts was changed. 9 other files may be affected, mainly src/lib/index.ts."), GOOD);
    const r = await explainImpact(sampleReport(), { provider });
    expect(r.source).toBe("ai");
    expect(provider.calls[1]!.prompt).toContain("says 9 file(s)");
    expect(provider.calls[1]!.prompt).toContain("4 possibly affected (3 directly, 1 indirectly)");
  });

  it("accepts a summary with the true counts", async () => {
    const ok = answer("src/lib/date.ts was changed. 4 other files may be affected, 3 of them directly.");
    const r = await explainImpact(sampleReport(), { provider: fakeProvider(ok) });
    expect(r.source).toBe("ai");
    expect(r.notes).toEqual([]);
  });

  it("puts the exact totals in the facts the model sees", async () => {
    const provider = fakeProvider(GOOD);
    await explainImpact(sampleReport(), { provider });
    expect(provider.calls[0]!.prompt).toContain("TOTALS: 1 changed file(s); 4 file(s) may be affected (3 directly, 1 indirectly).");
  });
});

describe("placeholder check", () => {
  it("rejects a summary that copied a placeholder from the prompt", async () => {
    for (const bad of ["src/lib/date.ts was changed. N other files may be affected, mainly src/lib/index.ts.", "<changed file> src/lib/date.ts changed and affects other files in this project."]) {
      const provider = fakeProvider(answer(bad), GOOD);
      const r = await explainImpact(sampleReport(), { provider });
      expect(provider.calls).toHaveLength(2);
      expect(r.source).toBe("ai");
      expect(r.notes[0]).toContain("placeholder");
    }
  });
});
