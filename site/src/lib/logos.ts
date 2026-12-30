import type { Language } from "@/languages"

const RAW = import.meta.glob<string>("../assets/languages/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
})
const URLS = import.meta.glob<string>("../assets/languages/*.svg", {
  query: "?url&no-inline",
  import: "default",
  eager: true,
})

function lookup(files: Record<string, string>, language: Language): string {
  const file = files[`../assets/languages/${language.logo}.svg`]
  if (file === undefined) {
    throw new Error(`src/assets/languages/${language.logo}.svg is missing (logo of ${language.name})`)
  }
  return file
}

/** Source of a language's logo, for inlining at build time. */
export function logoSource(language: Language): string {
  return lookup(RAW, language)
}

/** Public URL of a language's logo, for islands that render it as an image. */
export function logoUrl(language: Language): string {
  return lookup(URLS, language)
}
