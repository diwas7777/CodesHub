import type { APIRoute } from "astro"

import { countSummary, entryDetail, getContent, type Entry } from "@/lib/content"
import { plural } from "@/lib/format"
import { linkLine } from "@/lib/llms"
import { REPO } from "@/lib/repo"
import { SITE, absoluteUrl } from "@/lib/site"

/** One line per snippet or project: its topic, size and summary. */
function entryNotes(entry: Entry): string {
  const kind = entry.kind === "project" ? "Project" : "Snippet"
  const summary = entry.kind === "snippet" ? entry.summary : undefined
  return [`${kind} in ${entry.topic.name}, ${entryDetail(entry)}.`, summary].filter(Boolean).join(" ")
}

/**
 * A Markdown index of the site for language models, following the
 * llms.txt convention (https://llmstxt.org): what CodesHub is, how its
 * URLs are organized, then every topic, language, snippet and project
 * page as one link each.
 */
export const GET: APIRoute = () => {
  const { groups, topics, stats } = getContent()
  const lines = [
    `# ${SITE.name}`,
    "",
    `> ${plural(stats.snippets, "code snippet")} and ${plural(stats.projects, "small project")} in ${stats.languages} programming languages, grouped into ${stats.topics} topics. Learners wrote them and added them through pull requests to ${REPO.url}. The code is licensed under GPL-2.0.`,
    "",
    "## How the site is organized",
    "",
    `- \`${SITE.url}/<language>/\` lists a language's snippets and projects, grouped by topic.`,
    `- \`${SITE.url}/<language>/<topic>/\` lists one topic in one language.`,
    `- \`${SITE.url}/topics/<topic>/\` lists one topic in every language.`,
    `- \`${SITE.url}/<language>/<topic>/<name>/\` shows one snippet or project: the highlighted source, its size, when it last changed, who wrote it, and links to the file on GitHub.`,
    "- A snippet is one file. A project is a folder with several files.",
    `- Raw files are at \`https://raw.githubusercontent.com/${REPO.owner}/${REPO.name}/${REPO.branch}/<path>\`, where \`<path>\` is the repository path each page shows, such as \`python/sorting/merge_sort.py\`.`,
    linkLine("llms-full.txt", absoluteUrl("/llms-full.txt"), "the source of every snippet in one file."),
    "",
    "## Topics",
    "",
    ...topics.map(({ topic, languages, snippetCount, projectCount }) =>
      linkLine(
        topic.name,
        absoluteUrl(`/topics/${topic.slug}/`),
        `${countSummary({ snippetCount, projectCount })} in ${plural(languages.length, "language")}. ${topic.description}`
      )
    ),
    "",
    "## Languages",
    "",
    ...groups.map((group) =>
      linkLine(
        group.language.name,
        absoluteUrl(`/${group.language.slug}/`),
        `${countSummary(group)} in ${plural(group.sections.length, "topic")}.`
      )
    ),
    ...groups.flatMap(({ language, entries }) => [
      "",
      `## ${language.name}`,
      "",
      ...entries.map((entry) => linkLine(entry.title, absoluteUrl(entry.url), entryNotes(entry))),
    ]),
    "",
  ]
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
