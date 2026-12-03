import type { ChangeImpactReport } from "@devlens/domain";
import type { ChecklistItem, ImpactExplanation } from "./types.js";

const TEST_FILE = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$)|(?:(?:^|\/)(?:tests?|__tests__)\/)/;

const list = (items: string[], max = 5) =>
  items.length <= max ? items.join(", ") : `${items.slice(0, max).join(", ")} and ${items.length - max} more`;

export function suggestedTests(report: ChangeImpactReport): ImpactExplanation["suggestedTests"] {
  const seen = new Set<string>();
  const out: ImpactExplanation["suggestedTests"] = [];
  for (const f of report.findings) {
    if (!TEST_FILE.test(f.affectedFile) || seen.has(f.affectedFile)) continue;
    seen.add(f.affectedFile);
    out.push({
      file: f.affectedFile,
      reason: f.impact === "direct" ? `imports changed file ${f.changedFile}` : `depends on ${f.changedFile} via ${f.path.slice(1, -1).join(" -> ")}`,
    });
  }
  return out;
}

export function caveats(report: ChangeImpactReport): string[] {
  const out = [
    "File-level analysis: a listed file may import the changed file without using the part that changed.",
  ];
  if (report.unresolvedEdges.length > 0) {
    out.push(
      `${report.unresolvedEdges.length} import(s) could not be resolved statically (e.g. import(variable)), so impact may be understated: ` +
        list([...new Set(report.unresolvedEdges.map((e) => `${e.from}:${e.line}`))]),
    );
  }
  if (report.skippedFiles.length > 0) {
    out.push(`${report.skippedFiles.length} file(s) could not be read and were skipped: ${list(report.skippedFiles)}`);
  }
  return out;
}

export function deterministicChecklist(report: ChangeImpactReport): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  for (const changed of report.changedFiles) {
    const direct = report.findings.filter((f) => f.changedFile === changed && f.impact === "direct").map((f) => f.affectedFile);
    if (direct.length > 0) items.push({ item: `Check the direct importers of ${changed} still work with the change`, files: direct });
  }
  const tests = suggestedTests(report).map((t) => t.file);
  if (tests.length > 0) items.push({ item: "Run the affected tests", files: tests });
  return items.slice(0, 8);
}

/** A complete explanation with no model involved: the baseline every AI answer is checked against. */
export function deterministicExplanation(report: ChangeImpactReport, notes: string[] = []): ImpactExplanation {
  const direct = new Set(report.findings.filter((f) => f.impact === "direct").map((f) => f.affectedFile));
  const all = new Set(report.findings.map((f) => f.affectedFile));
  const summary =
    report.changedFiles.length === 0
      ? "No files changed between these revisions."
      : all.size === 0
        ? `${report.changedFiles.length} file(s) changed (${list(report.changedFiles)}). No other analysed file imports them.`
        : `${report.changedFiles.length} file(s) changed (${list(report.changedFiles)}). ` +
          `${all.size} other file(s) may be affected: ${direct.size} directly and ${all.size - direct.size} transitively.`;
  return {
    source: "deterministic",
    summary,
    checklist: deterministicChecklist(report),
    suggestedTests: suggestedTests(report),
    caveats: caveats(report),
    notes,
  };
}
