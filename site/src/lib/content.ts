/**
 * The content model, built once per build from `git ls-files` and one
 * `git log` pass. Nothing here depends on file mtimes or the clock, so
 * the same commit always produces the same site.
 *
 * - A file directly inside a language folder is a **snippet**.
 * - Each subfolder of a language folder is a **project**; all files
 *   below it (recursively) belong to that project.
 */
import path from "node:path"

import {
  BINARY_EXTENSIONS,
  LANGUAGES,
  extensionOf,
  highlightLanguageFor,
  languageForFolder,
  type HighlightLanguage,
  type Language,
} from "@/languages"
import { slugify, stripExtension, titleFromName } from "@/lib/names"
import type { IndexEntry } from "@/lib/git-parse"
import {
  isShallowClone,
  listTrackedFiles,
  readBlobSizes,
  readBlobs,
  readHistory,
  type Commit,
} from "@/lib/repo"

/** Files larger than this are linked, never inlined. */
export const MAX_INLINE_BYTES = 200 * 1024

export interface Person {
  name: string
  commits: number
}

export interface FileHistory {
  /** ISO date of the newest commit that touched the file. */
  updated?: string
  /** ISO date of the oldest commit that touched the file. */
  created?: string
  /** Human authors, most commits first. */
  authors: Person[]
}

export type SkipReason = "binary" | "too-large" | "unreadable"

export interface SourceFile {
  /** Repository-relative path, e.g. `Javascript/Calculator/index.html`. */
  path: string
  /** Path relative to the snippet's language folder or the project folder. */
  relativePath: string
  name: string
  /** Lower-cased extension without the dot, or `""`. */
  extension: string
  bytes: number
  grammar: HighlightLanguage
  /** Normalised source text, or undefined when the file is not inlined. */
  code?: string
  lines: number
  skipped?: SkipReason
  /** In-page anchor for project files. */
  anchor: string
  history: FileHistory
}

interface EntryBase {
  language: Language
  slug: string
  title: string
  /** Repository-relative path of the file or folder. */
  path: string
  /** Site URL, with trailing slash. */
  url: string
  history: FileHistory
}

export interface Snippet extends EntryBase {
  kind: "snippet"
  file: SourceFile
}

export interface Project extends EntryBase {
  kind: "project"
  files: SourceFile[]
}

export type Entry = Snippet | Project

export interface LanguageGroup {
  language: Language
  entries: Entry[]
  snippetCount: number
  projectCount: number
}

export interface RecentCommit {
  sha: string
  subject: string
  author: string
  date: string
  entries: Entry[]
}

export interface Content {
  groups: LanguageGroup[]
  entries: Entry[]
  stats: { languages: number; snippets: number; projects: number; files: number; contributors: number }
  recent: RecentCommit[]
  /** Files that could not be shown inline, with the reason. */
  skipped: { path: string; reason: SkipReason }[]
}

let cache: Content | undefined

export function getContent(): Content {
  cache ??= buildContent()
  return cache
}

/** Commits that are not human content changes: the old data bot and anything marked `[skip ci]`. */
export function isExcludedCommit(commit: Pick<Commit, "author" | "subject">): boolean {
  return commit.author === "github-actions[bot]" || /\[(skip ci|ci skip)\]/i.test(commit.subject)
}

export function isBot(name: string): boolean {
  return /\[bot\]$/i.test(name)
}

function buildContent(): Content {
  if (isShallowClone()) {
    const message =
      "[codeshub] The repository is a shallow clone, so dates and contributors would be wrong. " +
      "Use `fetch-depth: 0` in actions/checkout (or run `git fetch --unshallow`)."
    if (process.env.CI) throw new Error(message)
    console.warn(message)
  }

  const commits = readHistory().filter((commit) => !isExcludedCommit(commit))
  const histories = collectFileHistories(commits)

  const snippetFiles = new Map<Language, IndexEntry[]>()
  const projectFiles = new Map<string, { language: Language; folder: string; files: IndexEntry[] }>()

  for (const entry of listTrackedFiles()) {
    const segments = entry.path.split("/")
    if (segments.length < 2) continue
    const language = languageForFolder(segments[0])
    if (!language) continue
    if (segments.length === 2) {
      const list = snippetFiles.get(language) ?? []
      list.push(entry)
      snippetFiles.set(language, list)
    } else {
      const folder = `${segments[0]}/${segments[1]}`
      const project = projectFiles.get(folder) ?? { language, folder, files: [] }
      project.files.push(entry)
      projectFiles.set(folder, project)
    }
  }

  // Read committed contents straight from git objects: sizes for every
  // file, bytes only for files that may be inlined.
  const published = [
    ...[...snippetFiles.values()].flat(),
    ...[...projectFiles.values()].flatMap((p) => p.files),
  ]
  const sizes = readBlobSizes([...new Set(published.map((entry) => entry.blob))])
  const blobs = readBlobs([
    ...new Set(
      published
        .filter(
          (entry) =>
            !BINARY_EXTENSIONS.has(extensionOf(path.posix.basename(entry.path))) &&
            (sizes.get(entry.blob) ?? Infinity) <= MAX_INLINE_BYTES
        )
        .map((entry) => entry.blob)
    ),
  ])
  const load = (entry: IndexEntry, relativePath: string, language: Language) =>
    loadFile(entry, relativePath, language, histories, sizes.get(entry.blob), blobs.get(entry.blob))

  const skipped: Content["skipped"] = []
  const groups: LanguageGroup[] = []

  for (const language of LANGUAGES) {
    const entries: Entry[] = []

    for (const indexEntry of snippetFiles.get(language) ?? []) {
      const filePath = indexEntry.path
      const name = path.posix.basename(filePath)
      const file = load(indexEntry, name, language)
      if (file.skipped) skipped.push({ path: filePath, reason: file.skipped })
      entries.push({
        kind: "snippet",
        language,
        slug: slugify(name),
        title: titleFromName(name),
        path: filePath,
        url: "",
        history: file.history,
        file,
      })
    }

    for (const project of projectFiles.values()) {
      if (project.language !== language) continue
      const folderName = path.posix.basename(project.folder)
      const files = project.files.map((indexEntry) => {
        const relativePath = indexEntry.path.slice(project.folder.length + 1)
        const file = load(indexEntry, relativePath, language)
        if (file.skipped) skipped.push({ path: indexEntry.path, reason: file.skipped })
        return file
      })
      files.sort(compareProjectFiles)
      assertUnique(
        files.map((file) => ({ key: file.anchor, path: file.path })),
        `file anchors in ${project.folder}/`
      )
      entries.push({
        kind: "project",
        language,
        slug: slugify(folderName),
        title: titleFromName(folderName),
        path: project.folder,
        url: "",
        history: mergeHistories(files.map((file) => file.history)),
        files,
      })
    }

    for (const entry of entries) {
      if (!entry.slug) {
        throw new Error(`[codeshub] Could not derive a URL slug from "${entry.path}". Please rename it.`)
      }
      entry.url = `/${language.slug}/${entry.slug}/`
    }
    assertUnique(
      entries.map((entry) => ({ key: entry.slug, path: entry.path })),
      `/${language.slug}/`
    )

    entries.sort(
      (a, b) =>
        a.title.localeCompare(b.title, "en", { sensitivity: "base" }) || a.path.localeCompare(b.path, "en")
    )
    if (entries.length === 0) continue
    groups.push({
      language,
      entries,
      snippetCount: entries.filter((entry) => entry.kind === "snippet").length,
      projectCount: entries.filter((entry) => entry.kind === "project").length,
    })
  }

  const entries = groups.flatMap((group) => group.entries)
  const entryForPath = new Map<string, Entry>()
  for (const entry of entries) {
    if (entry.kind === "snippet") entryForPath.set(entry.path, entry)
    else for (const file of entry.files) entryForPath.set(file.path, entry)
  }

  return {
    groups,
    entries,
    stats: {
      languages: groups.length,
      snippets: entries.filter((entry) => entry.kind === "snippet").length,
      projects: entries.filter((entry) => entry.kind === "project").length,
      files: entries.reduce((sum, entry) => sum + (entry.kind === "snippet" ? 1 : entry.files.length), 0),
      contributors: countContributors(commits),
    },
    recent: recentCommits(commits, entryForPath),
    skipped,
  }
}

/** Fails the build with a clear message when two paths map to the same URL or anchor. */
function assertUnique(items: { key: string; path: string }[], scope: string): void {
  const seen = new Map<string, string>()
  const problems: string[] = []
  for (const item of items) {
    const previous = seen.get(item.key)
    if (previous) problems.push(`  "${previous}" and "${item.path}" both become "${item.key}"`)
    else seen.set(item.key, item.path)
  }
  if (problems.length > 0) {
    throw new Error(
      `[codeshub] URL collision in ${scope}:\n${problems.join("\n")}\n` +
        `Rename one of the files or folders so their names differ by more than case or punctuation.`
    )
  }
}

function loadFile(
  entry: IndexEntry,
  relativePath: string,
  language: Language,
  histories: Map<string, FileHistory>,
  size: number | undefined,
  contents: Buffer | undefined
): SourceFile {
  const filePath = entry.path
  const name = path.posix.basename(filePath)
  const extension = extensionOf(name)
  const base: Omit<SourceFile, "bytes" | "lines"> = {
    path: filePath,
    relativePath,
    name,
    extension,
    grammar: highlightLanguageFor(name, language),
    anchor: `file-${slugify(relativePath.replace(/\//g, " "))}`,
    history: histories.get(filePath) ?? { authors: [] },
  }

  if (size === undefined) {
    // In the index but its object is missing (e.g. a partial clone).
    return { ...base, bytes: 0, lines: 0, skipped: "unreadable" }
  }
  if (BINARY_EXTENSIONS.has(extension)) return { ...base, bytes: size, lines: 0, skipped: "binary" }
  if (size > MAX_INLINE_BYTES) return { ...base, bytes: size, lines: 0, skipped: "too-large" }
  if (!contents) return { ...base, bytes: size, lines: 0, skipped: "unreadable" }
  if (contents.subarray(0, 8192).includes(0)) return { ...base, bytes: size, lines: 0, skipped: "binary" }

  const code = contents
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n+$/, "")
  return { ...base, bytes: size, code, lines: code === "" ? 0 : code.split("\n").length }
}

/** Shallow files first, then alphabetical, with entry points (index/main/README) on top of each level. */
function compareProjectFiles(a: SourceFile, b: SourceFile): number {
  const depth = (file: SourceFile) => file.relativePath.split("/").length
  const rank = (file: SourceFile) => {
    const stem = stripExtension(file.name).toLowerCase()
    if (stem === "readme") return 0
    if (stem === "index" || stem === "main") return 1
    return file.skipped ? 3 : 2
  }
  return (
    depth(a) - depth(b) ||
    rank(a) - rank(b) ||
    a.relativePath.localeCompare(b.relativePath, "en", { sensitivity: "base" })
  )
}

function collectFileHistories(commits: Commit[]): Map<string, FileHistory> {
  const raw = new Map<string, { updated: string; created: string; counts: Map<string, number> }>()
  for (const commit of commits) {
    for (const file of commit.files) {
      let entry = raw.get(file)
      if (!entry) {
        // Commits are newest first, so the first one seen is the latest.
        entry = { updated: commit.date, created: commit.date, counts: new Map() }
        raw.set(file, entry)
      }
      entry.created = commit.date
      if (!isBot(commit.author)) entry.counts.set(commit.author, (entry.counts.get(commit.author) ?? 0) + 1)
    }
  }
  const histories = new Map<string, FileHistory>()
  for (const [file, entry] of raw) {
    histories.set(file, { updated: entry.updated, created: entry.created, authors: rankPeople(entry.counts) })
  }
  return histories
}

function mergeHistories(histories: FileHistory[]): FileHistory {
  const counts = new Map<string, number>()
  let updated: string | undefined
  let created: string | undefined
  for (const history of histories) {
    if (history.updated && (!updated || history.updated > updated)) updated = history.updated
    if (history.created && (!created || history.created < created)) created = history.created
    for (const person of history.authors)
      counts.set(person.name, (counts.get(person.name) ?? 0) + person.commits)
  }
  return { updated, created, authors: rankPeople(counts) }
}

function rankPeople(counts: Map<string, number>): Person[] {
  return [...counts]
    .map(([name, commits]) => ({ name, commits }))
    .sort((a, b) => b.commits - a.commits || a.name.localeCompare(b.name, "en"))
}

/**
 * Distinct human authors in the history. Identities that share a name
 * or an email (GitHub noreply addresses are reduced to the login) are
 * counted once.
 */
function countContributors(commits: Commit[]): number {
  const parent = new Map<string, string>()
  const find = (key: string): string => {
    let root = key
    while (parent.get(root) !== root) root = parent.get(root) ?? root
    parent.set(key, root)
    return root
  }
  const union = (a: string, b: string) => {
    for (const key of [a, b]) if (!parent.has(key)) parent.set(key, key)
    const rootA = find(a)
    const rootB = find(b)
    if (rootA !== rootB) parent.set(rootB, rootA)
  }
  for (const commit of commits) {
    if (isBot(commit.author)) continue
    const email = commit.email.toLowerCase()
    const login = /^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/.exec(email)?.[1]
    union(`name:${commit.author.trim().toLowerCase()}`, login ? `login:${login}` : `email:${email}`)
    if (login) union(`login:${login}`, `name:${login}`)
  }
  const roots = new Set<string>()
  for (const key of parent.keys()) if (key.startsWith("name:")) roots.add(find(key))
  return roots.size
}

/**
 * The latest human commits that touched published files. Each snippet or
 * project is listed once, under its most recent commit, so a burst of
 * edits to one file does not fill the list.
 */
function recentCommits(commits: Commit[], entryForPath: Map<string, Entry>, limit = 6): RecentCommit[] {
  const recent: RecentCommit[] = []
  const shown = new Set<Entry>()
  for (const commit of commits) {
    if (isBot(commit.author)) continue
    const entries = [
      ...new Set(commit.files.map((file) => entryForPath.get(file)).filter((entry) => entry !== undefined)),
    ].filter((entry) => !shown.has(entry))
    if (entries.length === 0) continue
    for (const entry of entries) shown.add(entry)
    recent.push({
      sha: commit.sha,
      subject: commit.subject,
      author: commit.author,
      date: commit.date,
      entries,
    })
    if (recent.length === limit) break
  }
  return recent
}

/** Entries before and after the given one in its language, for prev/next links. */
export function neighbours(entry: Entry): { previous?: Entry; next?: Entry } {
  const group = getContent().groups.find((candidate) => candidate.language === entry.language)
  const index = group?.entries.indexOf(entry) ?? -1
  if (!group || index === -1) return {}
  return { previous: group.entries[index - 1], next: group.entries[index + 1] }
}
