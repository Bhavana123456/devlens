import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { explainImpact, OllamaProvider } from "@devlens/ai";
import { analyzeChange } from "@devlens/analyzer";

const USAGE = `Usage: pnpm devlens analyze <repo-path> <from-rev> <to-rev> [options]

Which files could be affected by the change between two revisions of a local repo?

Options:
  --ai              Explain the result with a local Ollama model (nothing leaves your machine)
  --model <name>    Ollama model (default: llama3.2)
  --json            Print the full result as JSON
  -h, --help

Example: pnpm devlens analyze . HEAD~3 HEAD --ai`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      ai: { type: "boolean", default: false },
      model: { type: "string" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, repo, from, to] = positionals;
  if (values.help || command !== "analyze" || !repo || !from || !to) {
    console.log(USAGE);
    process.exit(values.help ? 0 : 1);
  }

  // pnpm runs scripts from the package folder; INIT_CWD is where the user typed the command.
  const report = await analyzeChange({ repoPath: resolve(process.env.INIT_CWD ?? process.cwd(), repo), from, to });
  const explanation = await explainImpact(report, {
    ...(values.ai ? { provider: new OllamaProvider(values.model ? { model: values.model } : {}) } : {}),
  });

  if (values.json) {
    console.log(JSON.stringify({ report, explanation }, null, 2));
    return;
  }

  const out: string[] = [];
  out.push(`DevLens impact report  ${report.fromRevision.slice(0, 8)}..${report.toRevision.slice(0, 8)}`);
  out.push("", `Changed files (${report.changedFiles.length})`, ...report.changedFiles.map((f) => `  ${f}`));
  out.push("", `Possibly affected (${report.findings.length})`);
  for (const f of report.findings) {
    out.push(`  ${f.impact === "direct" ? "direct    " : "transitive"} ${f.affectedFile}   [${f.confidence}]`);
    out.push(`             ${f.path.join(" -> ")}`);
    for (const e of f.evidence) out.push(`             evidence: ${e.filePath}:${e.line} ${e.edge?.kind} "${e.edge?.specifier}"`);
  }
  out.push("", explanation.source === "ai" ? `Summary (AI: ${explanation.model}, checked against the report)` : "Summary (deterministic)");
  out.push(`  ${explanation.summary}`);
  if (explanation.checklist.length > 0) {
    out.push("", "Review checklist");
    for (const c of explanation.checklist) out.push(`  [ ] ${c.item}`);
  }
  if (explanation.suggestedTests.length > 0) {
    out.push("", "Suggested tests");
    for (const t of explanation.suggestedTests) out.push(`  ${t.file}  (${t.reason})`);
  }
  out.push("", "Caveats", ...explanation.caveats.map((c) => `  - ${c}`));
  if (explanation.notes.length > 0) out.push("", "AI notes", ...explanation.notes.map((n) => `  - ${n}`));
  console.log(out.join("\n"));
}

main().catch((err) => {
  console.error(`devlens: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
