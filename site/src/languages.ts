/**
 * The language allowlist. This is the only place that decides which
 * top-level folders of the repository are published as languages.
 * Any folder that is not listed here (e.g. `bash/`, `guide/`, `docs/`)
 * is ignored by the site.
 *
 * To add a language: add an entry below. `folder` must match the folder
 * name in the repository exactly (case-sensitive).
 */
import type { BundledLanguage } from "shiki"

export type HighlightLanguage = BundledLanguage | "text"

export type LogoTile = "light" | "dark"

export interface Language {
  /** Folder name at the repository root, exactly as in git. */
  folder: string
  /** Human-readable display name. */
  name: string
  /** URL segment, e.g. `/cpp/`. Must be unique and URL-safe. */
  slug: string
  /**
   * Logo file in `src/assets/languages/`, without `.svg`. The logos are
   * devicon's coloured "original" icons; LICENSE.md there has the details.
   */
  logo: string
  /** Tile behind the logo. Use `dark` for a logo too pale to read on white. */
  logoTile?: LogoTile
  /**
   * Extensions that belong to this language, mapped to a Shiki grammar.
   * Matched case-insensitively and without the leading dot.
   */
  extensions: Record<string, HighlightLanguage>
  /** Grammar used for files without an extension in this folder. */
  fallback: HighlightLanguage
}

export const LANGUAGES: readonly Language[] = [
  {
    folder: "c",
    name: "C",
    slug: "c",
    logo: "c",
    logoTile: "dark",
    extensions: { c: "c", h: "c" },
    fallback: "c",
  },
  {
    folder: "cpp",
    name: "C++",
    slug: "cpp",
    logo: "cpp",
    extensions: {
      cpp: "cpp",
      cc: "cpp",
      cxx: "cpp",
      "c++": "cpp",
      hpp: "cpp",
      hh: "cpp",
      hxx: "cpp",
    },
    fallback: "cpp",
  },
  {
    folder: "csharp",
    name: "C#",
    slug: "csharp",
    logo: "csharp",
    extensions: { cs: "csharp", csx: "csharp" },
    fallback: "csharp",
  },
  {
    folder: "go",
    name: "Go",
    slug: "go",
    logo: "go",
    extensions: { go: "go" },
    fallback: "go",
  },
  {
    folder: "html",
    name: "HTML",
    slug: "html",
    logo: "html",
    extensions: { html: "html", htm: "html" },
    fallback: "html",
  },
  {
    folder: "java",
    name: "Java",
    slug: "java",
    logo: "java",
    extensions: { java: "java" },
    fallback: "java",
  },
  {
    folder: "javascript",
    name: "JavaScript",
    slug: "javascript",
    logo: "javascript",
    extensions: { js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx" },
    fallback: "javascript",
  },
  {
    folder: "php",
    name: "PHP",
    slug: "php",
    logo: "php",
    extensions: { php: "php" },
    fallback: "php",
  },
  {
    folder: "python",
    name: "Python",
    slug: "python",
    logo: "python",
    extensions: { py: "python", pyw: "python", ipynb: "json" },
    fallback: "python",
  },
  {
    folder: "rust",
    name: "Rust",
    slug: "rust",
    logo: "rust",
    extensions: { rs: "rust" },
    fallback: "rust",
  },
  {
    folder: "typescript",
    name: "TypeScript",
    slug: "typescript",
    logo: "typescript",
    extensions: { ts: "typescript", mts: "typescript", cts: "typescript", tsx: "tsx" },
    fallback: "typescript",
  },
]

/**
 * Grammars for supporting files that can appear in any language folder
 * (mostly inside projects): markup, styles, config and data files.
 */
export const COMMON_EXTENSIONS: Record<string, HighlightLanguage> = {
  css: "css",
  scss: "scss",
  json: "json",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
  xml: "xml",
  svg: "xml",
  md: "markdown",
  sh: "shellscript",
  bash: "shellscript",
  sql: "sql",
  csv: "csv",
  ini: "ini",
  txt: "text",
  gitignore: "text",
  env: "text",
}

/** Extensions that are never inlined: images, audio, video, archives, fonts and binaries. */
export const BINARY_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "avif",
  "ico",
  "bmp",
  "tif",
  "tiff",
  "mp3",
  "wav",
  "ogg",
  "flac",
  "m4a",
  "mp4",
  "webm",
  "mov",
  "avi",
  "zip",
  "gz",
  "tgz",
  "tar",
  "rar",
  "7z",
  "jar",
  "war",
  "class",
  "pdf",
  "exe",
  "dll",
  "so",
  "dylib",
  "o",
  "obj",
  "a",
  "lib",
  "bin",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "pyc",
  "sqlite",
  "db",
])

const byFolder = new Map(LANGUAGES.map((language) => [language.folder, language]))
const bySlug = new Map(LANGUAGES.map((language) => [language.slug, language]))

export function languageForFolder(folder: string): Language | undefined {
  return byFolder.get(folder)
}

export function languageForSlug(slug: string): Language | undefined {
  return bySlug.get(slug)
}

/** Lower-cased extension without the dot (`"c++"`, `"java"`), or `""` for none. */
export function extensionOf(fileName: string): string {
  // A leading dot (".gitignore") is a name, not an extension separator.
  const index = fileName.lastIndexOf(".")
  if (index === -1) return ""
  if (index === 0) return fileName.slice(1).toLowerCase()
  return fileName.slice(index + 1).toLowerCase()
}

/** Shiki grammar for a file, inferring from its folder's language when it has no extension. */
export function highlightLanguageFor(fileName: string, language: Language): HighlightLanguage {
  const extension = extensionOf(fileName)
  if (extension === "") return language.fallback
  for (const candidate of LANGUAGES) {
    const grammar = candidate.extensions[extension]
    if (grammar) return grammar
  }
  return COMMON_EXTENSIONS[extension] ?? "text"
}
