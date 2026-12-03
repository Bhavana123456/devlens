import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyzeChange } from "../src/index.js";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/sample-repo");
const expected = JSON.parse(readFileSync(join(FIXTURE, "expected-impact.json"), "utf8"));

function git(cwd: string, ...args: string[]) {
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd,
    stdio: "pipe",
  });
}

let root: string;
let repo: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "devlens-analyzer-"));
  repo = join(root, "repo");
  cpSync(FIXTURE, repo, { recursive: true });
  git(repo, "init", "-q", "-b", "main");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "base");

  // commit 2: modify date.ts
  writeFileSync(join(repo, "src/lib/date.ts"), "export function formatDate(d: Date) { return String(d); }\n");
  git(repo, "commit", "-q", "-am", "modify date.ts");

  // commit 3: delete date.ts (dependents now import a missing file)
  unlinkSync(join(repo, "src/lib/date.ts"));
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "delete date.ts");
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("analyzeChange on the fixture repo", () => {
  it("matches the known-answer impact for a modified file", async () => {
    const report = await analyzeChange({ repoPath: repo, from: "HEAD~2", to: "HEAD~1" });
    expect(report.changedFiles).toEqual(["src/lib/date.ts"]);

    const direct = report.findings.filter((f) => f.impact === "direct").map((f) => f.affectedFile);
    expect(direct).toEqual([...expected.direct].sort());

    for (const [file, path] of Object.entries(expected.transitive)) {
      const f = report.findings.find((x) => x.affectedFile === file);
      expect(f?.impact).toBe("transitive");
      expect(f?.path).toEqual(path);
    }

    const affected = report.findings.map((f) => f.affectedFile);
    for (const file of expected.notAffected) expect(affected).not.toContain(file);
    expect(affected).toHaveLength(expected.direct.length + Object.keys(expected.transitive).length);
  });

  it("attaches traceable evidence to every finding", async () => {
    const report = await analyzeChange({ repoPath: repo, from: "HEAD~2", to: "HEAD~1" });
    const home = report.findings.find((f) => f.affectedFile === "src/pages/Home.tsx")!;
    expect(home.confidence).toBe("confirmed");
    expect(home.evidence).toHaveLength(3);
    expect(home.evidence[2]).toMatchObject({
      revision: report.toRevision,
      filePath: "src/pages/Home.tsx",
      line: 1,
      edge: { specifier: "../components/Header.js", to: "src/components/Header.tsx" },
    });
    for (const f of report.findings) {
      expect(f.evidence.length).toBe(f.path.length - 1);
      expect(f.evidence.every((e) => e.method.startsWith("ts-compiler-api@"))).toBe(true);
    }
  });

  it("reports edges it cannot resolve instead of hiding them", async () => {
    const report = await analyzeChange({ repoPath: repo, from: "HEAD~2", to: "HEAD~1" });
    expect(report.unresolvedEdges).toMatchObject(expected.unknownEdges);
    expect(report.unresolvedEdges.every((e) => e.to === null && e.confidence === "unknown")).toBe(true);
  });

  it("uses the old revision to find dependents of a deleted file", async () => {
    const report = await analyzeChange({ repoPath: repo, from: "HEAD~1", to: "HEAD" });
    expect(report.changedFiles).toEqual(["src/lib/date.ts"]);
    expect(report.findings.map((f) => f.affectedFile).sort()).toEqual(
      [...expected.direct, ...Object.keys(expected.transitive)].sort(),
    );
    const direct = report.findings.find((f) => f.affectedFile === "src/pages/About.tsx")!;
    expect(direct.evidence[0]?.revision).toBe(report.fromRevision);
    // after deletion, the imports no longer resolve and are surfaced as unknown
    expect(report.unresolvedEdges.map((e) => e.from)).toContain("src/pages/About.tsx");
  });

  it("returns no findings when nothing changed", async () => {
    const report = await analyzeChange({ repoPath: repo, from: "HEAD", to: "HEAD" });
    expect(report.changedFiles).toEqual([]);
    expect(report.findings).toEqual([]);
  });

  it("rejects bad revisions and non-repos", async () => {
    await expect(analyzeChange({ repoPath: repo, from: "nope", to: "HEAD" })).rejects.toThrow();
    await expect(analyzeChange({ repoPath: root, from: "HEAD", to: "HEAD" })).rejects.toThrow();
  });
});
