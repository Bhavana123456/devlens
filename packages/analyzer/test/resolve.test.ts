import { describe, expect, it } from "vitest";
import { parseTsconfigPaths, resolveSpecifier } from "../src/resolve.js";

const files = new Set([
  "src/a.ts",
  "src/b.tsx",
  "src/c.js",
  "src/util/index.ts",
  "src/lib/date.ts",
  "src/data.json",
  "app/x.ts",
  "index.ts",
]);
const r = (from: string, spec: string, m?: Parameters<typeof resolveSpecifier>[3]) => resolveSpecifier(from, spec, files, m);

describe("resolveSpecifier: relative", () => {
  it("resolves extensionless, .js-to-.ts, .tsx and index files", () => {
    expect(r("src/x.ts", "./a")).toEqual({ kind: "resolved", to: "src/a.ts" });
    expect(r("src/x.ts", "./a.js")).toEqual({ kind: "resolved", to: "src/a.ts" });
    expect(r("src/x.ts", "./b")).toEqual({ kind: "resolved", to: "src/b.tsx" });
    expect(r("src/x.ts", "./c.js")).toEqual({ kind: "resolved", to: "src/c.js" });
    expect(r("src/x.ts", "./util")).toEqual({ kind: "resolved", to: "src/util/index.ts" });
    expect(r("src/x.ts", "./data.json")).toEqual({ kind: "resolved", to: "src/data.json" });
    expect(r("src/pages/p.ts", "../lib/date.js")).toEqual({ kind: "resolved", to: "src/lib/date.ts" });
    expect(r("src/x.ts", "../index")).toEqual({ kind: "resolved", to: "index.ts" });
  });

  it("marks missing files and paths escaping the repo as unresolved", () => {
    expect(r("src/x.ts", "./missing")).toEqual({ kind: "unresolved" });
    expect(r("x.ts", "../outside")).toEqual({ kind: "unresolved" });
    expect(r("x.ts", "/abs/path")).toEqual({ kind: "unresolved" });
  });

  it("treats packages as external", () => {
    expect(r("src/x.ts", "react")).toEqual({ kind: "external" });
    expect(r("src/x.ts", "node:fs")).toEqual({ kind: "external" });
  });
});

describe("tsconfig paths and baseUrl", () => {
  const m = parseTsconfigPaths(`{
    // comments are allowed in tsconfig
    "compilerOptions": { "baseUrl": ".", "paths": { "@lib/*": ["src/lib/*"], "@app": ["app/x.ts"] } }
  }`);

  it("parses baseUrl and paths", () => {
    expect(m).toEqual({ baseUrl: "", paths: { "@lib/*": ["src/lib/*"], "@app": ["app/x.ts"] } });
    expect(parseTsconfigPaths(`{ "compilerOptions": { "strict": true } }`)).toBeUndefined();
    expect(parseTsconfigPaths("not json at all {")).toBeUndefined();
  });

  it("resolves wildcard and exact path aliases", () => {
    expect(r("src/x.ts", "@lib/date", m)).toEqual({ kind: "resolved", to: "src/lib/date.ts" });
    expect(r("src/x.ts", "@app", m)).toEqual({ kind: "resolved", to: "app/x.ts" });
  });

  it("marks a matched alias with no file as unresolved", () => {
    expect(r("src/x.ts", "@lib/nope", m)).toEqual({ kind: "unresolved" });
  });

  it("resolves bare specifiers through baseUrl, otherwise external", () => {
    expect(r("src/x.ts", "src/a", m)).toEqual({ kind: "resolved", to: "src/a.ts" });
    expect(r("src/x.ts", "react", m)).toEqual({ kind: "external" });
  });

  it("without mappings, aliases are external", () => {
    expect(r("src/x.ts", "@lib/date")).toEqual({ kind: "external" });
  });
});
