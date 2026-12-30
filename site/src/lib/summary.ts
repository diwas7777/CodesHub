/**
 * One-line summaries of snippets, taken from the comment or docstring at
 * the top of the file. Pure functions with no runtime imports, so they
 * can be unit-tested with `node --test` (see `summary.test.ts`).
 *
 * The extractor reads from the top of the file. It skips blank lines,
 * shebangs, includes, imports and similar lines, and stops at the first
 * line of code. It cleans each comment it passes, and the first one that
 * reads like a description of the file wins.
 */

/** Longest summary, in characters, including a closing ellipsis. */
export const MAX_SUMMARY_LENGTH = 160

/** Shortest text that counts as a summary. */
export const MIN_SUMMARY_LENGTH = 20

interface Syntax {
  /** Line comment markers, longest first. */
  line: string[]
  /** Block comment delimiters. */
  block: { open: RegExp; close: string }[]
  /** Lines that may come before the summary comment, such as imports. */
  preamble: RegExp[]
}

const C_BLOCK = { open: /^\/\*+!?/, close: "*/" }

const C_SYNTAX: Syntax = {
  line: ["///", "//!", "//"],
  block: [C_BLOCK],
  preamble: [
    /^#\s*(include|import|pragma)\b/,
    /^(import|package)\b/,
    /^using\s+[\w.:=\s]+;/,
    /^use\s+[\w:\\{}, *]+;/,
    /^extern\s+crate\b/,
    /^["']use strict["'];?$/,
    /^(const|let|var)\s+[\w{},\s]+=\s*require\(/,
    /^<\?php\b/,
    /^declare\s*\(/,
  ],
}

const SYNTAX = {
  slash: C_SYNTAX,
  php: { ...C_SYNTAX, line: ["///", "//", "#"] },
  css: { line: [], block: [C_BLOCK], preamble: [/^@(charset|import)\b/] },
  hash: {
    line: ["#"],
    block: [
      { open: /^[rRuUbB]?"""/, close: '"""' },
      { open: /^[rRuUbB]?'''/, close: "'''" },
    ],
    preamble: [/^#!/, /^#.*coding[:=]/, /^(import|from)\s/],
  },
  markup: {
    line: [],
    block: [{ open: /^<!--/, close: "-->" }],
    preamble: [/^<!doctype\b/i, /^<\/?(html|head|body|meta|link|title|base)\b[^<]*>(.*<\/title>)?$/i],
  },
} satisfies Record<string, Syntax>

/** Comment syntax for each Shiki grammar the site uses. Other grammars get no summary. */
const GRAMMARS: Record<string, Syntax> = {
  c: SYNTAX.slash,
  cpp: SYNTAX.slash,
  csharp: SYNTAX.slash,
  go: SYNTAX.slash,
  java: SYNTAX.slash,
  javascript: SYNTAX.slash,
  jsx: SYNTAX.slash,
  typescript: SYNTAX.slash,
  tsx: SYNTAX.slash,
  rust: SYNTAX.slash,
  scss: SYNTAX.slash,
  php: SYNTAX.php,
  css: SYNTAX.css,
  python: SYNTAX.hash,
  shellscript: SYNTAX.hash,
  yaml: SYNTAX.hash,
  toml: SYNTAX.hash,
  html: SYNTAX.markup,
  xml: SYNTAX.markup,
}

interface Comment {
  /** The comment's lines without comment markers. */
  lines: string[]
  /** For a line comment, the line right after it when that line is code. */
  attachedTo?: string
}

/**
 * The summary of a source file, or undefined when its top has no comment
 * that describes it. `grammar` is the Shiki grammar (`"python"`, `"cpp"`),
 * and `fileName` is used to reject a comment that only repeats the name.
 */
export function extractSummary(code: string, grammar: string, fileName = ""): string | undefined {
  const syntax = GRAMMARS[grammar]
  if (!syntax) return undefined
  for (const comment of topComments(code, syntax)) {
    if (isLicense(comment.lines) || documentsStatement(comment.attachedTo)) continue
    for (const paragraph of paragraphs(comment.lines)) {
      const summary = tidy(paragraph)
      if (isUsefulSummary(summary, fileName)) return truncate(summary, MAX_SUMMARY_LENGTH)
    }
  }
  return undefined
}

/** The comments before the first line of code. */
function topComments(code: string, syntax: Syntax): Comment[] {
  const lines = code.replace(/^\uFEFF/, "").split(/\r\n?|\n/)
  const isPreamble = (line: string) => syntax.preamble.some((pattern) => pattern.test(line))
  const lineMarker = (line: string) =>
    isPreamble(line) ? undefined : syntax.line.find((marker) => line.startsWith(marker))
  const comments: Comment[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index].trim()
    if (line === "") {
      index++
      continue
    }

    if (lineMarker(line)) {
      const comment: string[] = []
      for (let marker = lineMarker(line); marker; marker = lineMarker(lines[index]?.trim() ?? "")) {
        comment.push(lines[index].trim().slice(marker.length))
        index++
      }
      const next = lines[index]?.trim()
      comments.push({ lines: comment, attachedTo: next && !isPreamble(next) ? next : undefined })
      continue
    }

    const block = syntax.block.find((candidate) => candidate.open.test(line))
    if (block) {
      const comment: string[] = []
      let rest = line.replace(block.open, "")
      for (;;) {
        const end = rest.indexOf(block.close)
        comment.push(end === -1 ? rest : rest.slice(0, end))
        index++
        if (end !== -1 || index >= lines.length) break
        rest = lines[index].trim()
      }
      comments.push({ lines: comment })
      continue
    }

    if (isPreamble(line)) {
      index = skipStatement(lines, index)
      continue
    }
    break
  }
  return comments
}

/**
 * The index after a preamble statement. Multi-line imports such as
 * `import {` ... `} from "x"` or Go's `import (` ... `)` are skipped whole.
 */
function skipStatement(lines: string[], index: number): number {
  const count = (line: string, pattern: RegExp) => (line.match(pattern) ?? []).length
  const depthOf = (line: string) => count(line, /[({]/g) - count(line, /[)}]/g)
  let depth = depthOf(lines[index])
  let next = index + 1
  if (!/^\s*(import|from|use)\b/.test(lines[index])) return next
  while (next < lines.length && depth > 0) depth += depthOf(lines[next++])
  return next
}

/**
 * A line comment right above a loop, a condition or a variable explains
 * that statement ("Number of vertices", "Loop until the user quits"), not
 * the file. Docstrings and block comments are left alone.
 */
function documentsStatement(line: string | undefined): boolean {
  if (!line) return false
  return (
    /^(while|for|if|do|switch|try|loop)\b/.test(line) ||
    /^(#\s*define|const|let|var|static|final)\b/.test(line) ||
    /^[\w.]+\s*=[^=]/.test(line) ||
    /^(unsigned\s+)?(int|long|short|float|double|char|bool|auto|string)\b[^(]*[=;]/.test(line)
  )
}

const LICENSE =
  /copyright|\(c\)\s*\d{4}|©|spdx-license-identifier|licensed under|gnu (general|lesser) public license|permission is hereby granted|all rights reserved/i

function isLicense(lines: string[]): boolean {
  return LICENSE.test(lines.join(" "))
}

/** Lines such as "Author: Ann" or "Created by Bo" that describe the file, not the code. */
const METADATA = [
  /^(author|authors|by|date|created|created on|modified|last modified|updated|file|file name|filename|email|e-mail|version|github|website|url|link|source|contact|roll no|student|developer|language|env|environment|compiler|ide|platform|requirements?)\s*[:=-]/i,
  /^(this\s+)?(code\s+|program\s+|file\s+)?(is\s+)?(created|written|made|coded|developed|contributed|submitted)\s+by\b/i,
]

/** Labels kept off the front of a summary: "Problem: Find ..." becomes "Find ...". */
const LABEL =
  /^(description|summary|problem|problem statement|question|program|aim|objective|purpose|task\s*\d*|about|overview|note|concept|title|project|project name|algorithm)\s*[:=-]\s*/i

/** The sentence the security snippets start with, which says nothing about the code. */
const AUTHORISED_USE =
  /[^.]*\b(authori[sz]ed (testing|use)|written permission|systems you own)\b[^.]*(\.|$)/gi

/**
 * Openings of comments that document one declaration or step rather than
 * the file: "Structure for a node", "A utility function that ...",
 * "Driver code", "Input: 5", "1. Read the file", "First, install ...".
 */
const NOT_A_SUMMARY = [
  /^(a |an |the )?(utility|helper) (function|method)\b/i,
  /^(structure|definition|declaration)s? (for|of)\b/i,
  /^(a |an |the )?([\w-]+ ){0,3}(node|structure|struct)\.$/i,
  /^(number|size) of\b/i,
  /^[a-z] (is|=) /i,
  /^define[sd]? /i,
  /^(driver|main) (code|program|function|method)\b/i,
  /^(input|output|sample|example|test ?case)s?\s*[:=-]/i,
  /^\d+[.)] /,
  /^(first|then|next|now|finally|make sure|please|you (have|need|must|should))\b/i,
  /\b(the approach|above approach|this point)\b/i,
]

/** Commented-out code: braces, statements, comparisons and assignments. */
const CODE =
  /[{}]|;$|;\s*\S+\s*[=(]|==|=>|\b[a-z_]\w*\+\+\s*[;)]|\+\+[a-z_]|\s=\s|^[\w.]+\s*=\s*\S|^[\w.]+\(.*\)\.?$/

/** Splits a comment's lines into paragraphs at blank lines, decorative rules and metadata. */
function paragraphs(comment: string[]): string[] {
  const result: string[][] = [[]]
  for (const raw of comment) {
    // Javadoc and similar styles start each line with `*`, `#` or `/`.
    const line = raw.replace(/^[\s*#/!]+/, "").trim()
    // Javadoc tags end the description, and so does code that was commented out.
    if (/^@\w+/.test(line) || /^#\s*include\b/.test(raw.trim()) || CODE.test(line)) break
    if (line === "" || !/[\p{L}\p{N}]/u.test(line) || METADATA.some((pattern) => pattern.test(line))) {
      if (result.at(-1)!.length > 0) result.push([])
      continue
    }
    result.at(-1)!.push(line)
  }
  return (
    result
      // A lone word before the text is usually a name: "TUSHAR", then the description.
      .map((lines) => (lines.length > 1 && /^\p{L}+$/u.test(lines[0]) ? lines.slice(1) : lines))
      // A last line such as "Example:" introduced something that was cut off.
      .map((lines) => (lines.length > 1 && lines.at(-1)!.endsWith(":") ? lines.slice(0, -1) : lines))
      .filter((lines) => lines.length > 0)
      .map(joinLines)
  )
}

/** Words that end a wrapped line in the middle of a sentence. */
const CONTINUES = /\b(a|an|the|of|to|and|or|for|in|on|with|by|from|is|are|that|which|using)$/i

/**
 * Joins a paragraph's lines with spaces. A line that ends without
 * punctuation and is followed by a capitalised word ends a sentence, so
 * `["just a basic port scanner", "Requires nmap"]` reads
 * "just a basic port scanner. Requires nmap".
 */
function joinLines(lines: string[]): string {
  // Three or more short lines without punctuation are a list: "login", "fill inventory", "order".
  const isList =
    lines.length >= 3 && lines.every((line) => line.split(" ").length <= 4 && /\p{L}$/u.test(line))
  if (isList) return lines.join(", ")
  let text = lines[0]
  for (const line of lines.slice(1)) {
    const endsSentence = /\p{L}$/u.test(text) && /^\p{Lu}\p{Ll}/u.test(line) && !CONTINUES.test(text)
    text += endsSentence ? `. ${line}` : ` ${line}`
  }
  return text
}

/** Collapses whitespace, drops links and boilerplate, and fixes capitals and the full stop. */
function tidy(text: string): string {
  let summary = text
    .replace(AUTHORISED_USE, " ")
    .replace(/\bhttps?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(LABEL, "")
    // Framing such as "=== Merge sort ===" or "--- Note ---".
    .replace(/^[-=*#~_>|:.\s]+|[-=*#~_<|:,\s]+$/g, "")
  if (summary === "") return ""
  const letters = summary.match(/\p{L}/gu) ?? []
  const capitals = summary.match(/\p{Lu}/gu) ?? []
  if (letters.length >= 10 && capitals.length / letters.length > 0.8) summary = summary.toLowerCase()
  summary = summary.charAt(0).toUpperCase() + summary.slice(1)
  if (/[\p{L}\p{N})\]'"`]$/u.test(summary)) summary += "."
  return summary
}

/** Lowercase letters and digits only, for comparing a summary with a file name. */
function normalise(text: string): string {
  return text
    .replace(/\.[^.\s]*$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
}

/**
 * Whether a cleaned comment is worth showing: long enough, mostly words,
 * not code that was commented out, not a note about one declaration, and
 * more than the file's own name.
 */
export function isUsefulSummary(summary: string, fileName = ""): boolean {
  if (summary.length < MIN_SUMMARY_LENGTH || summary.split(" ").length < 3) return false
  const visible = summary.replace(/\s/g, "")
  const letters = visible.match(/\p{L}/gu)?.length ?? 0
  if (letters / visible.length < 0.6) return false
  if (CODE.test(summary) || NOT_A_SUMMARY.some((pattern) => pattern.test(summary))) return false
  const name = normalise(fileName)
  return name === "" || normalise(summary) !== name
}

/**
 * Shortens text to at most `max` characters. It ends at the last full
 * sentence when that keeps at least a quarter of the room, otherwise at a
 * word boundary followed by "…".
 */
export function truncate(text: string, max = MAX_SUMMARY_LENGTH): string {
  if (text.length <= max) return text
  const head = text.slice(0, max)
  const sentenceEnd = Math.max(head.lastIndexOf(". "), head.lastIndexOf("? "), head.lastIndexOf("! "))
  if (sentenceEnd >= max / 4) return head.slice(0, sentenceEnd + 1)
  const space = head.lastIndexOf(" ", max - 1)
  const cut = (space > 0 ? head.slice(0, space) : head.slice(0, max - 1)).replace(/[\s,;:.\-(]+$/, "")
  return `${cut}…`
}
