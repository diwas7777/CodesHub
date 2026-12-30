import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"

import { duplicateIds, expectAccessible, setTheme, waitForIsland } from "./helpers"

const REPO = "https://github.com/diwas7777/CodesHub"
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url))

/** Paths of the regular files git tracks under `dir`, the files the site publishes. */
function trackedFiles(dir: string): string[] {
  const out = execFileSync("git", ["ls-files", "-s", "-z", "--", dir], { cwd: REPO_ROOT, encoding: "utf8" })
  return out
    .split("\0")
    .filter((entry) => /^100(644|755) /.test(entry))
    .map((entry) => entry.slice(entry.indexOf("\t") + 1))
}

/** Regular files git tracks under `dir`, counted the way the site lists them. */
function trackedFileCount(dir: string): number {
  return trackedFiles(dir).length
}

interface TopicJson {
  slug: string
  name: string
}

/** The topic list, read from git like the site does. */
function topicList(): TopicJson[] {
  return JSON.parse(
    execFileSync("git", ["show", ":.github/topics.json"], { cwd: REPO_ROOT, encoding: "utf8" })
  ) as TopicJson[]
}

/**
 * Entries (snippets plus projects) git has in `<folder>/<topic>/`: each
 * file directly inside is a snippet, each subfolder a project.
 */
function topicEntryCount(folder: string, topic: string): number {
  const prefix = `${folder}/${topic}/`
  return new Set(trackedFiles(prefix).map((file) => file.slice(prefix.length).split("/")[0])).size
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
      // Every card shows its language's logo as an inline SVG.
      for (const card of await languages.all()) {
        await expect(card.locator("[data-language-logo] > svg")).toBeVisible()
      }
      expect(await duplicateIds(page)).toEqual([])
      // Non-language folders are never published.
      for (const folder of ["bash", "guide", "postfix", "sieve", "docs"]) {
        await expect(page.locator(`a[href="/${folder}/"]`)).toHaveCount(0)
      }
      await expect(page.getByRole("link", { name: /PHP/ }).first()).toBeVisible()
      const topicLinks = page.getByRole("region", { name: "Browse by topic" }).getByRole("listitem")
      expect(await topicLinks.count()).toBeGreaterThan(10)
      await expect(
        page.getByRole("region", { name: "Browse by topic" }).getByRole("link", { name: /^Sorting/ })
      ).toHaveAttribute("href", "/topics/sorting/")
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
  test("groups entries by topic in taxonomy order and filters them", async ({ page }) => {
    await page.goto("/python/")
    await expect(page.getByRole("heading", { level: 1, name: "Python" })).toBeVisible()
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Home")

    // One section per topic folder that has files, in the order of topics.json.
    const expected = topicList().filter((topic) => topicEntryCount("python", topic.slug) > 0)
    expect(expected.length).toBeGreaterThan(5)
    const sections = page.getByTestId("entry-list").locator("section[data-topic]")
    await expect(sections).toHaveCount(expected.length)
    expect(
      await sections.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-topic")))
    ).toEqual(expected.map((topic) => topic.slug))
    const sorting = page.getByRole("region", { name: /^Sorting/ })
    await expect(sorting.getByRole("heading", { level: 2 })).toHaveText(
      `Sorting${topicEntryCount("python", "sorting")}`
    )
    await expect(sorting.getByRole("link")).toHaveCount(topicEntryCount("python", "sorting"))

    // The jump navigation links to every section.
    const jump = page.getByRole("navigation", { name: "Topics in Python" }).getByRole("link")
    await expect(jump).toHaveCount(expected.length)
    await expect(jump.first()).toHaveAttribute("href", `#topic-${expected[0].slug}`)

    const list = page.getByTestId("entry-list").getByRole("link")
    const total = await list.count()
    expect(total).toBeGreaterThan(50)

    await waitForIsland(page, "LanguageFilter")
    await page.getByTestId("language-filter").fill("matrix")
    await expect(page.getByRole("status")).toContainText(/Showing \d+ of \d+/)
    expect(await list.count()).toBeLessThan(total)
    await expect(list.first()).toContainText(/matrix/i)
    // Sections without a match are hidden while filtering.
    await expect(sections).toHaveCount(1)
    await expect(sections.first()).toHaveAttribute("data-topic", "math")

    await page.getByTestId("language-filter").fill("zzzz-no-such-snippet")
    await expect(page.getByText(/No matches for/)).toBeVisible()
    await expectAccessible(page)
  })

  test("a language's topic page lists that topic only", async ({ page }) => {
    await page.goto("/python/sorting/")
    await expect(page.getByRole("heading", { level: 1, name: "Sorting in Python" })).toBeVisible()
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" })
    await expect(crumbs.getByRole("link", { name: "Python" })).toHaveAttribute("href", "/python/")
    await expect(page.getByRole("list", { name: "Sorting in Python" }).getByRole("link")).toHaveCount(
      topicEntryCount("python", "sorting")
    )
    await expect(page.getByRole("link", { name: "Sorting in every language" })).toHaveAttribute(
      "href",
      "/topics/sorting/"
    )
    await expectAccessible(page)
  })
})

test.describe("topic pages", () => {
  test("the topic index lists every topic that has code", async ({ page }) => {
    await page.goto("/topics/")
    await expect(page.getByRole("heading", { level: 1, name: "Topics" })).toBeVisible()
    const languageFolders = [
      "c",
      "cpp",
      "csharp",
      "go",
      "html",
      "java",
      "javascript",
      "php",
      "python",
      "rust",
      "typescript",
    ]
    const expected = topicList().filter((topic) =>
      languageFolders.some((folder) => topicEntryCount(folder, topic.slug) > 0)
    )
    const cards = page.getByTestId("topic-list").getByRole("link")
    await expect(cards).toHaveCount(expected.length)
    // The logos are the only label for a topic's languages, so they have names.
    await expect(cards.first().getByRole("img", { name: "Python" })).toBeVisible()
    expect(await duplicateIds(page)).toEqual([])
    await expect(cards.first()).toHaveAttribute("href", `/topics/${expected[0].slug}/`)
    await expect(page.getByRole("link", { name: "Topics", exact: true }).first()).toHaveAttribute(
      "aria-current",
      "page"
    )
    await expectAccessible(page)
  })

  test("a topic page groups its entries by language", async ({ page }) => {
    await page.goto("/topics/sorting/")
    await expect(page.getByRole("heading", { level: 1, name: "Sorting" })).toBeVisible()
    await expect(
      page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Topics" })
    ).toHaveAttribute("href", "/topics/")
    const languageFolders: [string, string][] = [
      ["c", "c"],
      ["cpp", "cpp"],
      ["go", "go"],
      ["java", "java"],
      ["python", "python"],
      ["rust", "rust"],
    ]
    for (const [folder, slug] of languageFolders) {
      const count = topicEntryCount(folder, "sorting")
      const section = page.locator(`section[data-language="${slug}"]`)
      if (count === 0) {
        await expect(section).toHaveCount(0)
        continue
      }
      await expect(section.getByRole("listitem")).toHaveCount(count)
      await expect(section.getByRole("link", { name: /^Open/ })).toHaveAttribute("href", `/${slug}/sorting/`)
    }
    await expect(page.getByRole("link", { name: /Bubble/ }).first()).toHaveAttribute(
      "href",
      /^\/[a-z]+\/sorting\//
    )
    await expectAccessible(page)
  })
})

test.describe("snippet page", () => {
  test("shows highlighted code with working actions", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    await page.goto("/python/math/matrix-py/")
    await expect(page.getByRole("heading", { level: 1, name: "Matrix" })).toBeVisible()
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" })
    await expect(crumbs).toHaveText(/Home\s*Python\s*Math\s*Matrix/)
    await expect(crumbs.getByRole("link", { name: "Python" })).toHaveAttribute("href", "/python/")
    await expect(crumbs.getByRole("link", { name: "Math" })).toHaveAttribute("href", "/python/math/")
    await expect(crumbs.getByText("Matrix")).toHaveAttribute("aria-current", "page")
    await expect(page.locator("pre.shiki")).toBeVisible()
    await expect(page.locator("pre.shiki .line").first()).toBeVisible()

    await expect(page.getByRole("link", { name: "View on GitHub (matrix.py)" })).toHaveAttribute(
      "href",
      `${REPO}/blob/main/python/math/matrix.py`
    )
    await expect(page.getByRole("link", { name: "Edit on GitHub (matrix.py)" })).toHaveAttribute(
      "href",
      `${REPO}/edit/main/python/math/matrix.py`
    )
    await expect(page.getByRole("link", { name: "Raw (matrix.py)" })).toHaveAttribute(
      "href",
      "https://raw.githubusercontent.com/diwas7777/CodesHub/main/python/math/matrix.py"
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

  test("titles and links come from file names", async ({ page }) => {
    const file = trackedFiles("cpp/problems/").find((path) => path.includes("Leetcode-363"))
    expect(file).toBeDefined()
    await page.goto("/cpp/problems/leetcode-363-max-sum-of-rectangle-no-larger-than-k-cpp/")
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Leetcode 363 Max Sum Of Rectangle No Larger Than K"
    )
    await expect(page.locator('pre.shiki[class*="github"]')).toBeVisible()
    await expect(
      page.getByRole("link", { name: `View on GitHub (${file!.split("/").at(-1)})` })
    ).toHaveAttribute("href", `${REPO}/blob/main/${file}`)

    await page.goto("/java/apps/helpdeskapplicationtests-java/")
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Helpdesk Application Tests")
  })
})

test("code and project pages are accessible in dark mode", async ({ page }) => {
  await setTheme(page, "dark")
  for (const path of [
    "/python/math/matrix-py/",
    "/javascript/apps/fastify-password-api/",
    "/javascript/apps/funny-car-project/",
  ]) {
    await page.goto(path)
    await expect(page.locator("html")).toHaveClass(/dark/)
    await expectAccessible(page)
  }
})

test("language and topic pages with logos are accessible in dark mode", async ({ page }) => {
  await setTheme(page, "dark")
  for (const path of ["/python/", "/c/sorting/", "/topics/", "/topics/sorting/"]) {
    await page.goto(path)
    await expect(page.locator("html")).toHaveClass(/dark/)
    await expect(page.locator("[data-language-logo]").first()).toBeVisible()
    await expectAccessible(page)
  }
})

test.describe("project pages", () => {
  test("small projects use keyboard-operable file tabs", async ({ page }) => {
    await page.goto("/javascript/apps/calculator/")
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
    await page.goto("/javascript/games/snake-game-project/")
    await expect(page.getByRole("heading", { level: 1, name: "Snake Game Project" })).toBeVisible()
    const files = page.getByRole("navigation", { name: /Files in/ })
    // Contributors change this folder, so count from git rather than hard-coding a number.
    const expected = trackedFileCount("javascript/games/snake_game_project")
    expect(expected).toBeGreaterThan(6) // more than 6 files gets the sidebar layout
    await expect(files.getByRole("link")).toHaveCount(expected)

    const music = page.locator(
      'section[data-file="javascript/games/snake_game_project/main_data/music/music.mp3"]'
    )
    await expect(music).toContainText("is not shown here")
    await expect(music.locator("pre")).toHaveCount(0)
    await expect(music.getByRole("link", { name: "View on GitHub (music.mp3)" }).first()).toHaveAttribute(
      "href",
      `${REPO}/blob/main/javascript/games/snake_game_project/main_data/music/music.mp3`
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
    await expect(
      dialog.getByRole("option", { name: "Python" }).locator('[data-language-logo="python"] img')
    ).toBeVisible()
    await expectAccessible(page)

    await page.keyboard.type("radix sort")
    await expect(dialog.getByRole("option").first()).toContainText("Radix")
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()

    await page.keyboard.press("ControlOrMeta+k")
    await expect(dialog).toBeVisible()
    await page.keyboard.type("python/math/matrix.py")
    await expect(dialog.getByRole("option", { name: /Matrix/ }).first()).toBeVisible()
    await expect(dialog.getByRole("option", { name: /Matrix/ }).first()).toContainText("Math")
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/python\/math\/matrix-py\/$/)
  })

  test("finds topics and entries by topic name", async ({ page }) => {
    await page.goto("/")
    await page.keyboard.press("ControlOrMeta+k")
    const dialog = page.getByRole("dialog", { name: "Search CodesHub" })
    await expect(dialog).toBeVisible()
    await page.keyboard.type("dynamic programming")
    await expect(dialog.getByRole("option").first()).toContainText("Dynamic programming")
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/topics\/dynamic-programming\/$/)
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

test("icons, the web manifest and the social image are linked and served", async ({ page, request }) => {
  await page.goto("/")
  const head = page.locator("head")
  await expect(head.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute("href", "/favicon.svg")
  await expect(head.locator('link[rel="icon"][sizes="32x32"]')).toHaveAttribute("href", "/favicon.ico")
  await expect(head.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/apple-touch-icon.png")
  await expect(head.locator('link[rel="manifest"]')).toHaveAttribute("href", "/site.webmanifest")
  const ogImage = "https://codeshub.diwas.info.np/og-image.png"
  await expect(head.locator('meta[property="og:image"]')).toHaveAttribute("content", ogImage)
  await expect(head.locator('meta[name="twitter:image"]')).toHaveAttribute("content", ogImage)
  await expect(head.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image")

  const manifest = await (await request.get("/site.webmanifest")).json()
  expect(manifest).toMatchObject({ name: "CodesHub", short_name: "CodesHub" })
  for (const path of ["/favicon.svg", "/favicon.ico", "/apple-touch-icon.png", "/og-image.png"]) {
    expect((await request.get(path)).ok(), path).toBe(true)
  }
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await request.get(icon.src)).ok(), icon.src).toBe(true)
  }
})

test("search index and sitemap are generated", async ({ request }) => {
  const index = await (await request.get("/search-index.json")).json()
  expect(index.languages).toHaveLength(11)
  expect(index.entries.length).toBeGreaterThan(200)
  expect(index.topics.map((topic: { slug: string }) => topic.slug)).toContain("sorting")
  for (const language of index.languages) {
    expect((await request.get(language.logo)).headers()["content-type"]).toContain("image/svg+xml")
  }
  const matrix = index.entries.find((entry: { path: string }) => entry.path === "python/math/matrix.py")
  expect(matrix).toMatchObject({ topic: "math", url: "/python/math/matrix-py/", language: "python" })
  const sitemap = await (await request.get("/sitemap-0.xml")).text()
  expect(sitemap).toContain("https://codeshub.diwas.info.np/python/math/matrix-py/")
  expect(sitemap).toContain("https://codeshub.diwas.info.np/topics/sorting/")
  expect(sitemap).not.toContain("/404")
})
