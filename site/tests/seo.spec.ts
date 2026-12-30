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
