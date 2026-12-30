/**
 * Build-time access to the repository: tracked files and git history.
 * Everything here runs in Node during `astro build` and never ships to
 * the browser.
 */
import { execFileSync } from "node:child_process"
import { realpathSync } from "node:fs"
import path from "node:path"

import { parseBatch, parseBatchCheck, parseLsFilesStage, type IndexEntry } from "@/lib/git-parse"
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
  files: string[]
}

const RECORD = "\x1e"
const FIELD = "\x1f"

/** Unquotes a path that git printed in C-style quotes (only happens for control characters). */
function unquote(line: string): string {
  if (!line.startsWith('"') || !line.endsWith('"')) return line
  const bytes: number[] = []
  const body = line.slice(1, -1)
  for (let i = 0; i < body.length; i++) {
    const char = body[i]
    if (char !== "\\") {
      bytes.push(...Buffer.from(char, "utf8"))
      continue
    }
    const next = body[++i]
    if (/[0-7]/.test(next)) {
      bytes.push(Number.parseInt(body.slice(i, i + 3), 8))
      i += 2
    } else {
      const escapes: Record<string, number> = {
        n: 10,
        t: 9,
        r: 13,
        '"': 34,
        "\\": 92,
        a: 7,
        b: 8,
        f: 12,
        v: 11,
      }
      bytes.push(escapes[next] ?? next.charCodeAt(0))
    }
  }
  return Buffer.from(bytes).toString("utf8")
}

/**
 * Every non-merge commit reachable from HEAD, newest first, with the
 * files it touched. One `git log` call for the whole build.
 */
export function readHistory(): Commit[] {
  const output = git([
    "log",
    "--no-merges",
    "--name-only",
    `--format=${RECORD}%H${FIELD}%aN${FIELD}%aE${FIELD}%cI${FIELD}%s`,
  ])
  const commits: Commit[] = []
  for (const record of output.split(RECORD)) {
    if (!record.trim()) continue
    const [header, ...rest] = record.split("\n")
    const [sha, author, email, date, subject] = header.split(FIELD)
    const files = rest
      .map((line) => line.trimEnd())
      .filter(Boolean)
      .map(unquote)
    // Normalise to UTC so dates from different time zones compare as strings.
    commits.push({ sha, author, email, date: new Date(date).toISOString(), subject, files })
  }
  return commits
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
  goodFirstIssues: `${REPO.url}/issues?q=${encodeURIComponent('is:issue is:open label:"good first issue"')}`,
  issues: `${REPO.url}/issues`,
  pulls: `${REPO.url}/pulls`,
  license: `${REPO.url}/blob/main/LICENSE`,
} as const
