declare global {
  namespace App {
    interface Locals {
      /** Logos rendered so far on this page, so each gets unique ids. */
      logoCount?: number
    }
  }

  namespace Astro {
    interface ClientDirectives {
      /** Hydrate on hover, focus or tap; `"search"` adds the palette's shortcuts. See `src/directives/intent.ts`. */
      "client:intent"?: boolean | "search"
    }
  }

  interface Window {
    /** Set by `client:intent="search"` when the palette should open as soon as it hydrates. */
    __codeshubOpenSearch?: boolean
  }
}

export {}
