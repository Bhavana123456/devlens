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
async function resolveCommit(repoPath: string, rev: string): Promise<string> {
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
