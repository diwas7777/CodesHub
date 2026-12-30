import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, before, test } from "node:test"

import { parseBatch, parseBatchCheck, parseLsFilesStage } from "./git-parse.ts"

let repo: string
const git = (args: string[], input?: string) =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
    cwd: repo,
    input,
  })

before(() => {
  repo = mkdtempSync(path.join(tmpdir(), "codeshub-git-parse-"))
  git(["init", "-q"])
  mkdirSync(path.join(repo, "python"))
  writeFileSync(path.join(repo, "python", "hello world.py"), 'print("hi")\n')
  writeFileSync(path.join(repo, "python", "run.sh"), "echo hi\n")
  chmodSync(path.join(repo, "python", "run.sh"), 0o755)
  // Symlinks to a file outside the repository and to git's own config.
  symlinkSync("/etc/hosts", path.join(repo, "python", "hosts.py"))
  symlinkSync("../.git/config", path.join(repo, "python", "config.py"))
  git(["add", "-A"])
  // A submodule entry (gitlink).
  git(["update-index", "--add", "--cacheinfo", `160000,${"a".repeat(40)},python/vendored`])
  git(["commit", "-q", "-m", "fixture"])
})

after(() => rmSync(repo, { recursive: true, force: true }))

test("ls-files keeps regular files and drops symlinks and submodules", () => {
  const entries = parseLsFilesStage(git(["ls-files", "-s", "-z"]).toString("utf8"))
  assert.deepEqual(
    entries.map((entry) => [entry.path, entry.mode]),
    [
      ["python/hello world.py", "100644"],
      ["python/run.sh", "100755"],
    ]
  )
})

test("blob contents are read from git objects", () => {
  const entries = parseLsFilesStage(git(["ls-files", "-s", "-z"]).toString("utf8"))
  const input = `${entries.map((entry) => entry.blob).join("\n")}\n${"b".repeat(40)}\n`
  const sizes = parseBatchCheck(git(["cat-file", "--batch-check"], input).toString("utf8"))
  const blobs = parseBatch(git(["cat-file", "--batch"], input))
  assert.equal(sizes.get(entries[0].blob), 12)
  assert.equal(blobs.get(entries[0].blob)?.toString("utf8"), 'print("hi")\n')
  assert.equal(blobs.get(entries[1].blob)?.toString("utf8"), "echo hi\n")
  assert.equal(blobs.size, 2)
})

test("unmerged entries are skipped", () => {
  const record = (mode: string, stage: string, file: string) => `${mode} ${"c".repeat(40)} ${stage}\t${file}`
  const output = [
    record("100644", "1", "a.py"),
    record("100644", "2", "a.py"),
    record("100644", "0", "b.py"),
  ].join("\0")
  assert.deepEqual(
    parseLsFilesStage(`${output}\0`).map((entry) => entry.path),
    ["b.py"]
  )
})
