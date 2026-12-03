import type { ChangeImpactReport } from "@devlens/domain";
import type { ChecklistItem } from "./types.js";

/** Every path a model is allowed to mention: only files that appear in the report. */
export function knownPaths(report: ChangeImpactReport): Set<string> {
  const known = new Set<string>(report.changedFiles);
  for (const f of report.findings) {
    known.add(f.changedFile);
    known.add(f.affectedFile);
    f.path.forEach((p) => known.add(p));
  }
  for (const e of report.unresolvedEdges) known.add(e.from);
  return known;
}

const PATH_LIKE = /(?:[\w@.-]+\/)*[\w@.-]+\.(?:[cm]?[jt]sx?|json)\b/g;
// "Node.js", "Next.js" etc. are product names, not files.
const PRODUCT_NAMES = /^(?:node|react|vue|next|nuxt|express|d3|three|chart|nest|deno|bun)\.js$/i;

/** File-looking tokens in free text that are not in the report (full path or unique basename). */
export function findUngroundedPaths(text: string, known: ReadonlySet<string>): string[] {
  const basenames = new Set([...known].map((p) => p.split("/").pop()!));
  const bad = new Set<string>();
  for (const token of text.match(PATH_LIKE) ?? []) {
    if (PRODUCT_NAMES.test(token)) continue;
    if (known.has(token) || (basenames.has(token.split("/").pop()!) && !token.includes("/"))) continue;
    bad.add(token);
  }
  return [...bad];
}

/** Resolves a model-supplied path to a known one: exact match, or a basename that is unambiguous. */
function resolvePath(path: string, known: ReadonlySet<string>): string | null {
  if (known.has(path)) return path;
  const matches = [...known].filter((k) => k.split("/").pop() === path);
  return matches.length === 1 ? matches[0]! : null;
}

/**
 * A grounded answer can still be useless ("Static dependency analysis results").
 * Returns what is wrong with a summary, or null if it is acceptable.
 */
export function summaryProblem(summary: string, report: ChangeImpactReport): string | null {
  if (summary.length < 40) return "it is too short to be useful";
  if (/<[^>\n]+>|\b(?:N|X)\b/.test(summary)) return "it contains an unfilled placeholder instead of real values";
  const named = report.changedFiles.some((f) => summary.includes(f) || summary.includes(f.split("/").pop()!));
  if (!named) return "it does not name the changed file(s)";
  return null;
}

/** Counts of distinct affected files, shared by the facts shown to the model and the check on its answer. */
export function impactCounts(report: ChangeImpactReport) {
  const affected = new Set(report.findings.map((f) => f.affectedFile)).size;
  const direct = new Set(report.findings.filter((f) => f.impact === "direct").map((f) => f.affectedFile)).size;
  return { changed: report.changedFiles.length, affected, direct, transitive: affected - direct };
}

/** A summary that states a file count must state a true one. */
export function countProblem(summary: string, report: ChangeImpactReport): string | null {
  const c = impactCounts(report);
  const allowed = new Set([c.changed, c.affected, c.direct, c.transitive, report.findings.length]);
  for (const m of summary.matchAll(/\b(\d+)\s+(?:other\s+|more\s+|additional\s+)?(?:affected\s+|dependent\s+|changed\s+)?files?\b/gi)) {
    const n = Number(m[1]);
    if (!allowed.has(n)) {
      return `it says ${n} file(s), but the facts show ${c.changed} changed and ${c.affected} possibly affected (${c.direct} directly, ${c.transitive} indirectly)`;
    }
  }
  return null;
}

export type ParsedAnswer =
  | { ok: true; summary: string; checklist: unknown[] }
  | { ok: false; error: string };

/** Parses the model's JSON answer; tolerates code fences and surrounding prose. */
export function parseModelAnswer(raw: string): ParsedAnswer {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return { ok: false, error: "no JSON object found" };
  let value: unknown;
  try {
    value = JSON.parse(text.slice(start, end + 1));
  } catch {
    return { ok: false, error: "invalid JSON" };
  }
  if (typeof value !== "object" || value === null) return { ok: false, error: "not an object" };
  const { summary, checklist } = value as Record<string, unknown>;
  if (typeof summary !== "string" || summary.trim() === "") return { ok: false, error: "missing summary string" };
  if (!Array.isArray(checklist)) return { ok: false, error: "missing checklist array" };
  return { ok: true, summary: summary.trim(), checklist };
}

/** Keeps only checklist items that are well-formed and refer to real files. Records what it drops. */
export function sanitizeChecklist(
  raw: unknown[],
  known: ReadonlySet<string>,
  notes: string[],
  max = 8,
): ChecklistItem[] {
  const out: ChecklistItem[] = [];
  for (const entry of raw) {
    if (out.length >= max) break;
    if (typeof entry !== "object" || entry === null) continue;
    const { item, files } = entry as Record<string, unknown>;
    if (typeof item !== "string" || item.trim() === "") continue;

    const bad = findUngroundedPaths(item, known);
    if (bad.length > 0) {
      notes.push(`Dropped checklist item mentioning unknown file(s): ${bad.join(", ")}`);
      continue;
    }
    const resolved: string[] = [];
    for (const f of Array.isArray(files) ? files : []) {
      if (typeof f !== "string") continue;
      const r = resolvePath(f, known);
      if (r) resolved.push(r);
      else notes.push(`Removed unknown file from checklist: ${f}`);
    }
    out.push({ item: item.trim(), files: [...new Set(resolved)] });
  }
  return out;
}
