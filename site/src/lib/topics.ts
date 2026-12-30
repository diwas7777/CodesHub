/**
 * Topics and where a file belongs. Pure functions with no runtime
 * imports, so they can be unit-tested with `node --test` (see
 * `topics.test.ts`).
 *
 * The topic list lives in `.github/topics.json` at the repository root.
 * The PR checker reads the same file.
 */

export interface Topic {
  /** Folder name inside a language folder and URL segment, e.g. `data-structures`. */
  slug: string
  /** Display name, e.g. "Data structures". */
  name: string
  /** One sentence about what goes in the topic. */
  description: string
}

/**
 * Files that are not inside a known topic folder: directly in a language
 * folder, or in a folder that `topics.json` doesn't list. The PR checker
 * rejects new files like that, so this topic is normally empty.
 */
export const OTHER_TOPIC: Topic = {
  slug: "other",
  name: "Other",
  description: "Files that are not in a topic folder yet.",
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Parses and validates `topics.json`. Throws an error that names the problem. */
export function parseTopics(json: string, source = ".github/topics.json"): Topic[] {
  const fail = (message: string): never => {
    throw new Error(`[codeshub] ${source}: ${message}`)
  }
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch (error) {
    fail(`not valid JSON (${(error as Error).message})`)
  }
  if (!Array.isArray(data) || data.length === 0) fail("expected a non-empty array of topics")
  const topics: Topic[] = []
  const seen = new Set<string>()
  for (const [index, item] of (data as unknown[]).entries()) {
    const where = `topic ${index + 1}`
    if (typeof item !== "object" || item === null) fail(`${where} is not an object`)
    const { slug, name, description } = item as Record<string, unknown>
    if (typeof slug !== "string" || !SLUG.test(slug)) {
      fail(`${where} needs a "slug" of lowercase letters, digits and single hyphens`)
    }
    if (slug === OTHER_TOPIC.slug) fail(`"${OTHER_TOPIC.slug}" is reserved for files outside topic folders`)
    if (seen.has(slug as string)) fail(`the slug "${slug}" appears twice`)
    if (typeof name !== "string" || !name.trim()) fail(`${where} ("${slug}") needs a "name"`)
    if (typeof description !== "string" || !description.trim()) {
      fail(`${where} ("${slug}") needs a "description"`)
    }
    seen.add(slug as string)
    topics.push({
      slug: slug as string,
      name: (name as string).trim(),
      description: (description as string).trim(),
    })
  }
  return topics
}

/** Where a file inside a language folder belongs. */
export type Placement =
  | { kind: "snippet"; topic: string; name: string }
  | {
      kind: "project"
      topic: string
      /** Path segments of the project folder below the language folder. */
      folder: string[]
      /** Path of the file inside the project folder. */
      relativePath: string
    }

/**
 * Places a file, given its path segments below the language folder:
 *
 * - `<topic>/<file>` is a snippet in that topic;
 * - `<topic>/<folder>/…` belongs to the project `<folder>` in that topic;
 * - anything else falls back to the "other" topic with the old rules: a
 *   file directly in the language folder is a snippet, and each other
 *   folder is a project.
 */
export function placeFile(segments: readonly string[], topics: ReadonlySet<string>): Placement {
  if (segments.length === 0) throw new Error("[codeshub] placeFile needs at least one path segment")
  const [first, ...rest] = segments
  if (rest.length === 0) return { kind: "snippet", topic: OTHER_TOPIC.slug, name: first }
  if (!topics.has(first)) {
    return { kind: "project", topic: OTHER_TOPIC.slug, folder: [first], relativePath: rest.join("/") }
  }
  if (rest.length === 1) return { kind: "snippet", topic: first, name: rest[0] }
  return { kind: "project", topic: first, folder: [first, rest[0]], relativePath: rest.slice(1).join("/") }
}
