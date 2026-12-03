/** The only thing DevLens needs from a language model. Vendors plug in behind this. */
export interface LlmProvider {
  /** Shown in results, e.g. "ollama:llama3.2". */
  readonly name: string;
  generate(request: { system: string; prompt: string; json?: boolean }): Promise<string>;
}

export interface ChecklistItem {
  item: string;
  /** Repo-relative paths, all of which exist in the analysis report. */
  files: string[];
}

export interface ImpactExplanation {
  /** "ai" only if a model answered AND its answer passed the grounding checks. */
  source: "ai" | "deterministic";
  model?: string;
  summary: string;
  checklist: ChecklistItem[];
  /** Always deterministic: affected files that look like tests. Never invented by a model. */
  suggestedTests: { file: string; reason: string }[];
  /** Always deterministic: limits of the analysis the reader must know about. */
  caveats: string[];
  /** Why a model answer was retried, trimmed or replaced. Empty when everything went smoothly. */
  notes: string[];
}
