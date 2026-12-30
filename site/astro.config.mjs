// @ts-check
import { readFileSync } from "node:fs"

import react from "@astrojs/react"
import sitemap from "@astrojs/sitemap"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "astro/config"

/**
 * Registers `client:intent` (see src/directives/intent.ts).
 * @type {import("astro").AstroIntegration}
 */
const intentDirective = {
  name: "codeshub:client-intent",
  hooks: {
    "astro:config:setup": ({ addClientDirective }) => {
      addClientDirective({ name: "intent", entrypoint: "./src/directives/intent.ts" })
    },
  },
}

/** Where the build writes pages. `pageDates` replaces it with the resolved `outDir`. */
let outDir = new URL("./dist/", import.meta.url)

/**
 * Captures the output folder, so the sitemap can read the built pages.
 * @type {import("astro").AstroIntegration}
 */
const pageDates = {
  name: "codeshub:page-dates",
  hooks: {
    "astro:config:done": ({ config }) => {
      outDir = config.outDir
    },
  },
}

/**
 * The `article:modified_time` of a built page. Snippet and project pages
 * set it from their git history, which leaves out bot commits (see
 * src/lib/content.ts), so the same commit always gives the same sitemap.
 * Other pages have none.
 * @param {string} pageUrl
 * @returns {string | undefined}
 */
function lastModified(pageUrl) {
  try {
    const html = readFileSync(new URL(`.${new URL(pageUrl).pathname}index.html`, outDir), "utf8")
    return /<meta property="article:modified_time" content="([^"]+)"/.exec(html)?.[1]
  } catch {
    return undefined
  }
}

// https://astro.build/config
export default defineConfig({
  site: "https://codeshub.diwas.info.np",
  trailingSlash: "always",
  build: { format: "directory" },
  integrations: [
    intentDirective,
    pageDates,
    react(),
    sitemap({
      filter: (page) => !page.endsWith("/404/"),
      serialize: (item) => {
        const lastmod = lastModified(item.url)
        return lastmod ? { ...item, lastmod } : item
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
})
