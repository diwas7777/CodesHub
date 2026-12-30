/**
 * Build-time syntax highlighting with Shiki. Output carries both the
 * light and dark colours as CSS variables (`--shiki-light`,
 * `--shiki-dark`); `global.css` picks one based on the theme, so no
 * highlighter runs in the browser.
 *
 * Shiki escapes the source text it tokenises, which is why its output
 * is the only HTML the site injects with `set:html`.
 */
import { createHighlighter, type BundledLanguage, type Highlighter, type ShikiTransformer } from "shiki"

import { COMMON_EXTENSIONS, LANGUAGES, type HighlightLanguage } from "@/languages"

const THEMES = { light: "github-light-default", dark: "github-dark-default" } as const

let highlighter: Promise<Highlighter> | undefined

function getHighlighter(): Promise<Highlighter> {
  const grammars = new Set<BundledLanguage>()
  for (const grammar of [
    ...LANGUAGES.flatMap((language) => [language.fallback, ...Object.values(language.extensions)]),
    ...Object.values(COMMON_EXTENSIONS),
  ]) {
    if (grammar !== "text") grammars.add(grammar)
  }
  highlighter ??= createHighlighter({ themes: Object.values(THEMES), langs: [...grammars] })
  return highlighter
}

const lineNumbers: ShikiTransformer = {
  name: "codeshub:line-numbers",
  pre(node) {
    const lines = this.lines.length
    node.properties["data-line-numbers"] = ""
    node.properties.style = `${String(node.properties.style ?? "")};--line-digits:${String(lines).length}`
  },
}

/** Highlights `code` and returns Shiki's HTML (`<pre class="shiki">…`). */
export async function highlight(code: string, grammar: HighlightLanguage): Promise<string> {
  const shiki = await getHighlighter()
  return shiki.codeToHtml(code, {
    lang: grammar,
    themes: THEMES,
    defaultColor: false,
    transformers: [lineNumbers],
  })
}
