import type { DependencyEdge } from "@devlens/domain";
import { describe, expect, it } from "vitest";
import { traceImpact } from "../src/impact.js";

const edge = (from: string, to: string | null, line = 1): DependencyEdge => ({
  from,
  to,
  specifier: to ?? "?",
  kind: "import",
  line,
  confidence: to ? "confirmed" : "unknown",
});

describe("traceImpact", () => {
  it("finds direct and transitive dependents with shortest paths", () => {
    const edges = [edge("b", "a"), edge("c", "b"), edge("d", "c"), edge("d", "a")];
    const t = traceImpact(edges, ["a"]);
    expect(t.map((x) => [x.affectedFile, x.path])).toEqual([
      ["b", ["a", "b"]],
      ["d", ["a", "d"]], // shortest chain wins over a->b->c->d
      ["c", ["a", "b", "c"]],
    ]);
  });

  it("terminates on circular imports and never reports the changed file itself", () => {
    const t = traceImpact([edge("a", "b"), edge("b", "a")], ["a"]);
    expect(t.map((x) => x.affectedFile)).toEqual(["b"]);
  });

  it("ignores unresolved edges", () => {
    expect(traceImpact([edge("x", null)], ["a"])).toEqual([]);
  });

  it("handles several changed files and unknown files", () => {
    const t = traceImpact([edge("b", "a"), edge("c", "z")], ["a", "z", "ghost"]);
    expect(t.map((x) => `${x.changedFile}:${x.affectedFile}`)).toEqual(["a:b", "z:c"]);
  });

  it("carries the edges as evidence, in order", () => {
    const [first] = traceImpact([edge("b", "a", 7), edge("c", "b", 3)], ["a"]);
    expect(first?.edges.map((e) => [e.from, e.line])).toEqual([["b", 7]]);
    const second = traceImpact([edge("b", "a", 7), edge("c", "b", 3)], ["a"])[1];
    expect(second?.edges.map((e) => [e.from, e.to, e.line])).toEqual([["b", "a", 7], ["c", "b", 3]]);
  });
});
