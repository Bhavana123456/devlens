import type { ChangeImpactReport } from "@devlens/domain";
import { deterministicExplanation } from "./deterministic.js";
import { findUngroundedPaths, knownPaths, countProblem, parseModelAnswer, sanitizeChecklist, summaryProblem } from "./ground.js";
import { SYSTEM_PROMPT, buildPrompt } from "./prompt.js";
import type { ImpactExplanation, LlmProvider } from "./types.js";

/**
 * Explains an impact report in plain English.
 *
 * The analyzer decides WHAT is affected; the model only words it. The model's answer
 * is accepted only if it parses and mentions no file outside the report. Otherwise it
 * gets one correction attempt, then we fall back to the deterministic explanation.
 * With no provider (or a provider that errors) the result is still complete.
 */
export async function explainImpact(
  report: ChangeImpactReport,
  options: { provider?: LlmProvider; maxAttempts?: number } = {},
): Promise<ImpactExplanation> {
  const { provider, maxAttempts = 2 } = options;
  const notes: string[] = [];
  if (!provider) return deterministicExplanation(report);
  if (report.findings.length === 0) return deterministicExplanation(report); // nothing to explain

  const known = knownPaths(report);
  let feedback: string | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let raw: string;
    try {
      raw = await provider.generate({ system: SYSTEM_PROMPT, prompt: buildPrompt(report, feedback), json: true });
    } catch (err) {
      notes.push(`Model unavailable: ${err instanceof Error ? err.message : String(err)}`);
      break; // retrying a down model only wastes time
    }

    const parsed = parseModelAnswer(raw);
    if (!parsed.ok) {
      notes.push(`Attempt ${attempt}: unusable answer (${parsed.error}).`);
      feedback = `Your previous answer was unusable (${parsed.error}). Reply with only the JSON object.`;
      continue;
    }
    const bad = findUngroundedPaths(parsed.summary, known);
    if (bad.length > 0) {
      notes.push(`Attempt ${attempt}: summary mentioned files not in the report: ${bad.join(", ")}.`);
      feedback = `Your previous summary mentioned files that are not in the facts (${bad.join(", ")}). Mention only listed files.`;
      continue;
    }

    const weak = summaryProblem(parsed.summary, report) ?? countProblem(parsed.summary, report);
    if (weak) {
      notes.push(`Attempt ${attempt}: summary rejected because ${weak}.`);
      feedback = `Your previous summary was rejected because ${weak}. Name the changed file(s) and use the exact totals from the facts.`;
      continue;
    }

    const base = deterministicExplanation(report);
    const checklist = sanitizeChecklist(parsed.checklist, known, notes);
    return {
      ...base,
      source: "ai",
      model: provider.name,
      summary: parsed.summary,
      checklist: checklist.length > 0 ? checklist : base.checklist,
      notes,
    };
  }

  notes.push("Used the deterministic explanation instead.");
  return deterministicExplanation(report, notes);
}
