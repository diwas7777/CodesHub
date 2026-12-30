export const SITE = {
  name: "CodesHub",
  url: "https://codeshub.diwas.info.np",
  description:
    "Code snippets and small projects in C, C++, Java, Python, JavaScript and other languages, grouped by topic. Learners wrote them and added them through pull requests.",
  /** Square logo for structured data. */
  logo: "https://codeshub.diwas.info.np/icon-512.png",
} as const

/** `"/python/"` → `"https://codeshub.diwas.info.np/python/"`. */
export function absoluteUrl(path: string): string {
  return new URL(path, SITE.url).href
}
