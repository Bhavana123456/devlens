import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { changedFiles, listFilesAtRevision, readFileAtRevision, readFilesAtRevision } from "../src/index.js";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/sample-repo");

// Test helper only: fixed argument arrays, no shell, no untrusted input.
function git(cwd: string, ...args: string[]) {
  execFileSync(
    "git",
    ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args],
    { cwd, stdio: "pipe" },
  );
}

let root: string; // temp dir holding everything
let repo: string; // git repo built from the fixture

const FIXTURE_FILES = [
  "expected-impact.json",
  "src/components/Header.tsx",
  "src/dynamic.ts",
  "src/lib/date.ts",
  "src/lib/index.ts",
  "src/pages/About.tsx",
  "src/pages/Home.tsx",
  "src/unrelated.ts",
  "tests/date.test.ts",
];

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "devlens-local-git-"));
  repo = join(root, "repo");
  cpSync(FIXTURE, repo, { recursive: true });
  git(repo, "init", "-q", "-b", "main");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "first");

  // Second commit: modify one file, add three (one with a space, one non-ASCII).
  writeFileSync(join(repo, "src/lib/date.ts"), "export const changed = true;\n");
  writeFileSync(join(repo, "src/new.ts"), "export const n = 1;\n");
  mkdirSync(join(repo, "src/odd"), { recursive: true });
  writeFileSync(join(repo, "src/odd/with space.ts"), "export const a = 1;\n");
  writeFileSync(join(repo, "src/odd/é.ts"), "export const b = 2;\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "second");
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("listFilesAtRevision", () => {
  it("lists repo-relative, sorted files at an earlier revision", async () => {
    expect(await listFilesAtRevision(repo, "HEAD~1")).toEqual(FIXTURE_FILES);
  });

  it("includes files added in later commits, including spaces and non-ASCII names", async () => {
    const files = await listFilesAtRevision(repo, "HEAD");
    expect(files).toEqual(
      [...FIXTURE_FILES, "src/new.ts", "src/odd/with space.ts", "src/odd/é.ts"].sort(),
    );
  });

  it("reads the revision, not the working tree", async () => {
    const victim = join(repo, "src/unrelated.ts");
    const content = "export const answer = 42;\n";
    unlinkSync(victim); // deleted on disk but still committed
    try {
      expect(await listFilesAtRevision(repo, "HEAD")).toContain("src/unrelated.ts");
    } finally {
      writeFileSync(victim, content);
    }
  });
});

describe("changedFiles", () => {
  it("returns files changed between two revisions, sorted", async () => {
    expect(await changedFiles(repo, "HEAD~1", "HEAD")).toEqual([
      "src/lib/date.ts",
      "src/new.ts",
      "src/odd/with space.ts",
      "src/odd/é.ts",
    ]);
  });

  it("returns an empty list when nothing changed", async () => {
    expect(await changedFiles(repo, "HEAD", "HEAD")).toEqual([]);
  });
});

describe("input validation and safety", () => {
  it("rejects a path that is not a git repository", async () => {
    await expect(listFilesAtRevision(root, "HEAD")).rejects.toThrow();
  });

  it("rejects a path that does not exist", async () => {
    await expect(listFilesAtRevision(join(root, "nope"), "HEAD")).rejects.toThrow();
  });

  it("rejects a revision that does not exist", async () => {
    await expect(listFilesAtRevision(repo, "no-such-branch")).rejects.toThrow();
  });

  it("does not run shell commands smuggled into a revision", async () => {
    const marker = join(root, "pwned");
    await expect(listFilesAtRevision(repo, `HEAD; touch ${marker}`)).rejects.toThrow();
    await expect(changedFiles(repo, `$(touch ${marker})`, "HEAD")).rejects.toThrow();
    expect(existsSync(marker)).toBe(false);
  });

  it("does not treat a revision that looks like an option as an option", async () => {
    const out = join(root, "option-injected");
    await expect(listFilesAtRevision(repo, `--output=${out}`)).rejects.toThrow();
    await expect(changedFiles(repo, `--output=${out}`, "HEAD")).rejects.toThrow();
    expect(existsSync(out)).toBe(false);
  });
});

describe("readFileAtRevision / readFilesAtRevision", () => {
  it("reads a file as committed at that revision", async () => {
    expect(await readFileAtRevision(repo, "HEAD", "src/lib/date.ts")).toBe("export const changed = true;\n");
    expect(await readFileAtRevision(repo, "HEAD~1", "src/lib/date.ts")).toContain("formatDate");
  });

  it("rejects missing files and unsafe paths", async () => {
    await expect(readFileAtRevision(repo, "HEAD", "src/nope.ts")).rejects.toThrow();
    await expect(readFileAtRevision(repo, "HEAD", "../outside")).rejects.toThrow(/Unsafe/);
    await expect(readFileAtRevision(repo, "HEAD", "/etc/passwd")).rejects.toThrow(/Unsafe/);
  });

  it("reads many files and reports unreadable ones instead of failing", async () => {
    const { files, failed } = await readFilesAtRevision(repo, "HEAD", ["src/new.ts", "src/odd/é.ts", "src/missing.ts"]);
    expect([...files.keys()].sort()).toEqual(["src/new.ts", "src/odd/é.ts"]);
    expect(failed).toEqual(["src/missing.ts"]);
  });
});
