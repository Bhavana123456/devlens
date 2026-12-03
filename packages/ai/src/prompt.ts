import type { ChangeImpactReport } from "@devlens/domain";
import { impactCounts } from "./ground.js";

export const SYSTEM_PROMPT = [
  "You explain the results of a static dependency analysis to a code reviewer.",
  "Use ONLY the facts provided. Never mention a file that is not listed in the facts.",
  "Say files 'may be affected'; never claim something is broken or will break.",
  "Do not invent reasons, behaviour or code. If you are unsure, say less.",
  'Reply with JSON only, shaped exactly like: {"summary": string, "checklist": [{"item": string, "files": [string]}]}',
  "summary: 2 to 4 sentences. It must name at least one changed file and use the exact numbers from TOTALS.",
  "checklist: 3 to 6 short review actions. Each item's files must be copied exactly from the facts.",
  "Example shape (placeholders in angle brackets; replace every one with real values from the facts):",
  '{"summary": "<changed file> was changed. <count> other files may be affected, mainly <file> and <file>.", "checklist": [{"item": "Check <file> still works with the change", "files": ["<file>"]}]}',
].join("\n");

const MAX_FINDINGS = 30;

/** The model sees paths, relationships and confidence labels only: never source code. */
export function buildFacts(report: ChangeImpactReport): string {
  const lines: string[] = [];
  const c = impactCounts(report);
  lines.push(`TOTALS: ${c.changed} changed file(s); ${c.affected} file(s) may be affected (${c.direct} directly, ${c.transitive} indirectly).`);
  lines.push(`Changed files (${c.changed}): ${report.changedFiles.slice(0, 15).join(", ") || "none"}${c.changed > 15 ? ", ..." : ""}`);
  lines.push(`Files that import them, directly or indirectly (${report.findings.length}):`);
  for (const f of report.findings.slice(0, MAX_FINDINGS)) {
    const via = f.impact === "direct" ? `imports ${f.changedFile} (line ${f.evidence[0]?.line ?? "?"})` : `path ${f.path.join(" -> ")}`;
    lines.push(`- ${f.affectedFile} [${f.impact}, ${f.confidence}] ${via}`);
  }
  if (report.findings.length > MAX_FINDINGS) lines.push(`(${report.findings.length - MAX_FINDINGS} more not shown)`);
  if (report.unresolvedEdges.length > 0) {
    lines.push(`Imports that could not be resolved (${report.unresolvedEdges.length}):`);
    for (const e of report.unresolvedEdges.slice(0, 10)) lines.push(`- ${e.from} line ${e.line}: ${e.kind}(${e.specifier})`);
  }
  return lines.join("\n");
}

export function buildPrompt(report: ChangeImpactReport, feedback?: string): string {
  const parts = ["FACTS:", buildFacts(report)];
  if (feedback) parts.push("", `CORRECTION: ${feedback}`);
  parts.push("", "Respond with the JSON object now.");
  return parts.join("\n");
}
