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
