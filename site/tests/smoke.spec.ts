import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"

import { expectAccessible, setTheme, waitForIsland } from "./helpers"

const REPO = "https://github.com/diwas7777/CodesHub"
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url))

/** Regular files git tracks under `dir`, counted the way the site lists them. */
function trackedFileCount(dir: string): number {
  const out = execFileSync("git", ["ls-files", "-s", "-z", "--", dir], { cwd: REPO_ROOT, encoding: "utf8" })
  return out.split("\0").filter((entry) => /^100(644|755) /.test(entry)).length
}

test.describe("home page", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`renders and is accessible (${theme})`, async ({ page }) => {
      await setTheme(page, theme)
      await page.goto("/")
      await expect(page).toHaveTitle(/CodesHub/)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/)

      const languages = page.getByRole("region", { name: "Languages" }).getByRole("link")
      await expect(languages).toHaveCount(11)
      // Non-language folders are never published.
      for (const folder of ["bash", "guide", "postfix", "sieve", "docs"]) {
        await expect(page.locator(`a[href="/${folder}/"]`)).toHaveCount(0)
      }
      await expect(page.getByRole("link", { name: /PHP/ }).first()).toBeVisible()
      await expect(page.getByText("Contributors", { exact: true })).toBeVisible()
      await expect(page.getByRole("link", { name: "Contributing guide" })).toHaveAttribute(
        "href",
        `${REPO}/blob/main/CONTRIBUTING.md`
      )
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://codeshub.diwas.info.np/"
      )
      await expectAccessible(page)
    })
  }

  test("skip link moves focus to the main content", async ({ page }) => {
    await page.goto("/")
    await page.keyboard.press("Tab")
    const skip = page.getByRole("link", { name: "Skip to content" })
    await expect(skip).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/#main$/)
  })
})

test.describe("language page", () => {
  test("lists entries and filters them", async ({ page }) => {
    await page.goto("/python/")
    await expect(page.getByRole("heading", { level: 1, name: "Python" })).toBeVisible()
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Home")

    const list = page.getByTestId("entry-list").getByRole("link")
    const total = await list.count()
    expect(total).toBeGreaterThan(50)

    await waitForIsland(page, "LanguageFilter")
    await page.getByTestId("language-filter").fill("matrix")
    await expect(page.getByRole("status")).toContainText(/Showing \d+ of \d+/)
    expect(await list.count()).toBeLessThan(total)
    await expect(list.first()).toContainText(/matrix/i)

    await page.getByTestId("language-filter").fill("zzzz-no-such-snippet")
    await expect(page.getByText(/No matches for/)).toBeVisible()
    await expectAccessible(page)
  })
})

test.describe("snippet page", () => {
  test("shows highlighted code with working actions", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    await page.goto("/python/matrix-py/")
    await expect(page.getByRole("heading", { level: 1, name: "Matrix" })).toBeVisible()
    await expect(page.locator("pre.shiki")).toBeVisible()
    await expect(page.locator("pre.shiki .line").first()).toBeVisible()

    await expect(page.getByRole("link", { name: "View on GitHub (matrix.py)" })).toHaveAttribute(
      "href",
      `${REPO}/blob/main/Python/matrix.py`
    )
    await expect(page.getByRole("link", { name: "Edit on GitHub (matrix.py)" })).toHaveAttribute(
      "href",
      `${REPO}/edit/main/Python/matrix.py`
    )
    await expect(page.getByRole("link", { name: "Raw (matrix.py)" })).toHaveAttribute(
      "href",
      "https://raw.githubusercontent.com/diwas7777/CodesHub/main/Python/matrix.py"
    )
    await expect(page.getByText("Last updated")).toBeVisible()

    // The copy button hydrates on intent; a click before hydration is replayed.
    await page.getByTestId("copy-button").click()
    await expect(page.getByTestId("copy-button")).toHaveAttribute("data-status", "copied")
    await expect(page.getByRole("tooltip")).toContainText("Copied!")
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied).toContain("class Matrix")
    expect(copied).not.toMatch(/^1\s/)
    await expectAccessible(page)
  })

  test("handles odd names and extensionless files", async ({ page }) => {
    await page.goto("/cpp/radix-sort-cpp/")
    await expect(page.getByRole("link", { name: "View on GitHub (Radix_sort.c++)" })).toHaveAttribute(
      "href",
      `${REPO}/blob/main/Cpp/Radix_sort.c%2B%2B`
    )
    await expect(page.locator('pre.shiki[class*="github"]')).toBeVisible()

    await page.goto("/c/full-pyramid/")
    await expect(page.locator("pre.shiki")).toBeVisible()
    await expect(page.getByRole("link", { name: "View on GitHub (full pyramid)" })).toHaveAttribute(
      "href",
      `${REPO}/blob/main/C/full%20pyramid`
    )

    await page.goto("/java/helpdeskapplicationtest-java/")
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Helpdesk Application Test")
  })
})

test("code and project pages are accessible in dark mode", async ({ page }) => {
  await setTheme(page, "dark")
  for (const path of ["/python/matrix-py/", "/javascript/fastify/", "/javascript/funny-car-project/"]) {
    await page.goto(path)
    await expect(page.locator("html")).toHaveClass(/dark/)
    await expectAccessible(page)
  }
})

test.describe("project pages", () => {
  test("small projects use keyboard-operable file tabs", async ({ page }) => {
    await page.goto("/javascript/calculator/")
    const tabs = page.getByRole("tab")
    await expect(tabs).toHaveCount(5)
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true")
    await expect(page.getByRole("tabpanel")).toHaveCount(1)

    await page.getByRole("tab", { name: "scripts.js" }).click()
    await expect(page.getByRole("tab", { name: "scripts.js" })).toHaveAttribute("aria-selected", "true")
    await expect(page.getByRole("tabpanel")).toContainText("scripts.js")
    await expect(page).toHaveURL(/#file-scripts-js$/)

    await page.keyboard.press("ArrowRight")
    await expect(page.getByRole("tab", { name: "storage.html" })).toBeFocused()
    await expect(page.getByRole("tab", { name: "storage.html" })).toHaveAttribute("aria-selected", "true")
    await expectAccessible(page)
  })

  test("large projects list files and never inline binaries", async ({ page }) => {
    await page.goto("/javascript/snake-game-project/")
    await expect(page.getByRole("heading", { level: 1, name: "Snake Game Project" })).toBeVisible()
    const files = page.getByRole("navigation", { name: /Files in/ })
    // Contributors change this folder, so count from git rather than hard-coding a number.
    const expected = trackedFileCount("Javascript/snake game project")
    expect(expected).toBeGreaterThan(6) // more than 6 files gets the sidebar layout
    await expect(files.getByRole("link")).toHaveCount(expected)

    const music = page.locator('section[data-file="Javascript/snake game project/main_data/music/music.mp3"]')
    await expect(music).toContainText("is not shown here")
    await expect(music.locator("pre")).toHaveCount(0)
    await expect(music.getByRole("link", { name: "View on GitHub (music.mp3)" }).first()).toHaveAttribute(
      "href",
      `${REPO}/blob/main/Javascript/snake%20game%20project/main_data/music/music.mp3`
    )
    await expectAccessible(page)
  })
})

test.describe("command palette", () => {
  test("opens with the keyboard, searches and navigates", async ({ page }) => {
    await page.goto("/")
    // No JavaScript framework is loaded until the user asks for something.
    await expect(page.locator("astro-island[ssr]")).not.toHaveCount(0)
    expect(await page.locator("astro-island:not([ssr])").count()).toBe(0)

    // The first shortcut both loads the palette and opens it.
    await page.keyboard.press("ControlOrMeta+k")
    const dialog = page.getByRole("dialog", { name: "Search CodesHub" })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole("combobox")).toBeFocused()
    await expect(dialog.getByRole("option").first()).toBeVisible()
    await expectAccessible(page)

    await page.keyboard.type("radix sort")
    await expect(dialog.getByRole("option").first()).toContainText("Radix")
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()

    await page.keyboard.press("ControlOrMeta+k")
    await expect(dialog).toBeVisible()
    await page.keyboard.type("Python/matrix.py")
    await expect(dialog.getByRole("option", { name: /Matrix/ }).first()).toBeVisible()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/python\/matrix-py\/$/)
  })

  test("opens from the search button and closes with Escape", async ({ page }) => {
    await page.goto("/python/")
    const trigger = page.locator("header [data-search-trigger]")
    await trigger.click()
    const dialog = page.getByRole("dialog", { name: "Search CodesHub" })
    await expect(dialog).toBeVisible()
    await expect(trigger).toHaveAttribute("aria-expanded", "true")
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
  })
})

test.describe("theme toggle", () => {
  test("switches theme and remembers it without a flash", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" })
    await page.goto("/")
    const html = page.locator("html")
    await expect(html).not.toHaveClass(/dark/)

    // The toggle hydrates on intent; the first click is replayed once it has.
    await page.getByRole("button", { name: "Change theme" }).click()
    await expect(page.getByRole("menu")).toBeVisible()
    await page.getByRole("menuitemradio", { name: "Dark" }).click()
    await expect(html).toHaveClass(/dark/)
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark")

    // The inline head script applies the stored theme before the first paint.
    await page.goto("/python/", { waitUntil: "commit" })
    await page.waitForSelector("body", { state: "attached" })
    await expect(html).toHaveClass(/dark/)

    await page.getByRole("button", { name: "Change theme" }).click()
    await expect(page.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute("aria-checked", "true")
    await page.getByRole("menuitemradio", { name: "System" }).click()
    await expect(html).not.toHaveClass(/dark/)
    await page.emulateMedia({ colorScheme: "dark" })
    await expect(html).toHaveClass(/dark/)
  })
})

test("unknown pages show the 404 page", async ({ page }) => {
  const response = await page.goto("/no-such-page/")
  expect(response?.status()).toBe(404)
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible()
  await expectAccessible(page)
})

test("search index and sitemap are generated", async ({ request }) => {
  const index = await (await request.get("/search-index.json")).json()
  expect(index.languages).toHaveLength(11)
  expect(index.entries.length).toBeGreaterThan(200)
  const sitemap = await (await request.get("/sitemap-0.xml")).text()
  expect(sitemap).toContain("https://codeshub.diwas.info.np/python/matrix-py/")
  expect(sitemap).not.toContain("/404")
})
