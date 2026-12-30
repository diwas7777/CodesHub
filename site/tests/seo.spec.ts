import { expect, test, type Locator, type Page } from "@playwright/test"

test("stats.json is served and matches the home page", async ({ page, request }) => {
  const response = await request.get("/stats.json")
  expect(response.ok()).toBe(true)
  expect(response.headers()["content-type"]).toContain("application/json")
  const stats = (await response.json()) as Record<string, number>
  expect(Object.keys(stats).sort()).toEqual(["contributors", "languages", "projects", "snippets", "topics"])
  expect(stats.contributors).toBeGreaterThan(100)

  await page.goto("/")
  const glance = page.getByRole("region", { name: "Repository at a glance" })
  for (const [label, key] of [
    ["Languages", "languages"],
    ["Snippets", "snippets"],
    ["Projects", "projects"],
    ["Contributors", "contributors"],
  ]) {
    await expect(glance.locator("dt", { hasText: label }).locator("xpath=following-sibling::dd")).toHaveText(
      stats[key].toLocaleString("en-US")
    )
  }
  await expect(page.getByText(`grouped into ${stats.topics} topics`)).toBeVisible()
  await expect(page.getByRole("link", { name: /Open source/ })).toContainText(
    `${stats.contributors} contributors`
  )
})

test.describe("descriptions", () => {
  test("a snippet with a top comment shows it and uses it as its description", async ({ page }) => {
    await page.goto("/python/math/matrix-py/")
    const summary = page.getByTestId("snippet-summary")
    await expect(summary).toHaveText("Efficient matrix calculator until 8 x 8 matrices.")
    const description = await page.locator('meta[name="description"]').getAttribute("content")
    expect(description).toMatch(/^Efficient matrix calculator until 8 x 8 matrices\. A Python snippet with/)
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", description!)
    await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute("content", description!)
  })

  test("a snippet without one keeps the generated description", async ({ page }) => {
    await page.goto("/c/basics/addition-c/")
    await expect(page.getByTestId("snippet-summary")).toHaveCount(0)
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      /^Addition is a C snippet with \d+ lines in the Basics topic\./
    )
  })

  test("language and topic pages describe their contents with counts", async ({ page }) => {
    const pages: [string, RegExp][] = [
      ["/python/", /^\d+ Python snippets( and \d+ projects?)? in \d+ topics: .+ \(\d+\)/],
      ["/python/sorting/", /^\d+ snippets about sorting in Python: .*Merge Sort/],
      ["/topics/sorting/", /^\d+ snippets in \d+ languages: .*Python \(\d+\).*\. Sorting algorithms/],
      ["/topics/", /^\d+ topics with \d+ snippets and \d+ projects in \d+ languages: Basics \(\d+\)/],
    ]
    for (const [path, expected] of pages) {
      await page.goto(path)
      await expect(page.locator('meta[name="description"]'), path).toHaveAttribute("content", expected)
    }
  })
})

type Node = Record<string, unknown> & { "@type": string }

/** Every node in the page's JSON-LD graphs. */
async function structuredData(page: Page): Promise<Node[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents()
  return blocks.flatMap((text) => {
    const document = JSON.parse(text) as { "@context": string; "@graph": Node[] }
    expect(document["@context"]).toBe("https://schema.org")
    return document["@graph"]
  })
}

const SITE = "https://codeshub.diwas.info.np"

test.describe("structured data", () => {
  test("every page names the site and its publisher", async ({ page }) => {
    await page.goto("/")
    const nodes = await structuredData(page)
    expect(nodes.map((node) => node["@type"])).toEqual(["WebSite", "Organization"])
    expect(nodes[0]).toMatchObject({ name: "CodesHub", url: `${SITE}/` })
    expect(nodes[1]).toMatchObject({
      name: "CodesHub",
      logo: { url: `${SITE}/icon-512.png` },
      sameAs: ["https://github.com/diwas7777/CodesHub"],
    })
  })

  test("listing pages have a CollectionPage and breadcrumbs that match the page", async ({ page }) => {
    const cases: [string, string, string[], (page: Page) => Locator][] = [
      [
        "/python/",
        "Python snippets",
        ["Home", "Python"],
        (page) => page.getByTestId("entry-list").getByRole("link"),
      ],
      [
        "/python/sorting/",
        "Sorting in Python",
        ["Home", "Python", "Sorting"],
        (page) => page.getByRole("list", { name: "Sorting in Python" }).getByRole("link"),
      ],
      ["/topics/", "Topics", ["Home", "Topics"], (page) => page.getByTestId("topic-list").getByRole("link")],
      [
        "/topics/sorting/",
        "Sorting",
        ["Home", "Topics", "Sorting"],
        (page) => page.locator("section[data-language] li > a"),
      ],
    ]
    for (const [path, name, trail, entryLinks] of cases) {
      await page.goto(path)
      const nodes = await structuredData(page)
      const collection = nodes.find((node) => node["@type"] === "CollectionPage")
      expect(collection, path).toMatchObject({ name, url: `${SITE}${path}` })
      const list = collection!.mainEntity as { numberOfItems: number; itemListElement: { url: string }[] }
      expect(list.numberOfItems).toBe(list.itemListElement.length)
      // The list holds the same links, in the same order, as the page.
      const links = entryLinks(page)
      const hrefs = await links.evaluateAll((anchors) => anchors.map((a) => a.getAttribute("href")))
      expect(list.itemListElement.map((item) => item.url)).toEqual(hrefs.map((href) => `${SITE}${href}`))

      const breadcrumb = nodes.find((node) => node["@type"] === "BreadcrumbList")
      const items = breadcrumb!.itemListElement as { name: string; position: number }[]
      expect(items.map((item) => item.name)).toEqual(trail)
      await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("listitem")).toHaveText(
        trail
      )
    }
  })

  test("a snippet page describes its code", async ({ page }) => {
    await page.goto("/python/math/matrix-py/")
    const nodes = await structuredData(page)
    const code = nodes.find((node) => node["@type"] === "SoftwareSourceCode")
    expect(code).toMatchObject({
      name: "Matrix",
      description: "Efficient matrix calculator until 8 x 8 matrices.",
      programmingLanguage: "Python",
      codeRepository: "https://github.com/diwas7777/CodesHub",
      url: `${SITE}/python/math/matrix-py/`,
      codeSampleType: "code snippet",
      license: "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html",
    })
    expect(code!.dateModified).toBe(await page.locator("dd time").getAttribute("datetime"))
    const authors = (code!.author as { "@type": string; name: string }[]).map((author) => author.name)
    expect(authors.length).toBeGreaterThan(0)
    const contributors = page
      .locator("dt", { hasText: /^Contributors?$/ })
      .locator("xpath=following-sibling::dd")
    for (const author of authors) await expect(contributors).toContainText(author)
    expect(code!.isPartOf).toContainEqual(expect.objectContaining({ url: `${SITE}/python/math/` }))
    const breadcrumb = nodes.find((node) => node["@type"] === "BreadcrumbList")
    expect((breadcrumb!.itemListElement as { item: string }[]).at(-1)!.item).toBe(
      `${SITE}/python/math/matrix-py/`
    )
  })

  test("a project page is a full solution", async ({ page }) => {
    await page.goto("/javascript/apps/calculator/")
    const code = (await structuredData(page)).find((node) => node["@type"] === "SoftwareSourceCode")
    expect(code).toMatchObject({
      name: "Calculator",
      programmingLanguage: "JavaScript",
      codeSampleType: "full solution",
      url: `${SITE}/javascript/apps/calculator/`,
    })
  })
})

interface SearchIndex {
  languages: { slug: string }[]
  topics: { slug: string }[]
  entries: { url: string; path: string; kind: "snippet" | "project" }[]
}

test.describe("llms.txt", () => {
  test("lists every topic, language, snippet and project page once", async ({ request }) => {
    const response = await request.get("/llms.txt")
    expect(response.ok()).toBe(true)
    expect(response.headers()["content-type"]).toContain("text/plain")
    const text = await response.text()
    expect(text).toMatch(
      /^# CodesHub\n\n> \d+ code snippets and \d+ small projects in \d+ programming languages/
    )
    expect(text).toContain("\n## How the site is organized\n")

    const index = (await (await request.get("/search-index.json")).json()) as SearchIndex
    const linked = [...text.matchAll(/^- \[.+?\]\((\S+?)\)/gm)].map((match) => match[1])
    const expected = [
      `${SITE}/llms-full.txt`,
      ...index.topics.map((topic) => `${SITE}/topics/${topic.slug}/`),
      ...index.languages.map((language) => `${SITE}/${language.slug}/`),
      ...index.entries.map((entry) => `${SITE}${entry.url}`),
    ]
    expect(linked.sort()).toEqual(expected.sort())

    // Snippets with a summary use it.
    expect(text).toMatch(
      /^- \[Matrix\]\(https:\/\/codeshub\.diwas\.info\.np\/python\/math\/matrix-py\/\): Snippet in Math, \d+ lines\. Efficient matrix calculator until 8 x 8 matrices\.$/m
    )
    expect(text).toMatch(
      /^- \[Calculator\]\(\S+\/javascript\/apps\/calculator\/\): Project in Apps and utilities, \d+ files\.$/m
    )
  })

  test("llms-full.txt has the source of the snippets under their paths", async ({ request }) => {
    const response = await request.get("/llms-full.txt")
    expect(response.ok()).toBe(true)
    const text = await response.text()
    expect(text).toMatch(/^# CodesHub: the source of every snippet\n/)
    const index = (await (await request.get("/search-index.json")).json()) as SearchIndex
    const snippets = new Set(
      index.entries.filter((entry) => entry.kind === "snippet").map((entry) => entry.path)
    )
    const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])
    expect(headings.length).toBeGreaterThan(200)
    for (const heading of headings) expect(snippets.has(heading), heading).toBe(true)
    const matrix = text.slice(text.indexOf("\n## python/math/matrix.py\n"))
    expect(matrix).toMatch(
      /^\n## python\/math\/matrix\.py\n\n.+\n\nEfficient matrix calculator.*\n\n```python\n# {2}Efficient/
    )
  })

  test("robots.txt and the footer link to it", async ({ page, request }) => {
    const robots = await (await request.get("/robots.txt")).text()
    expect(robots).toMatch(/^# .*https:\/\/codeshub\.diwas\.info\.np\/llms\.txt$/m)
    await page.goto("/")
    await expect(
      page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "llms.txt" })
    ).toHaveAttribute("href", "/llms.txt")
  })
})

test("the sitemap gives snippet and project pages a lastmod from git", async ({ page, request }) => {
  const sitemap = await (await request.get("/sitemap-0.xml")).text()
  const entry = (path: string) =>
    new RegExp(`<url><loc>${SITE}${path}</loc>(?:<lastmod>([^<]+)</lastmod>)?</url>`)
  await page.goto("/python/math/matrix-py/")
  const modified = await page.locator('meta[property="article:modified_time"]').getAttribute("content")
  expect(modified).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(entry("/python/math/matrix-py/").exec(sitemap)?.[1]).toBe(modified)
  expect(entry("/javascript/apps/calculator/").exec(sitemap)?.[1]).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(entry("/python/math/").exec(sitemap)).not.toBeNull()
  expect(entry("/python/math/").exec(sitemap)?.[1]).toBeUndefined()
})
