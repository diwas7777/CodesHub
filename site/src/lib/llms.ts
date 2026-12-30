/**
 * Markdown helpers for `/llms.txt` and `/llms-full.txt`, which follow the
 * llms.txt convention (https://llmstxt.org). Pure functions with no
 * runtime imports, so they can be unit-tested with `node --test` (see
 * `llms.test.ts`).
 */

/** Text for inside `[...]` of a Markdown link, with brackets and backslashes escaped. */
export function linkText(text: string): string {
  return text.replace(/[\\[\]]/g, "\\$&")
}

/** One list item of an llms.txt section: `- [name](url): notes`. */
export function linkLine(name: string, url: string, notes?: string): string {
  const line = `- [${linkText(name)}](${url})`
  return notes ? `${line}: ${notes.replace(/\s+/g, " ").trim()}` : line
}

/**
 * A fenced code block that the code itself cannot close: the fence is
 * one backtick longer than the longest run of backticks in the code.
 */
export function codeBlock(code: string, language = ""): string {
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length))
  const fence = "`".repeat(Math.max(3, longest + 1))
  return `${fence}${language}\n${code}\n${fence}`
}
