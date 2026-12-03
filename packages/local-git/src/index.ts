import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Runs `git -C <repoPath> <args...>` and returns stdout.
 * DONE FOR YOU. Note what makes it safe:
 *  - execFile + an args array: no shell, so `;` and `$()` mean nothing
 *  - a timeout, so a stuck git cannot hang us forever
 *  - an explicit maxBuffer, because big repos have long file lists
 * It rejects if git exits non-zero (bad path, not a repo, unknown revision...).
 */
async function runGit(repoPath: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", repoPath, ...args], {
    timeout: 10_000,
    maxBuffer: 64 * 1024 * 1024,
    encoding: "utf8",
  });
  return stdout;
}

/**
 * Turns anything the caller gave us ("HEAD~1", "main", a SHA) into a full commit SHA,
 * or rejects. Once we have a SHA, nothing the user typed reaches later git commands.
 *
 * - `--verify` makes git print exactly one object name, or fail.
 * - `--end-of-options` means everything after it is data, never a flag, so a
 *   rev like "--output=/tmp/x" is looked up as a revision name (and fails).
 * - `^{commit}` insists the rev points at a commit (not a tree, blob or tag object).
 */
export async function resolveCommit(repoPath: string, rev: string): Promise<string> {
  const out = await runGit(repoPath, ["rev-parse", "--verify", "--end-of-options", `${rev}^{commit}`]);
  return out.trim();
}

/** Parses git's NUL-separated (-z) path output into a sorted list. */
function parseNulSeparated(output: string): string[] {
  return output.split("\0").filter((name) => name !== "").sort();
}

/**
 * All files in the repository at a revision: repo-relative paths, sorted.
 * Reads the commit itself, NOT the working tree.
 */
export async function listFilesAtRevision(repoPath: string, rev: string): Promise<string[]> {
  const sha = await resolveCommit(repoPath, rev);
  const output = await runGit(repoPath, ["ls-tree", "-r", "-z", "--name-only", sha]);
  return parseNulSeparated(output);
}

/**
 * Files that differ between two revisions: repo-relative paths, sorted.
 * Resolves both revisions to SHAs first, so both commands see the same commits.
 * `--no-renames` reports a rename as a delete plus an add, so the old path is
 * listed too (anything that imported the old path is affected).
 */
export async function changedFiles(repoPath: string, from: string, to: string): Promise<string[]> {
  const fromSha = await resolveCommit(repoPath, from);
  const toSha = await resolveCommit(repoPath, to);
  const output = await runGit(repoPath, ["diff", "-z", "--name-only", "--no-renames", fromSha, toSha]);
  return parseNulSeparated(output);
}

/** Rejects paths that could escape the repository or break the `<sha>:<path>` form. */
function assertSafeRepoPath(filePath: string): void {
  if (filePath === "" || filePath.includes("\0") || filePath.startsWith("/") || filePath.split("/").includes("..")) {
    throw new Error(`Unsafe repository path: ${JSON.stringify(filePath)}`);
  }
}

/**
 * Contents of one file as committed at a revision (not the working tree).
 * `git cat-file blob` prints the raw blob: no filters, no textconv, no hooks.
 */
export async function readFileAtRevision(repoPath: string, rev: string, filePath: string): Promise<string> {
  assertSafeRepoPath(filePath);
  const sha = await resolveCommit(repoPath, rev);
  return runGit(repoPath, ["cat-file", "blob", `${sha}:${filePath}`]);
}

/**
 * Reads many files at one revision with bounded concurrency. A file that cannot
 * be read (e.g. a submodule entry) is reported in `failed` instead of aborting
 * the whole batch: partial results beat no results. Unsafe paths still throw.
 */
export async function readFilesAtRevision(
  repoPath: string,
  rev: string,
  paths: string[],
  concurrency = 16,
): Promise<{ files: Map<string, string>; failed: string[] }> {
  paths.forEach(assertSafeRepoPath);
  const sha = await resolveCommit(repoPath, rev);
  const files = new Map<string, string>();
  const failed: string[] = [];
  let next = 0;
  async function worker(): Promise<void> {
    while (next < paths.length) {
      const path = paths[next++]!;
      try {
        files.set(path, await runGit(repoPath, ["cat-file", "blob", `${sha}:${path}`]));
      } catch {
        failed.push(path);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, paths.length) }, worker));
  return { files, failed: failed.sort() };
}
