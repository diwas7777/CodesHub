import type { APIRoute } from "astro"

import { getContent } from "@/lib/content"
import { plural } from "@/lib/format"
import { codeBlock } from "@/lib/llms"
import { SITE, absoluteUrl } from "@/lib/site"

/**
 * The source of every snippet in one Markdown file, each under a heading
 * with its repository path. Projects are left out: they are folders of
 * files, and `/llms.txt` links to their pages.
 */
export const GET: APIRoute = () => {
  const snippets = getContent().entries.filter((entry) => entry.kind === "snippet")
  const shown = snippets.filter((snippet) => snippet.file.code !== undefined)
  const lines = [
    `# ${SITE.name}: the source of every snippet`,
    "",
    `> ${plural(shown.length, "snippet")}, each under a heading with its path in the repository. Projects are not included. ${absoluteUrl("/llms.txt")} lists every page. The code is licensed under GPL-2.0.`,
  ]
  for (const snippet of shown) {
    lines.push(
      "",
      `## ${snippet.path}`,
      "",
      `The page for this ${snippet.language.name} snippet in the ${snippet.topic.name} topic is ${absoluteUrl(snippet.url)}.`,
      ...(snippet.summary ? ["", snippet.summary] : []),
      "",
      codeBlock(snippet.file.code!, snippet.file.grammar === "text" ? "" : snippet.file.grammar)
    )
  }
  lines.push("")
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
