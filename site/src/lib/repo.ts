/**
 * Build-time access to the repository: tracked files and git history.
 * Everything here runs in Node during `astro build` and never ships to
 * the browser.
 */
import { execFileSync } from "node:child_process"
import { realpathSync } from "node:fs"
import path from "node:path"

import { parseBatch, parseBatchCheck, parseLsFilesStage, type IndexEntry } from "@/lib/git-parse"
import { FIELD, RECORD, followRenames, parseLog } from "@/lib/history"
import { encodePath } from "@/lib/names"

export const REPO = {
  owner: "diwas7777",
  name: "CodesHub",
  branch: "main",
  url: "https://github.com/diwas7777/CodesHub",
} as const

/** `site/..`, overridable with `CODESHUB_REPO_ROOT`. */
export const REPO_ROOT = resolveRepoRoot()

function resolveRepoRoot(): string {
  const candidate = path.resolve(process.env.CODESHUB_REPO_ROOT ?? path.join(process.cwd(), ".."))
  let topLevel: string
  try {
    topLevel = git(["rev-parse", "--show-toplevel"], candidate).trim()
  } catch (error) {
    throw new Error(
      `[codeshub] ${candidate} is not inside a git repository. Run the site from site/ ` +
        `or set CODESHUB_REPO_ROOT.`,
      { cause: error }
    )
  }
  if (realpathSync(topLevel) !== realpathSync(candidate)) {
    throw new Error(
      `[codeshub] Expected ${candidate} to be the repository root, but git reports ${topLevel}. ` +
        `Run astro from the site/ folder or set CODESHUB_REPO_ROOT.`
    )
  }
  return candidate
}

function git(args: string[], cwd: string = REPO_ROOT): string {
  return execFileSync("git", ["-c", "core.quotePath=false", ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  })
}

function gitBuffer(args: string[], input: string): Buffer {
  return execFileSync("git", args, { cwd: REPO_ROOT, input, maxBuffer: 256 * 1024 * 1024 })
}

/**
 * Tracked regular files, sorted by path. Symlinks and submodules are
 * excluded (see `parseLsFilesStage`), and contents are later read from
 * git objects rather than the working tree, so the build only ever
 * publishes committed file contents.
 */
export function listTrackedFiles(): IndexEntry[] {
  return parseLsFilesStage(git(["ls-files", "-s", "-z"])).sort((a, b) => a.path.localeCompare(b.path, "en"))
}

/**
 * Contents of one tracked file as staged in the git index, the same
 * version `listTrackedFiles` lists. Undefined when git doesn't track it
 * as a regular file.
 */
export function readTrackedFile(filePath: string): string | undefined {
  const [entry] = parseLsFilesStage(git(["ls-files", "-s", "-z", "--", filePath]))
  if (!entry || entry.path !== filePath) return undefined
  return readBlobs([entry.blob]).get(entry.blob)?.toString("utf8")
}

/** Sizes in bytes of the given blobs, from one `git cat-file --batch-check`. */
export function readBlobSizes(blobs: string[]): Map<string, number> {
  if (blobs.length === 0) return new Map()
  return parseBatchCheck(gitBuffer(["cat-file", "--batch-check"], `${blobs.join("\n")}\n`).toString("utf8"))
}

/** Contents of the given blobs, from one `git cat-file --batch`. */
export function readBlobs(blobs: string[]): Map<string, Buffer> {
  if (blobs.length === 0) return new Map()
  return parseBatch(gitBuffer(["cat-file", "--batch"], `${blobs.join("\n")}\n`))
}

export interface Commit {
  sha: string
  author: string
  email: string
  /** Committer date, ISO 8601. */
  date: string
  subject: string
  /**
   * Paths at HEAD of the files whose contents this commit changed. Renames
   * are followed (see `followRenames`), and pure renames are left out.
   */
  files: string[]
}

/**
 * Every non-merge commit reachable from HEAD, newest first, with the
 * files it changed. One `git log` call for the whole build.
 */
export function readHistory(): Commit[] {
  const output = git([
    "log",
    "--no-merges",
    "--name-status",
    "-M",
    `--format=${RECORD}%H${FIELD}%aN${FIELD}%aE${FIELD}%cI${FIELD}%s`,
  ])
  const commits = parseLog(output)
  const files = followRenames(commits)
  return commits.map(({ changes: _changes, ...commit }, index) => ({ ...commit, files: files[index] }))
}

/** True when the repository has no history (e.g. a shallow CI clone was used by mistake). */
export function isShallowClone(): boolean {
  return git(["rev-parse", "--is-shallow-repository"]).trim() === "true"
}

export const github = {
  blob: (filePath: string) => `${REPO.url}/blob/${REPO.branch}/${encodePath(filePath)}`,
  tree: (folderPath: string) => `${REPO.url}/tree/${REPO.branch}/${encodePath(folderPath)}`,
  edit: (filePath: string) => `${REPO.url}/edit/${REPO.branch}/${encodePath(filePath)}`,
  raw: (filePath: string) =>
    `https://raw.githubusercontent.com/${REPO.owner}/${REPO.name}/${REPO.branch}/${encodePath(filePath)}`,
  commit: (sha: string) => `${REPO.url}/commit/${sha}`,
  history: (filePath: string) => `${REPO.url}/commits/${REPO.branch}/${encodePath(filePath)}`,
  newFile: (folderPath: string) => `${REPO.url}/new/${REPO.branch}/${encodePath(folderPath)}`,
  contributing: `${REPO.url}/blob/main/CONTRIBUTING.md`,
  /** The guide's section on topic folders and file names. */
  whereToPutFiles: `${REPO.url}/blob/main/CONTRIBUTING.md#2-where-to-put-your-file`,
  goodFirstIssues: `${REPO.url}/issues?q=${encodeURIComponent('is:issue is:open label:"good first issue"')}`,
  issues: `${REPO.url}/issues`,
  pulls: `${REPO.url}/pulls`,
  license: `${REPO.url}/blob/main/LICENSE`,
} as const
