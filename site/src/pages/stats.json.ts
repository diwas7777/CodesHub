import type { APIRoute } from "astro"

import { getContent } from "@/lib/content"

/**
 * The home page's counts as JSON. The README's contributor badge reads
 * `contributors` from here through shields.io, so the count leaves out
 * bots the same way the home page does.
 */
export const GET: APIRoute = () => {
  const { languages, topics, snippets, projects, contributors } = getContent().stats
  return new Response(
    `${JSON.stringify({ languages, topics, snippets, projects, contributors }, null, 2)}\n`,
    {
      headers: { "Content-Type": "application/json; charset=utf-8" },
    }
  )
}
