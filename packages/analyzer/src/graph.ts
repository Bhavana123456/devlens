import type { DependencyEdge } from "@devlens/domain";
import { extractImports } from "./extract.js";
import { resolveSpecifier, type PathMappings } from "./resolve.js";

/**
 * Builds dependency edges for the given sources.
 * - resolved import        -> confirmed edge to a repo file
 * - import(variable) etc.  -> unknown edge (to: null)
 * - unresolvable repo path -> unknown edge (to: null)
 * - external package       -> no edge (not part of the repo graph)
 */
export function buildEdges(
  sources: ReadonlyMap<string, string>,
  allFiles: ReadonlySet<string>,
  mappings?: PathMappings,
): DependencyEdge[] {
  const edges: DependencyEdge[] = [];
  for (const [from, source] of [...sources].sort(([a], [b]) => (a < b ? -1 : 1))) {
    for (const raw of extractImports(from, source)) {
      const base = { from, specifier: raw.specifier, kind: raw.kind, line: raw.line };
      if (!raw.literal) {
        edges.push({ ...base, to: null, confidence: "unknown" });
        continue;
      }
      const r = resolveSpecifier(from, raw.specifier, allFiles, mappings);
      if (r.kind === "resolved") edges.push({ ...base, to: r.to, confidence: "confirmed" });
      else if (r.kind === "unresolved") edges.push({ ...base, to: null, confidence: "unknown" });
    }
  }
  return edges;
}
