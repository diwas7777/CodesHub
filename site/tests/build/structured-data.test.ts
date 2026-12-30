/**
 * Checks the JSON-LD in every page of the production build. Run
 * `pnpm build` first, then `pnpm test:build`.
 */
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url))
const SITE = "https://codeshub.diwas.info.np/"
const REPO = "https://github.com/diwas7777/CodesHub"
const GPL = "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html"

type Node = Record<string, unknown> & { "@type"?: string; "@id"?: string }

/** Properties each type may use. Anything else is a typo or not schema.org. */
const PROPERTIES: Record<string, string[]> = {
  WebSite: ["@id", "name", "url", "description", "inLanguage", "publisher"],
  Organization: ["@id", "name", "url", "logo", "sameAs"],
  ImageObject: ["url", "width", "height"],
  BreadcrumbList: ["itemListElement"],
  ListItem: ["position", "name", "item", "url"],
  CollectionPage: ["@id", "url", "name", "description", "isPartOf", "mainEntity"],
  ItemList: ["numberOfItems", "itemListElement"],
  SoftwareSourceCode: [
    "@id",
    "name",
    "description",
    "programmingLanguage",
    "codeRepository",
    "url",
    "codeSampleType",
    "license",
    "dateCreated",
    "dateModified",
    "author",
    "isPartOf",
  ],
  Person: ["name"],
}

interface Page {
  /** Site path, such as `/python/sorting/`. */
  path: string
  url: string
  html: string
  /** Every node in the page's JSON-LD graphs, top level only. */
  nodes: Node[]
}

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === "_astro" ? [] : htmlFiles(full)
    return entry.name.endsWith(".html") ? [full] : []
  })
}

function loadPages(): Page[] {
  if (!existsSync(DIST)) throw new Error(`${DIST} does not exist. Run \`pnpm build\` first.`)
  return htmlFiles(DIST).map((file) => {
    const relative = path.relative(DIST, file).split(path.sep).join("/")
    const sitePath = `/${relative.replace(/(^|\/)index\.html$/, "$1")}`
    const html = readFileSync(file, "utf8")
    const nodes: Node[] = []
    for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      assert.ok(!match[1].includes("<"), `${sitePath}: JSON-LD contains an unescaped <`)
      const document = JSON.parse(match[1]) as Node
      assert.equal(document["@context"], "https://schema.org", `${sitePath}: wrong @context`)
      assert.deepEqual(Object.keys(document).sort(), ["@context", "@graph"], `${sitePath}: unexpected keys`)
      assert.ok(Array.isArray(document["@graph"]), `${sitePath}: @graph is not an array`)
      nodes.push(...(document["@graph"] as Node[]))
    }
    return { path: sitePath, url: new URL(sitePath, SITE).href, html, nodes }
  })
}

const pages = loadPages()
const builtUrls = new Set(pages.map((page) => page.url))

function ofType(page: Page, type: string): Node[] {
  return page.nodes.filter((node) => node["@type"] === type)
}

function only(page: Page, type: string): Node {
  const found = ofType(page, type)
  assert.equal(found.length, 1, `${page.path}: expected one ${type}, found ${found.length}`)
  return found[0]
}

/** Checks types and property names recursively. A bare `{ "@id": ... }` is a reference. */
function checkNode(node: unknown, where: string): void {
  if (Array.isArray(node)) return node.forEach((item) => checkNode(item, where))
  if (node === null || typeof node !== "object") return
  const object = node as Node
  const keys = Object.keys(object)
  if (keys.length === 1 && keys[0] === "@id") return
  const type = object["@type"]
  assert.ok(typeof type === "string" && type in PROPERTIES, `${where}: unknown @type ${String(type)}`)
  for (const key of keys) {
    if (key === "@type") continue
    assert.ok(PROPERTIES[type].includes(key), `${where}: ${type} has an unexpected property "${key}"`)
    checkNode(object[key], `${where} > ${type}.${key}`)
  }
}

function assertSiteUrl(value: unknown, where: string): void {
  assert.ok(
    typeof value === "string" && value.startsWith(SITE),
    `${where}: ${String(value)} is not a site URL`
  )
}

function decode(text: string): string {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim()
}

test("the build has pages to check", () => {
  assert.ok(pages.length > 300, `only ${pages.length} pages`)
})

test("every JSON-LD node uses known schema.org types and properties", () => {
  for (const page of pages) {
    assert.ok(page.nodes.length > 0, `${page.path}: no JSON-LD`)
    for (const node of page.nodes) checkNode(node, page.path)
  }
})

test("every page has the WebSite and its Organization publisher", () => {
  for (const page of pages) {
    const website = only(page, "WebSite")
    const organization = only(page, "Organization")
    assert.equal(website.name, "CodesHub")
    assert.equal(website.url, SITE)
    assert.deepEqual(website.publisher, { "@id": organization["@id"] })
    assert.equal(organization.name, "CodesHub")
    assert.equal(organization.url, SITE)
    assert.equal((organization.logo as Node).url, `${SITE}icon-512.png`)
    assert.deepEqual(organization.sameAs, [REPO])
  }
})

test("breadcrumb structured data matches the visible breadcrumb", () => {
  let checked = 0
  for (const page of pages) {
    const nav = /<nav aria-label="Breadcrumb">([\s\S]*?)<\/nav>/.exec(page.html)?.[1]
    const lists = ofType(page, "BreadcrumbList")
    if (!nav) {
      assert.equal(lists.length, 0, `${page.path}: BreadcrumbList without a visible breadcrumb`)
      continue
    }
    const visible = [...nav.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((match) => ({
      label: decode(match[1]),
      href: /<a href="([^"]+)"/.exec(match[1])?.[1],
    }))
    const items = only(page, "BreadcrumbList").itemListElement as Node[]
    assert.deepEqual(
      items.map((item) => item.name),
      visible.map((crumb) => crumb.label),
      page.path
    )
    items.forEach((item, index) => {
      assert.equal(item["@type"], "ListItem")
      assert.equal(item.position, index + 1, page.path)
      const href = visible[index].href
      assert.equal(item.item, href ? new URL(href, SITE).href : page.url, page.path)
    })
    assert.equal(items.at(-1)!.item, page.url, `${page.path}: the last crumb is not the page`)
    checked++
  }
  assert.ok(checked > 300, `only ${checked} pages have breadcrumbs`)
})

test("snippet and project pages describe their code", () => {
  const stats = JSON.parse(readFileSync(path.join(DIST, "stats.json"), "utf8")) as Record<string, number>
  const entryPages = pages.filter((page) => page.path.split("/").filter(Boolean).length === 3)
  assert.equal(entryPages.length, stats.snippets + stats.projects)
  const sampleTypes = { "code snippet": 0, "full solution": 0 }
  for (const page of entryPages) {
    const code = only(page, "SoftwareSourceCode")
    for (const key of ["name", "description", "programmingLanguage"]) {
      assert.ok(typeof code[key] === "string" && code[key] !== "", `${page.path}: no ${key}`)
    }
    assert.equal(code.url, page.url)
    assert.equal(code.codeRepository, REPO)
    assert.equal(code.license, GPL)
    assert.match(String(code.dateModified), /^\d{4}-\d{2}-\d{2}T/, `${page.path}: no dateModified`)

    const type = code.codeSampleType as keyof typeof sampleTypes
    const isProject = page.html.includes(`<span>${String(code.programmingLanguage)} project</span>`)
    assert.equal(type, isProject ? "full solution" : "code snippet", page.path)
    sampleTypes[type]++

    // Authors are the contributors the page names.
    const people = /<dt[^>]*>Contributors?<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/.exec(page.html)?.[1] ?? ""
    for (const author of (code.author as Node[] | undefined) ?? []) {
      assert.equal(author["@type"], "Person")
      assert.ok(
        decode(people).includes(String(author.name)),
        `${page.path}: ${String(author.name)} is not shown`
      )
    }

    const parents = (code.isPartOf as Node[]).map((parent) => parent.url)
    assert.ok(parents.includes(new URL("..", page.url).href), `${page.path}: isPartOf misses its topic page`)
    for (const parent of parents) assert.ok(builtUrls.has(String(parent)), `${page.path}: ${String(parent)}`)
  }
  assert.deepEqual(sampleTypes, { "code snippet": stats.snippets, "full solution": stats.projects })
})

test("language and topic pages list their entries", () => {
  const listing = pages.filter((page) => {
    const depth = page.path.split("/").filter(Boolean).length
    return page.path !== "/" && !page.path.endsWith(".html") && depth <= 2
  })
  assert.ok(listing.length > 50, `only ${listing.length} listing pages`)
  for (const page of listing) {
    const collection = only(page, "CollectionPage")
    assert.equal(collection.url, page.url)
    assert.equal(collection["@id"], page.url)
    assert.ok(typeof collection.name === "string" && collection.name !== "")
    assert.ok(typeof collection.description === "string" && collection.description !== "")
    const list = collection.mainEntity as Node
    assert.equal(list["@type"], "ItemList")
    const items = list.itemListElement as Node[]
    assert.ok(items.length > 0, `${page.path}: empty ItemList`)
    assert.equal(list.numberOfItems, items.length)
    items.forEach((item, index) => {
      assert.equal(item.position, index + 1)
      assert.ok(typeof item.name === "string" && item.name !== "")
      assertSiteUrl(item.url, page.path)
      assert.ok(builtUrls.has(String(item.url)), `${page.path}: ${String(item.url)} is not a page`)
    })
  }
})
