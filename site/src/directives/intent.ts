import type { ClientDirective } from "astro"

/**
 * `client:intent`: hydrate an island on the first sign the user wants
 * it (the pointer moving over it, focus entering it, or a tap) instead of
 * on every page load. Pages therefore ship no framework JavaScript until
 * someone reaches for an interactive control.
 *
 * A click that lands before hydration has finished is replayed once the
 * island is live (as `pointerdown` + `click`, which covers Radix menu
 * triggers, dialog triggers and plain buttons), so a first tap is never
 * lost.
 *
 * `client:intent="search"` is for the command palette: it also hydrates
 * on Cmd/Ctrl+K, on `/`, and on intent towards any `[data-search-trigger]`
 * element. If that intent was an activation, it sets
 * `window.__codeshubOpenSearch` so the palette opens itself on mount.
 */
const intent: ClientDirective = (load, options, el) => {
  const search = options.value === "search"
  let started = false
  let pendingClick: Element | null = null

  const isSearchTrigger = (target: EventTarget | null) =>
    search && target instanceof Element && target.closest("[data-search-trigger]") !== null
  const inScope = (target: EventTarget | null) =>
    (target instanceof Node && el.contains(target)) || isSearchTrigger(target)

  const listeners: [string, (event: Event) => void][] = []
  const listen = <K extends keyof DocumentEventMap>(
    type: K,
    handler: (event: DocumentEventMap[K]) => void
  ) => {
    const wrapped = handler as (event: Event) => void
    listeners.push([type, wrapped])
    document.addEventListener(type, wrapped, true)
  }

  const start = async () => {
    if (started) return
    started = true
    const hydrate = await load()
    await hydrate()
    for (const [type, handler] of listeners) document.removeEventListener(type, handler, true)
    const target = pendingClick
    if (target?.isConnected) {
      // Give React a frame to attach its handlers, then replay the click.
      requestAnimationFrame(() => {
        target.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            button: 0,
            pointerType: "mouse",
          })
        )
        target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }))
      })
    }
  }

  const onIntent = (event: Event) => {
    if (inScope(event.target)) void start()
  }
  listen("pointerover", onIntent)
  listen("focusin", onIntent)
  listen("touchstart", onIntent)
  listen("click", (event) => {
    if (!inScope(event.target)) return
    if (isSearchTrigger(event.target)) {
      window.__codeshubOpenSearch = true
    } else if (event.target instanceof Element) {
      pendingClick = event.target.closest("button, a, [role='button'], [tabindex]") ?? event.target
    }
    void start()
  })
  if (search) {
    listen("keydown", (event) => {
      const shortcut = event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey
      const target = event.target
      const editable =
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      const slash = event.key === "/" && !event.metaKey && !event.ctrlKey && !editable
      if (!shortcut && !slash) return
      event.preventDefault()
      window.__codeshubOpenSearch = true
      void start()
    })
  }
}

export default intent
