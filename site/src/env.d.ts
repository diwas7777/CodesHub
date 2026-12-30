declare global {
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
