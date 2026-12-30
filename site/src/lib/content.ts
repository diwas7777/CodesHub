/**
 * The content model, built once per build from `git ls-files` and one
 * `git log` pass. Nothing here depends on file mtimes or the clock, so
 * the same commit always produces the same site.
 *
 * Inside a language folder, `<topic>/<file>` is a **snippet** and
 * `<topic>/<folder>/` is a **project** with every file below it. Topics
 * come from `.github/topics.json`. Files outside a known topic folder go
 * to the "other" topic (see `placeFile` in `topics.ts`).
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
import { aOrAn, plural } from "@/lib/format"
import { slugify, stripExtension, titleFromName } from "@/lib/names"
import type { IndexEntry } from "@/lib/git-parse"
import {
  isShallowClone,
  listTrackedFiles,
  readBlobSizes,
  readBlobs,
  readHistory,
  readTrackedFile,
  type Commit,
} from "@/lib/repo"
import { extractSummary } from "@/lib/summary"
import { OTHER_TOPIC, parseTopics, placeFile, type Topic } from "@/lib/topics"

export type { Topic } from "@/lib/topics"

/** Where the topic list lives, relative to the repository root. */
export const TOPICS_FILE = ".github/topics.json"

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
  /** Repository-relative path, e.g. `javascript/Calculator/index.html`. */
  path: string
  /** Path relative to the snippet's topic folder or the project folder. */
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
  topic: Topic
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
  /** What the code does, from the comment or docstring at the top of the file (see `summary.ts`). */
  summary?: string
}

export interface Project extends EntryBase {
  kind: "project"
  files: SourceFile[]
}

export type Entry = Snippet | Project

/** One topic's entries within a language. */
export interface TopicSection {
  topic: Topic
  entries: Entry[]
}

export interface LanguageGroup {
  language: Language
  /** Every entry, in topic order and then by title. */
  entries: Entry[]
  /** The same entries grouped by topic, in `topics.json` order; "Other" comes last. */
  sections: TopicSection[]
  snippetCount: number
  projectCount: number
}

/** One topic's entries across languages. */
export interface TopicGroup {
  topic: Topic
  entries: Entry[]
  /** The same entries grouped by language, in `languages.ts` order. */
  languages: { language: Language; entries: Entry[] }[]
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
  /** Topics that have at least one entry, in `topics.json` order; "Other" comes last. */
  topics: TopicGroup[]
  entries: Entry[]
  stats: {
    languages: number
    topics: number
    snippets: number
    projects: number
    files: number
    contributors: number
  }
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

  const topicList = loadTopics()
  const topicBySlug = new Map(topicList.map((topic) => [topic.slug, topic]))
  const topicOrder = [...topicList, OTHER_TOPIC]
  const topicSlugs = new Set(topicBySlug.keys())

  interface SnippetFile {
    language: Language
    topic: Topic
    name: string
    entry: IndexEntry
  }
  interface ProjectFolder {
    language: Language
    topic: Topic
    folder: string
    files: { entry: IndexEntry; relativePath: string }[]
  }
  const snippetFiles: SnippetFile[] = []
  const projectFolders = new Map<string, ProjectFolder>()

  for (const entry of listTrackedFiles()) {
    const segments = entry.path.split("/")
    if (segments.length < 2) continue
    const language = languageForFolder(segments[0])
    if (!language) continue
    const place = placeFile(segments.slice(1), topicSlugs)
    const topic = topicBySlug.get(place.topic) ?? OTHER_TOPIC
    if (place.kind === "snippet") {
      snippetFiles.push({ language, topic, name: place.name, entry })
      continue
    }
    const folder = [segments[0], ...place.folder].join("/")
    const project = projectFolders.get(folder) ?? { language, topic, folder, files: [] }
    project.files.push({ entry, relativePath: place.relativePath })
    projectFolders.set(folder, project)
  }

  // Read committed contents straight from git objects: sizes for every
  // file, bytes only for files that may be inlined.
  const published = [
    ...snippetFiles.map((snippet) => snippet.entry),
    ...[...projectFolders.values()].flatMap((project) => project.files.map((file) => file.entry)),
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
  const rank = new Map(topicOrder.map((topic, index) => [topic, index]))

  for (const language of LANGUAGES) {
    const entries: Entry[] = []

    for (const snippet of snippetFiles) {
      if (snippet.language !== language) continue
      const file = load(snippet.entry, snippet.name, language)
      if (file.skipped) skipped.push({ path: file.path, reason: file.skipped })
      entries.push({
        kind: "snippet",
        language,
        topic: snippet.topic,
        slug: slugify(snippet.name),
        title: titleFromName(snippet.name),
        path: file.path,
        url: "",
        history: file.history,
        file,
        summary: file.code === undefined ? undefined : extractSummary(file.code, file.grammar, file.name),
      })
    }

    for (const project of projectFolders.values()) {
      if (project.language !== language) continue
      const folderName = path.posix.basename(project.folder)
      const files = project.files.map(({ entry, relativePath }) => {
        const file = load(entry, relativePath, language)
        if (file.skipped) skipped.push({ path: entry.path, reason: file.skipped })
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
        topic: project.topic,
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
      entry.url = `/${language.slug}/${entry.topic.slug}/${entry.slug}/`
    }
    for (const topic of topicOrder) {
      assertUnique(
        entries
          .filter((entry) => entry.topic === topic)
          .map((entry) => ({ key: entry.slug, path: entry.path })),
        `/${language.slug}/${topic.slug}/`
      )
    }

    entries.sort(
      (a, b) =>
        (rank.get(a.topic) ?? 0) - (rank.get(b.topic) ?? 0) ||
        a.title.localeCompare(b.title, "en", { sensitivity: "base" }) ||
        a.path.localeCompare(b.path, "en")
    )
    if (entries.length === 0) continue
    groups.push({
      language,
      entries,
      sections: topicOrder
        .map((topic) => ({ topic, entries: entries.filter((entry) => entry.topic === topic) }))
        .filter((section) => section.entries.length > 0),
      snippetCount: entries.filter((entry) => entry.kind === "snippet").length,
      projectCount: entries.filter((entry) => entry.kind === "project").length,
    })
  }

  const topics: TopicGroup[] = []
  for (const topic of topicOrder) {
    const languages = groups
      .map((group) => ({
        language: group.language,
        entries: group.sections.find((section) => section.topic === topic)?.entries ?? [],
      }))
      .filter((group) => group.entries.length > 0)
    const entries = languages.flatMap((group) => group.entries)
    if (entries.length === 0) continue
    topics.push({
      topic,
      entries,
      languages,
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
    topics,
    entries,
    stats: {
      languages: groups.length,
      topics: topics.filter((group) => group.topic !== OTHER_TOPIC).length,
      snippets: entries.filter((entry) => entry.kind === "snippet").length,
      projects: entries.filter((entry) => entry.kind === "project").length,
      files: entries.reduce((sum, entry) => sum + (entry.kind === "snippet" ? 1 : entry.files.length), 0),
      contributors: countContributors(commits),
    },
    recent: recentCommits(commits, entryForPath),
    skipped,
  }
}

/** Reads and validates `.github/topics.json` from the git index. */
function loadTopics(): Topic[] {
  const json = readTrackedFile(TOPICS_FILE)
  if (json === undefined) {
    throw new Error(`[codeshub] ${TOPICS_FILE} is missing. The site needs it to group snippets by topic.`)
  }
  return parseTopics(json, TOPICS_FILE)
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

/** Short facts for a list row: "42 lines", "5 files" or "binary". */
export function entryDetail(entry: Entry): string {
  if (entry.kind === "project") return plural(entry.files.length, "file")
  return entry.file.skipped ? "binary" : plural(entry.file.lines, "line")
}

/**
 * The meta description of a snippet or project page. A snippet with a
 * summary gets the summary and a sentence that places it. Everything else
 * gets a sentence built from its name, language, size and topic.
 */
export function entryDescription(entry: Entry): string {
  const { language, topic } = entry
  if (entry.kind === "project") {
    return `${entry.title} is ${aOrAn(language.name)} ${language.name} project with ${plural(entry.files.length, "file")} in the ${topic.name} topic. Read the source of ${entry.path} with syntax highlighting.`
  }
  const lines = plural(entry.file.lines, "line")
  if (!entry.summary) {
    return `${entry.title} is ${aOrAn(language.name)} ${language.name} snippet with ${lines} in the ${topic.name} topic. Read the source of ${entry.path} with syntax highlighting.`
  }
  const article = aOrAn(language.name) === "an" ? "An" : "A"
  const context = `${article} ${language.name} snippet with ${lines} in the ${topic.name} topic.`
  return entry.summary.length + context.length < 200 ? `${entry.summary} ${context}` : entry.summary
}

/** Summary such as "12 snippets and 2 projects". */
export function countSummary(counts: { snippetCount: number; projectCount: number }): string {
  return [
    plural(counts.snippetCount, "snippet"),
    counts.projectCount > 0 ? plural(counts.projectCount, "project") : undefined,
  ]
    .filter(Boolean)
    .join(" and ")
}

/** Entries before and after the given one in its language, in topic order, for prev/next links. */
export function neighbours(entry: Entry): { previous?: Entry; next?: Entry } {
  const group = getContent().groups.find((candidate) => candidate.language === entry.language)
  const index = group?.entries.indexOf(entry) ?? -1
  if (!group || index === -1) return {}
  return { previous: group.entries[index - 1], next: group.entries[index + 1] }
}
