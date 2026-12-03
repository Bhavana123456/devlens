import ts from "typescript";
import type { ChangeImpactReport, DependencyEdge, Finding } from "@devlens/domain";
import {
  changedFiles as gitChangedFiles,
  listFilesAtRevision,
  readFilesAtRevision,
  resolveCommit,
} from "@devlens/local-git";
import { buildEdges } from "./graph.js";
import { traceImpact, type ImpactTrace } from "./impact.js";
import { parseTsconfigPaths } from "./resolve.js";

const METHOD = `ts-compiler-api@${ts.version}`;
const ANALYZABLE = /\.(?:[cm]?[jt]s|[jt]sx)$/;

function isAnalyzable(path: string): boolean {
  return ANALYZABLE.test(path) && !/(^|\/)node_modules\//.test(path);
}

interface Graph {
  files: Set<string>;
  edges: DependencyEdge[];
  skipped: string[];
}

/** Builds the dependency graph of a repository exactly as committed at `sha`. */
async function loadGraph(repoPath: string, sha: string): Promise<Graph> {
  const all = await listFilesAtRevision(repoPath, sha);
  const files = new Set(all);
  const { files: sources, failed } = await readFilesAtRevision(repoPath, sha, all.filter(isAnalyzable));

  let mappings;
  if (files.has("tsconfig.json")) {
    const tsconfig = (await readFilesAtRevision(repoPath, sha, ["tsconfig.json"])).files.get("tsconfig.json");
    if (tsconfig) mappings = parseTsconfigPaths(tsconfig);
  }
  return { files, edges: buildEdges(sources, files, mappings), skipped: failed };
}

function toFinding(trace: ImpactTrace, revision: string): Finding {
  const direct = trace.path.length === 2;
  const confirmed = trace.edges.every((e) => e.confidence === "confirmed");
  return {
    id: `${trace.changedFile}->${trace.affectedFile}`,
    category: "change-impact",
    confidence: confirmed ? "confirmed" : "inferred",
    summary: direct
      ? `${trace.affectedFile} directly imports ${trace.changedFile}`
      : `${trace.affectedFile} depends on ${trace.changedFile} through ${trace.path.slice(1, -1).join(" -> ")}`,
    changedFile: trace.changedFile,
    affectedFile: trace.affectedFile,
    impact: direct ? "direct" : "transitive",
    path: trace.path,
    evidence: trace.edges.map((edge) => ({
      revision,
      filePath: edge.from,
      line: edge.line,
      method: METHOD,
      edge,
    })),
  };
}

/**
 * Which files could be affected by the change between two revisions of a local
 * repository? Pure static analysis of committed content: no repository code is
 * ever executed, and the working tree is never read.
 */
export async function analyzeChange(options: { repoPath: string; from: string; to: string }): Promise<ChangeImpactReport> {
  const { repoPath } = options;
  const fromSha = await resolveCommit(repoPath, options.from);
  const toSha = await resolveCommit(repoPath, options.to);
  const changed = await gitChangedFiles(repoPath, fromSha, toSha);

  const toGraph = await loadGraph(repoPath, toSha);
  const present = changed.filter((f) => toGraph.files.has(f));
  const deleted = changed.filter((f) => !toGraph.files.has(f));

  const findings = traceImpact(toGraph.edges, present).map((t) => toFinding(t, toSha));
  const skipped = new Set(toGraph.skipped);

  // A deleted file has no importers in the new revision's graph (their imports no
  // longer resolve), so ask the old revision who depended on it.
  if (deleted.length > 0) {
    const fromGraph = await loadGraph(repoPath, fromSha);
    fromGraph.skipped.forEach((f) => skipped.add(f));
    for (const trace of traceImpact(fromGraph.edges, deleted)) {
      if (toGraph.files.has(trace.affectedFile)) findings.push(toFinding(trace, fromSha));
    }
  }

  findings.sort(
    (a, b) =>
      a.changedFile.localeCompare(b.changedFile) ||
      a.path.length - b.path.length ||
      a.affectedFile.localeCompare(b.affectedFile),
  );

  return {
    fromRevision: fromSha,
    toRevision: toSha,
    changedFiles: changed,
    findings,
    unresolvedEdges: toGraph.edges.filter((e) => e.to === null),
    skippedFiles: [...skipped].sort(),
  };
}
