import { expect, test } from "@playwright/test"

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
