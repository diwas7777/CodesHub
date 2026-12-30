import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, before, test } from "node:test"

import { FIELD, RECORD, followRenames, parseLog, unquote, type LogCommit } from "./history.ts"

let repo: string
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  })
const write = (file: string, text: string) => {
  mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
  writeFileSync(path.join(repo, file), text)
}
const commit = (message: string) => {
  git("add", "-A")
  git("commit", "-q", "-m", message)
}
const code = (name: string) =>
  `# ${name}\n${Array.from({ length: 20 }, (_, i) => `print(${i})`).join("\n")}\n`

before(() => {
  repo = mkdtempSync(path.join(tmpdir(), "codeshub-history-"))
  git("init", "-q")
  write("python/sort.py", code("sort"))
  write("python/old.py", code("old"))
  commit("add sort and old")
  write("python/sort.py", `${code("sort")}print("edited")\n`)
  commit("edit sort")
  mkdirSync(path.join(repo, "python/sorting"))
  renameSync(path.join(repo, "python/sort.py"), path.join(repo, "python/sorting/sort.py"))
  commit("move sort into a topic folder")
  rmSync(path.join(repo, "python/old.py"))
  commit("delete old")
  write("python/old.py", "print('a different file')\n")
  commit("reuse the old path")
  write("python/sorting/sort.py", `${code("sort")}print("edited")\nprint("again")\n`)
  commit("edit sort again")
})

after(() => rmSync(repo, { recursive: true, force: true }))

const log = () =>
  parseLog(
    git(
      "log",
      "--no-merges",
      "--name-status",
      "-M",
      `--format=${RECORD}%H${FIELD}%aN${FIELD}%aE${FIELD}%cI${FIELD}%s`
    )
  )

test("git log --name-status is parsed, renames included", () => {
  const commits = log()
  assert.deepEqual(
    commits.map((c) => c.subject),
    [
      "edit sort again",
      "reuse the old path",
      "delete old",
      "move sort into a topic folder",
      "edit sort",
      "add sort and old",
    ]
  )
  const move = commits[3]
  assert.deepEqual(move.changes, [
    { status: "R", from: "python/sort.py", path: "python/sorting/sort.py", similarity: 100 },
  ])
  assert.equal(move.author, "Test")
  assert.match(move.date, /^\d{4}-\d{2}-\d{2}T.*Z$/)
})

test("renames are followed and pure moves are not content changes", () => {
  const commits = log()
  const files = Object.fromEntries(commits.map((c, index) => [c.subject, followRenames(commits)[index]]))
  assert.deepEqual(files["edit sort again"], ["python/sorting/sort.py"])
  assert.deepEqual(files["move sort into a topic folder"], [])
  assert.deepEqual(files["edit sort"], ["python/sorting/sort.py"])
  // The deleted file's history does not leak into the new file at the same path.
  assert.deepEqual(files["reuse the old path"], ["python/old.py"])
  assert.deepEqual(files["delete old"], [])
  assert.deepEqual(files["add sort and old"], ["python/sorting/sort.py"])
})

test("a rename with edits counts as a content change", () => {
  const commits: LogCommit[] = [
    {
      sha: "b",
      author: "A",
      email: "a@example.com",
      date: "2026-01-02T00:00:00.000Z",
      subject: "move and edit",
      changes: [{ status: "R", from: "c/a.c", path: "c/basics/a.c", similarity: 87 }],
    },
    {
      sha: "a",
      author: "A",
      email: "a@example.com",
      date: "2026-01-01T00:00:00.000Z",
      subject: "add",
      changes: [{ status: "A", path: "c/a.c" }],
    },
  ]
  assert.deepEqual(followRenames(commits), [["c/basics/a.c"], ["c/basics/a.c"]])
})

test("quoted paths are unquoted", () => {
  assert.equal(unquote('"python/tab\\there.py"'), "python/tab\there.py")
  assert.equal(unquote('"python/caf\\303\\251.py"'), "python/café.py")
  assert.equal(unquote("python/plain.py"), "python/plain.py")
})
