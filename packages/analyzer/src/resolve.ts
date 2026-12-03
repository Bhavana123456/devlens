import { posix } from "node:path";
import ts from "typescript";

/** tsconfig `compilerOptions.paths` / `baseUrl`, with directories relative to the repo root. */
export interface PathMappings {
  /** Repo-relative directory ("" = root). Undefined when tsconfig sets no baseUrl. */
  baseUrl?: string;
  paths: Record<string, string[]>;
}

export type Resolution =
  | { kind: "resolved"; to: string }
  /** Looks like it points into the repo, but no matching file exists. */
  | { kind: "unresolved" }
  /** A package outside the repo (react, node:fs, ...). Not part of the graph. */
  | { kind: "external" };

const SOURCE_EXTS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
// Under NodeNext, "./a.js" in a TS file means "./a.ts".
const JS_TO_TS: Record<string, string[]> = {
  ".js": [".ts", ".tsx"],
  ".jsx": [".tsx"],
  ".mjs": [".mts"],
  ".cjs": [".cts"],
};

/** Finds the file a repo-relative base path refers to, mimicking TS/Node lookup. */
export function resolveFile(base: string, files: ReadonlySet<string>): string | null {
  const candidates: string[] = [];
  const ext = posix.extname(base);
  const mapped = JS_TO_TS[ext];
  if (mapped) {
    const stem = base.slice(0, -ext.length);
    for (const e of mapped) candidates.push(stem + e);
  }
  candidates.push(base);
  for (const e of SOURCE_EXTS) candidates.push(base + e);
  for (const e of SOURCE_EXTS) candidates.push(posix.join(base, "index" + e));
  return candidates.find((c) => files.has(c)) ?? null;
}

/** Reads `paths`/`baseUrl` out of tsconfig.json text (comments allowed). `extends` is not followed. */
export function parseTsconfigPaths(text: string): PathMappings | undefined {
  const options = ts.parseConfigFileTextToJson("tsconfig.json", text).config?.compilerOptions;
  if (!options || typeof options !== "object") return undefined;

  const paths: Record<string, string[]> = {};
  if (options.paths && typeof options.paths === "object") {
    for (const [pattern, targets] of Object.entries(options.paths)) {
      if (Array.isArray(targets)) paths[pattern] = targets.filter((t): t is string => typeof t === "string");
    }
  }
  let baseUrl: string | undefined;
  if (typeof options.baseUrl === "string") {
    const n = posix.normalize(options.baseUrl);
    baseUrl = n === "." ? "" : n.replace(/\/$/, "");
  }
  if (baseUrl === undefined && Object.keys(paths).length === 0) return undefined;
  return baseUrl === undefined ? { paths } : { baseUrl, paths };
}

/** Longest-prefix wildcard (or exact) match, as TypeScript does. Returns the captured `*` text. */
function matchPattern(pattern: string, specifier: string): { score: number; capture: string } | null {
  const star = pattern.indexOf("*");
  if (star === -1) return pattern === specifier ? { score: Infinity, capture: "" } : null;
  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  if (specifier.length >= prefix.length + suffix.length && specifier.startsWith(prefix) && specifier.endsWith(suffix)) {
    return { score: prefix.length, capture: specifier.slice(prefix.length, specifier.length - suffix.length) };
  }
  return null;
}

export function resolveSpecifier(
  fromFile: string,
  specifier: string,
  files: ReadonlySet<string>,
  mappings?: PathMappings,
): Resolution {
  // Relative: ./x ../x . ..
  if (specifier === "." || specifier === ".." || specifier.startsWith("./") || specifier.startsWith("../")) {
    const base = posix.join(posix.dirname(fromFile), specifier);
    if (base === ".." || base.startsWith("../")) return { kind: "unresolved" }; // escapes the repo
    const to = resolveFile(base, files);
    return to ? { kind: "resolved", to } : { kind: "unresolved" };
  }
  if (specifier.startsWith("/")) return { kind: "unresolved" };

  if (mappings) {
    const root = mappings.baseUrl ?? "";
    let best: { score: number; capture: string; targets: string[] } | undefined;
    for (const [pattern, targets] of Object.entries(mappings.paths)) {
      const m = matchPattern(pattern, specifier);
      if (m && (!best || m.score > best.score)) best = { ...m, targets };
    }
    if (best) {
      for (const target of best.targets) {
        const to = resolveFile(posix.join(root, target.replace("*", best.capture)), files);
        if (to) return { kind: "resolved", to };
      }
      return { kind: "unresolved" };
    }
    if (mappings.baseUrl !== undefined) {
      const to = resolveFile(posix.join(mappings.baseUrl, specifier), files);
      if (to) return { kind: "resolved", to };
    }
  }
  return { kind: "external" };
}
