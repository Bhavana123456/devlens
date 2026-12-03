import { describe, expect, it } from "vitest";
import { extractImports } from "../src/extract.js";

const kinds = (src: string, path = "a.ts") => extractImports(path, src).map((r) => [r.kind, r.specifier, r.literal, r.line]);

describe("extractImports", () => {
  it("finds static imports, side-effect imports and type imports", () => {
    expect(
      kinds(`import a from "./a";\nimport { b } from './b';\nimport "./side";\nimport type { T } from "./t";`),
    ).toEqual([
      ["import", "./a", true, 1],
      ["import", "./b", true, 2],
      ["import", "./side", true, 3],
      ["import", "./t", true, 4],
    ]);
  });

  it("finds re-exports but not plain exports", () => {
    expect(kinds(`export { x } from "./x";\nexport * from "./y";\nexport const z = 1;`)).toEqual([
      ["export-from", "./x", true, 1],
      ["export-from", "./y", true, 2],
    ]);
  });

  it("finds require and import() with literal arguments", () => {
    expect(kinds(`const a = require("./a");\nconst b = await import("./b");`, "a.js")).toEqual([
      ["require", "./a", true, 1],
      ["dynamic-import", "./b", true, 2],
    ]);
  });

  it("marks non-literal import()/require() as not literal", () => {
    expect(kinds("import(name); require(`./${x}`);", "a.js")).toEqual([
      ["dynamic-import", "name", false, 1],
      ["require", "`./${x}`", false, 1],
    ]);
  });

  it("finds import-equals and import types", () => {
    expect(kinds(`import fs = require("./fs");\nlet x: import("./types").T;`)).toEqual([
      ["require", "./fs", true, 1],
      ["import", "./types", true, 2],
    ]);
  });

  it("parses JSX in .tsx and .jsx files", () => {
    expect(kinds(`import { A } from "./A";\nexport const x = <A />;`, "x.tsx")).toEqual([["import", "./A", true, 1]]);
    expect(kinds(`import { A } from "./A";\nexport const x = <A />;`, "x.jsx")).toEqual([["import", "./A", true, 1]]);
  });

  it("ignores import-looking text in strings and comments", () => {
    expect(kinds(`// import x from "./no"\nconst s = 'import y from "./nope"';`)).toEqual([]);
  });

  it("survives malformed source and still returns recognisable imports", () => {
    const found = kinds(`import { a } from "./ok";\nfunction (( {{{ broken`);
    expect(found).toEqual([["import", "./ok", true, 1]]);
    expect(() => extractImports("x.ts", "\u0000\u0001 ))) import")).not.toThrow();
  });
});
