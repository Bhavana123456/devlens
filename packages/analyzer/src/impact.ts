import type { DependencyEdge } from "@devlens/domain";

export interface ImpactTrace {
  changedFile: string;
  affectedFile: string;
  /** Files from the changed file outward: [changed, ..., affected]. */
  path: string[];
  /** The import edges along `path`, in the same direction (edges[0] imports changedFile). */
  edges: DependencyEdge[];
}

/**
 * Breadth-first walk over reverse dependencies: who imports the changed file,
 * who imports those, and so on. BFS gives the shortest chain to each affected
 * file, and a visited set makes circular imports terminate.
 * Only resolved (confirmed) edges are followed.
 */
export function traceImpact(edges: readonly DependencyEdge[], changedFiles: readonly string[]): ImpactTrace[] {
  const importersOf = new Map<string, DependencyEdge[]>();
  for (const e of edges) {
    if (e.to === null) continue;
    const list = importersOf.get(e.to) ?? [];
    list.push(e);
    importersOf.set(e.to, list);
  }
  for (const list of importersOf.values()) {
    list.sort((a, b) => (a.from === b.from ? a.line - b.line : a.from < b.from ? -1 : 1));
  }

  const traces: ImpactTrace[] = [];
  for (const changedFile of [...new Set(changedFiles)].sort()) {
    const visited = new Set([changedFile]);
    let frontier: ImpactTrace[] = [{ changedFile, affectedFile: changedFile, path: [changedFile], edges: [] }];
    while (frontier.length > 0) {
      const next: ImpactTrace[] = [];
      for (const current of frontier) {
        for (const edge of importersOf.get(current.affectedFile) ?? []) {
          if (visited.has(edge.from)) continue;
          visited.add(edge.from);
          const trace = {
            changedFile,
            affectedFile: edge.from,
            path: [...current.path, edge.from],
            edges: [...current.edges, edge],
          };
          traces.push(trace);
          next.push(trace);
        }
      }
      frontier = next;
    }
  }
  return traces.sort(
    (a, b) =>
      a.changedFile.localeCompare(b.changedFile) ||
      a.path.length - b.path.length ||
      a.affectedFile.localeCompare(b.affectedFile),
  );
}
