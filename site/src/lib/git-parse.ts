/**
 * Parsers for git plumbing output. Pure functions with no imports, so
 * they can be unit-tested with `node --test` (see `git-parse.test.ts`).
 */

/** A tracked regular file in the git index. */
export interface IndexEntry {
  path: string
  /** Blob object id. */
  blob: string
  mode: "100644" | "100755"
}

/**
 * Parses `git ls-files -s -z` and keeps only regular files (modes 100644
 * and 100755) at merge stage 0. Symlinks (120000) and submodules
 * (160000) are dropped, so the site can never publish a file a symlink
 * points to, inside or outside the repository.
 */
export function parseLsFilesStage(output: string): IndexEntry[] {
  const entries: IndexEntry[] = []
  for (const record of output.split("\0")) {
    if (!record) continue
    const tab = record.indexOf("\t")
    if (tab === -1) continue
    const [mode, blob, stage] = record.slice(0, tab).split(" ")
    const path = record.slice(tab + 1)
    if ((mode === "100644" || mode === "100755") && stage === "0") entries.push({ path, blob, mode })
  }
  return entries
}

/**
 * Parses `git cat-file --batch-check` output (`<oid> <type> <size>` per
 * line) into blob sizes. Missing objects are left out.
 */
export function parseBatchCheck(output: string): Map<string, number> {
  const sizes = new Map<string, number>()
  for (const line of output.split("\n")) {
    const [oid, type, size] = line.split(" ")
    if (type === "blob" && size !== undefined) sizes.set(oid, Number(size))
  }
  return sizes
}

/**
 * Parses `git cat-file --batch` output: for each object a
 * `<oid> <type> <size>\n` header, the raw bytes and a trailing newline;
 * or `<oid> missing\n`.
 */
export function parseBatch(output: Buffer): Map<string, Buffer> {
  const blobs = new Map<string, Buffer>()
  let offset = 0
  while (offset < output.length) {
    const newline = output.indexOf(10, offset)
    if (newline === -1) break
    const [oid, type, size] = output.subarray(offset, newline).toString("utf8").split(" ")
    offset = newline + 1
    if (type === "missing" || size === undefined) continue
    const length = Number(size)
    if (type === "blob") blobs.set(oid, output.subarray(offset, offset + length))
    offset += length + 1
  }
  return blobs
}
