// Core vocabulary of DevLens. No dependencies: everything else depends on this.

/**
 * How sure we are about a relationship.
 * - confirmed: directly established by a supported static relationship
 * - inferred:  plausible from available signals, not proven
 * - unknown:   not enough information (e.g. import(variable))
 * This is a category, NOT a probability.
 */
export type Confidence = "confirmed" | "inferred" | "unknown";

/** A file at a specific revision. Paths are repo-relative, forward slashes. */
export interface RepositoryFile {
  path: string;
  language: "typescript" | "javascript" | "other";
}

export type EdgeKind = "import" | "export-from" | "dynamic-import" | "require";

/** `from` depends on `to`. `to` is null when the specifier could not be resolved. */
export interface DependencyEdge {
  from: string;
  to: string | null;
  specifier: string;
  kind: EdgeKind;
  line: number;
  confidence: Confidence;
}

/** Everything needed to trace a finding back to the repository. */
export interface EvidenceReference {
  /** Commit SHA the evidence was read from. */
  revision: string;
  filePath: string;
  line?: number;
  /** What produced this, e.g. "ts-compiler-api@5.9". */
  method: string;
  edge?: DependencyEdge;
}

export type ImpactKind = "direct" | "transitive";

export interface Finding {
  id: string;
  category: "change-impact";
  confidence: Confidence;
  summary: string;
  changedFile: string;
  affectedFile: string;
  impact: ImpactKind;
  /** Chain of files from the changed file to the affected one. */
  path: string[];
  evidence: EvidenceReference[];
}

/** Result of analysing the change between two revisions. */
export interface ChangeImpactReport {
  /** Full commit SHAs the analysis was run against. */
  fromRevision: string;
  toRevision: string;
  changedFiles: string[];
  findings: Finding[];
  /**
   * Imports that could not be resolved statically (import(variable), missing
   * files). Impact may be understated where these exist.
   */
  unresolvedEdges: DependencyEdge[];
  /** Source files that could not be read; the analysis is partial for these. */
  skippedFiles: string[];
}
