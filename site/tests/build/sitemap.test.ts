/**
 * Checks the sitemap in the production build. Run `pnpm build` first,
 * then `pnpm test:build`.
 */
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

const DIST = new URL("../../dist/", import.meta.url)
const SITE = "https://codeshub.diwas.info.np/"

function read(path: string): string {
  return readFileSync(new URL(path, DIST), "utf8")
}

const urls = [...read("sitemap-0.xml").matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => ({
  loc: /<loc>([^<]+)<\/loc>/.exec(match[1])![1],
  lastmod: /<lastmod>([^<]+)<\/lastmod>/.exec(match[1])?.[1],
}))

test("snippet and project pages have the git date of their last change as lastmod", () => {
  const stats = JSON.parse(read("stats.json")) as Record<string, number>
  const entries = urls.filter((url) => url.loc.slice(SITE.length).split("/").filter(Boolean).length === 3)
  assert.equal(entries.length, stats.snippets + stats.projects)
  for (const { loc, lastmod } of entries) {
    assert.match(lastmod ?? "", /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, `${loc} has no lastmod`)
    const html = read(`.${new URL(loc).pathname}index.html`)
    // The same date the page shows and gives in its structured data.
    assert.ok(html.includes(`<meta property="article:modified_time" content="${lastmod}">`), loc)
    assert.ok(html.includes(`"dateModified":"${lastmod}"`), loc)
    assert.ok(html.includes(`<time datetime="${lastmod}">`), loc)
  }
})

test("listing pages have no lastmod", () => {
  const listings = urls.filter((url) => url.loc.slice(SITE.length).split("/").filter(Boolean).length < 3)
  assert.ok(listings.length > 50)
  for (const { loc, lastmod } of listings) assert.equal(lastmod, undefined, loc)
})
