import AxeBuilder from "@axe-core/playwright"
import { expect, type Page } from "@playwright/test"

/** Fails on any serious or critical axe violation (WCAG 2.x A/AA rules). */
export async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze()
  const blocking = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical"
  )
  const summary = blocking.map(
    (violation) =>
      `${violation.impact}: ${violation.id} — ${violation.help}\n` +
      violation.nodes
        .slice(0, 5)
        .map((node) => `    ${node.target.join(" ")}`)
        .join("\n")
  )
  expect(summary, summary.join("\n")).toEqual([])
}

/** Waits until the named React island has hydrated (Astro drops `ssr` once it has). */
export async function waitForIsland(page: Page, component: string) {
  await page
    .locator(`astro-island[component-url*="${component}"]:not([ssr])`)
    .first()
    .waitFor({ state: "attached" })
}

export async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((value) => localStorage.setItem("theme", value), theme)
}

/** Ids that appear more than once on the page, such as gradients in repeated logos. */
export async function duplicateIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = new Set<string>()
    const duplicates = new Set<string>()
    for (const element of document.querySelectorAll("[id]")) {
      if (seen.has(element.id)) duplicates.add(element.id)
      seen.add(element.id)
    }
    return [...duplicates]
  })
}
