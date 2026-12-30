export interface InlineSvg {
  viewBox: string
  /** Markup inside the root `<svg>`, with every id prefixed. */
  body: string
}

/**
 * Splits a trusted SVG file into its `viewBox` and inner markup, so a
 * component can render its own `<svg>` around it. Every `id`, and every
 * `url(#…)` and `href="#…"` reference to one, gets `prefix`, so several
 * copies of the same file can share a page without their gradients or
 * clip paths colliding.
 */
export function inlineSvg(source: string, prefix: string): InlineSvg {
  const match = /^\s*<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(source)
  if (!match) throw new Error("Not an SVG document")
  const viewBox = /\sviewBox="([^"]+)"/.exec(match[1])?.[1]
  if (!viewBox) throw new Error("The SVG has no viewBox")
  const body = match[2]
    .replace(/(\s)id="([^"]+)"/g, (_, space: string, id: string) => `${space}id="${prefix}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id: string) => `url(#${prefix}${id})`)
    .replace(
      /(\s(?:xlink:)?href)="#([^"]+)"/g,
      (_, attribute: string, id: string) => `${attribute}="#${prefix}${id}"`
    )
  return { viewBox, body }
}
