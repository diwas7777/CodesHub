/**
 * Parsing `git log --name-status` and following renames. Pure functions
 * with no imports, so they can be unit-tested with `node --test` (see
 * `history.test.ts`).
 */

/** Separators `readHistory` puts in the `--format` string. */
export const RECORD = "\x1e"
export const FIELD = "\x1f"

/** One line of `--name-status`. */
export interface FileChange {
  /** Git's status letter: A, M, D, T, R or C. */
  status: string
  /** Path after the change. */
  path: string
  /** Path before a rename or copy. */
  from?: string
  /** Similarity of a rename or copy, 0 to 100. */
  similarity?: number
}

export interface LogCommit {
  sha: string
  author: string
  email: string
  /** Committer date, ISO 8601 in UTC. */
  date: string
  subject: string
  changes: FileChange[]
}

/** Unquotes a path that git printed in C-style quotes (only happens for control characters). */
export function unquote(line: string): string {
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
 * Parses `git log --name-status --format=<RECORD>%H<FIELD>%aN<FIELD>%aE<FIELD>%cI<FIELD>%s`,
 * newest commit first.
 */
export function parseLog(output: string): LogCommit[] {
  const commits: LogCommit[] = []
  for (const record of output.split(RECORD)) {
    if (!record.trim()) continue
    const [header, ...rest] = record.split("\n")
    const [sha, author, email, date, subject] = header.split(FIELD)
    const changes: FileChange[] = []
    for (const line of rest) {
      if (!line.trim()) continue
      const [code, ...paths] = line.trimEnd().split("\t")
      const status = code.charAt(0)
      if ((status === "R" || status === "C") && paths.length === 2) {
        changes.push({
          status,
          from: unquote(paths[0]),
          path: unquote(paths[1]),
          similarity: Number(code.slice(1)),
        })
      } else if (paths.length === 1) {
        changes.push({ status, path: unquote(paths[0]) })
      }
    }
    // Normalise to UTC so dates from different time zones compare as strings.
    commits.push({ sha, author, email, date: new Date(date).toISOString(), subject, changes })
  }
  return commits
}

/**
 * For each commit (newest first), the paths at HEAD of the files whose
 * contents it changed. Renames are followed back through history, so a
 * file keeps its dates and authors after it moves. A pure rename (100%
 * similar) is not a content change. Deleted files are dropped, and so is
 * the history of a path before it was deleted, so a new file that reuses
 * the path starts fresh.
 */
export function followRenames(commits: readonly LogCommit[]): string[][] {
  // Path in an older commit -> path at HEAD, or null for a file that no longer exists.
  const alias = new Map<string, string | null>()
  const resolve = (filePath: string) => (alias.has(filePath) ? (alias.get(filePath) ?? null) : filePath)
  return commits.map((commit) => {
    // Resolve every path against the newer commits first, then record this commit's renames
    // and deletions for the older ones.
    const resolved = commit.changes.map((change) => ({ change, head: resolve(change.path) }))
    const files = new Set<string>()
    for (const { change, head } of resolved) {
      if (change.status === "D") alias.set(change.path, null)
      else if (change.status === "R" && change.from !== undefined) alias.set(change.from, head)
      if (head === null || change.status === "D") continue
      if (change.status === "R" && change.similarity === 100) continue
      files.add(head)
    }
    return [...files]
  })
}
