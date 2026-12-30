import { CornerDownLeftIcon, FileCodeIcon, FolderIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { scoreEntry, type SearchEntry, type SearchIndex } from "@/lib/search"

type LoadState =
  { status: "idle" | "loading" } | { status: "ready"; index: SearchIndex } | { status: "error" }

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  )
}

/**
 * The site-wide search palette. Opens with ⌘K / Ctrl+K, `/`, or any
 * element with `data-search-trigger`; the index is fetched on first use.
 */
export default function CommandMenu() {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<LoadState>({ status: "idle" })
  const loading = useRef(false)
  // The palette opens programmatically, so Radix has no trigger to return focus to.
  const returnFocus = useRef<HTMLElement | null>(null)

  const load = useCallback(() => {
    if (loading.current) return
    loading.current = true
    setState({ status: "loading" })
    fetch("/search-index.json")
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json() as Promise<SearchIndex>
      })
      .then((index) => setState({ status: "ready", index }))
      .catch(() => {
        loading.current = false
        setState({ status: "error" })
      })
  }, [])

  const show = useCallback(() => {
    load()
    setOpen(true)
  }, [load])

  const changeOpen = useCallback((next: boolean) => {
    if (next && document.activeElement instanceof HTMLElement) returnFocus.current = document.activeElement
    setOpen(next)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault()
        load()
        setOpen((current) => {
          if (!current && document.activeElement instanceof HTMLElement) {
            returnFocus.current = document.activeElement
          }
          return !current
        })
      } else if (event.key === "/" && !event.metaKey && !event.ctrlKey && !isEditable(event.target)) {
        event.preventDefault()
        returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        show()
      }
    }
    const onClick = (event: MouseEvent) => {
      const trigger = event.target instanceof Element ? event.target.closest("[data-search-trigger]") : null
      if (trigger instanceof HTMLElement) {
        event.preventDefault()
        returnFocus.current = trigger
        show()
      }
    }
    const onIntent = (event: Event) => {
      if (event.target instanceof Element && event.target.closest("[data-search-trigger]")) load()
    }
    document.addEventListener("keydown", onKeyDown)
    document.addEventListener("click", onClick)
    document.addEventListener("pointerover", onIntent)
    document.addEventListener("focusin", onIntent)

    // Show the right modifier key in the static search buttons.
    if (!/Mac|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      for (const element of document.querySelectorAll("[data-mod-key]")) element.textContent = "Ctrl "
    }
    for (const element of document.querySelectorAll("[data-search-trigger]")) {
      element.setAttribute("aria-expanded", "false")
    }

    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("click", onClick)
      document.removeEventListener("pointerover", onIntent)
      document.removeEventListener("focusin", onIntent)
    }
  }, [load, show])

  useEffect(() => {
    for (const element of document.querySelectorAll("[data-search-trigger]")) {
      element.setAttribute("aria-expanded", String(open))
    }
  }, [open])

  const grouped = useMemo(() => {
    if (state.status !== "ready") return []
    const byLanguage = new Map<string, SearchEntry[]>()
    for (const entry of state.index.entries) {
      const list = byLanguage.get(entry.language) ?? []
      list.push(entry)
      byLanguage.set(entry.language, list)
    }
    return state.index.languages.map((language) => ({
      language,
      entries: byLanguage.get(language.slug) ?? [],
    }))
  }, [state])

  const go = (url: string) => {
    setOpen(false)
    window.location.assign(url)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-[12vh] translate-y-0 overflow-hidden rounded-xl! p-0 sm:max-w-xl"
        onCloseAutoFocus={(event) => {
          const target = returnFocus.current
          if (target?.isConnected) {
            event.preventDefault()
            target.focus()
          }
        }}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Search CodesHub</DialogTitle>
          <DialogDescription>Search snippets and projects by title, language or path.</DialogDescription>
        </DialogHeader>
        <Command loop filter={scoreEntry} className="**:data-[slot=command-input-wrapper]:p-2">
          <CommandInput placeholder="Search snippets, projects and languages…" aria-label="Search" />
          <CommandList className="max-h-[min(60vh,26rem)] scroll-pb-2">
            <CommandEmpty>
              {state.status === "ready"
                ? "No results found."
                : state.status === "error"
                  ? "Couldn’t load the search index. Check your connection and try again."
                  : "Loading…"}
            </CommandEmpty>
            {state.status === "ready" && (
              <>
                <CommandGroup heading="Languages">
                  {state.index.languages.map((language) => (
                    <CommandItem
                      key={language.slug}
                      value={`language:${language.slug}`}
                      keywords={[language.name, language.slug, "language"]}
                      onSelect={() => go(`/${language.slug}/`)}
                    >
                      <span
                        aria-hidden="true"
                        className="inline-flex size-5 items-center justify-center rounded-[5px] font-mono text-[8px] font-semibold"
                        style={{ backgroundColor: language.color, color: language.foreground }}
                      >
                        {language.label}
                      </span>
                      <span>{language.name}</span>
                      <span className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">
                        {language.count}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
                {grouped.map(({ language, entries }) => (
                  <CommandGroup key={language.slug} heading={language.name} className="border-t">
                    {entries.map((entry) => (
                      <CommandItem
                        key={entry.url}
                        value={entry.url}
                        keywords={[entry.title, language.name, entry.path, ...(entry.files ?? [])]}
                        onSelect={() => go(entry.url)}
                      >
                        {entry.kind === "project" ? (
                          <FolderIcon aria-hidden="true" className="text-muted-foreground" />
                        ) : (
                          <FileCodeIcon aria-hidden="true" className="text-muted-foreground" />
                        )}
                        <span className="truncate">{entry.title}</span>
                        <span className="ml-auto max-w-[45%] truncate font-mono text-xs text-muted-foreground">
                          {entry.path}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ))}
              </>
            )}
          </CommandList>
          <div
            aria-hidden="true"
            className="flex items-center gap-4 border-t px-3 py-2 text-xs text-muted-foreground"
          >
            <span className="inline-flex items-center gap-1">
              <CornerDownLeftIcon className="size-3.5" /> to open
            </span>
            <span>↑ ↓ to navigate</span>
            <span>esc to close</span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
