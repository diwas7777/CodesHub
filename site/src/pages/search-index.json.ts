import type { APIRoute } from "astro"

import { readableForeground } from "@/languages"
import { getContent } from "@/lib/content"
import type { SearchIndex } from "@/lib/search"

export const GET: APIRoute = () => {
  const { groups, topics } = getContent()
  const index: SearchIndex = {
    languages: groups.map(({ language, entries }) => ({
      name: language.name,
      slug: language.slug,
      label: language.label,
      color: language.color,
      foreground: readableForeground(language.color),
      count: entries.length,
    })),
    topics: topics.map(({ topic, entries }) => ({
      name: topic.name,
      slug: topic.slug,
      count: entries.length,
    })),
    entries: groups.flatMap(({ language, entries }) =>
      entries.map((entry) => ({
        title: entry.title,
        path: entry.path,
        url: entry.url,
        kind: entry.kind,
        language: language.slug,
        topic: entry.topic.slug,
        ...(entry.kind === "project" ? { files: entry.files.map((file) => file.relativePath) } : {}),
      }))
    ),
  }
  return new Response(JSON.stringify(index), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  })
}
