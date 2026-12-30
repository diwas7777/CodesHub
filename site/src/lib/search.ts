import type { LogoTile } from "@/languages"

/** Shape of `/search-index.json` and the palette's ranking, shared by the endpoint and the command palette. */
export interface SearchLanguage {
  name: string
  slug: string
  /** URL of the language's logo. */
  logo: string
  logoTile: LogoTile
  count: number
}

export interface SearchTopic {
  name: string
  slug: string
  count: number
}

export interface SearchEntry {
  title: string
  path: string
  url: string
  kind: "snippet" | "project"
  language: string
  /** Topic slug. */
  topic: string
  /** File paths inside a project, so searching for a file name finds its project. */
  files?: string[]
}

export interface SearchIndex {
  languages: SearchLanguage[]
  topics: SearchTopic[]
  entries: SearchEntry[]
}

/**
 * Every search term must appear in the entry (title, language, topic,
 * path or project file names). Matches at the start of the title, then at word
 * starts, rank highest. Stricter than cmdk's default fuzzy matching,
 * which finds "sort" in "amstrong".
 */
export function scoreEntry(value: string, search: string, keywords: string[] = []): number {
  const terms = search.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return 1
  const title = (keywords[0] ?? value).toLowerCase()
  const haystack = [value, ...keywords].join(" ").toLowerCase()
  let score = 0
  for (const term of terms) {
    if (!haystack.includes(term)) return 0
    const index = title.indexOf(term)
    if (index === 0) score += 4
    else if (index > 0 && /[^a-z0-9]/.test(title[index - 1])) score += 3
    else if (index > 0) score += 2
    else score += 1
  }
  return score / (terms.length * 4)
}
