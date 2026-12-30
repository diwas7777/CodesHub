// @ts-check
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

// https://astro.build/config
export default defineConfig({
  site: "https://codeshub.diwas.info.np",
  trailingSlash: "always",
  build: { format: "directory" },
  integrations: [intentDirective, react(), sitemap({ filter: (page) => !page.endsWith("/404/") })],
  vite: {
    plugins: [tailwindcss()],
  },
})
