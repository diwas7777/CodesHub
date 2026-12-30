import { CornerDownLeftIcon, FileCodeIcon, FolderIcon, LayoutGridIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { logoTileClass } from "@/lib/logo-tile"
import { scoreEntry, type SearchEntry, type SearchIndex } from "@/lib/search"
import { cn } from "@/lib/utils"

type LoadState = { status: "loading" } | { status: "ready"; index: SearchIndex } | { status: "error" }

/** Element that had focus when the palette was requested, to restore on close. */
function focusedElement(): HTMLElement | null {
  const focused = document.activeElement
  return focused instanceof HTMLElement && focused !== document.body ? focused : null
}

/**
 * `client:intent="search"` hydrates this island when the user asks for
 * search and sets a flag if it should open straight away.
 */
function takePendingOpen(): boolean {
  if (typeof window === "undefined" || !window.__codeshubOpenSearch) return false
  window.__codeshubOpenSearch = false
  return true
}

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
  const [open, setOpen] = useState(takePendingOpen)
  const [state, setState] = useState<LoadState>({ status: "loading" })
  const loading = useRef(false)
  // The palette opens programmatically, so Radix has no trigger to return focus to.
  const returnFocus = useRef<HTMLElement | null>(null)

  const load = useCallback(() => {
    if (loading.current) return
    loading.current = true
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
    if (next) returnFocus.current = focusedElement()
    setOpen(next)
  }, [])

  // Fetch the index whenever the palette is open (once it has loaded, `load` is a no-op).
  useEffect(() => {
    if (!open) return
    returnFocus.current ??= focusedElement()
    load()
  }, [open, load])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault()
        load()
        setOpen((current) => {
          if (!current) returnFocus.current = focusedElement()
          return !current
        })
      } else if (event.key === "/" && !event.metaKey && !event.ctrlKey && !isEditable(event.target)) {
        event.preventDefault()
        returnFocus.current = focusedElement()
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

  const topicNames = useMemo(
    () =>
      new Map(state.status === "ready" ? state.index.topics.map((topic) => [topic.slug, topic.name]) : []),
    [state]
  )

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
          <DialogDescription>
            Search snippets and projects by title, language, topic or path.
          </DialogDescription>
        </DialogHeader>
        <Command loop filter={scoreEntry} className="**:data-[slot=command-input-wrapper]:p-2">
          <CommandInput placeholder="Search snippets, projects, topics and languages…" aria-label="Search" />
          <CommandList className="max-h-[min(60vh,26rem)] scroll-pb-2">
            <CommandEmpty>
              {state.status === "ready"
                ? "No results found."
                : state.status === "error"
                  ? "Couldn't load the search index. Check your connection and try again."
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
                        className={cn(logoTileClass(language.logoTile), "size-5 rounded-[5px]")}
                        data-language-logo={language.slug}
                      >
                        <img src={language.logo} alt="" width={14} height={14} className="size-3.5" />
                      </span>
                      <span>{language.name}</span>
                      <CommandShortcut className="font-mono tracking-normal tabular-nums">
                        {language.count}
                      </CommandShortcut>
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandGroup heading="Topics" className="border-t">
                  {state.index.topics.map((topic) => (
                    <CommandItem
                      key={topic.slug}
                      value={`topic:${topic.slug}`}
                      keywords={[topic.name, topic.slug, "topic"]}
                      onSelect={() => go(`/topics/${topic.slug}/`)}
                    >
                      <LayoutGridIcon aria-hidden="true" className="text-muted-foreground" />
                      <span>{topic.name}</span>
                      <CommandShortcut className="font-mono tracking-normal tabular-nums">
                        {topic.count}
                      </CommandShortcut>
                    </CommandItem>
                  ))}
                </CommandGroup>
                {grouped.map(({ language, entries }) => (
                  <CommandGroup key={language.slug} heading={language.name} className="border-t">
                    {entries.map((entry) => (
                      <CommandItem
                        key={entry.url}
                        value={entry.url}
                        keywords={[
                          entry.title,
                          language.name,
                          topicNames.get(entry.topic) ?? entry.topic,
                          entry.path,
                          ...(entry.files ?? []),
                        ]}
                        onSelect={() => go(entry.url)}
                      >
                        {entry.kind === "project" ? (
                          <FolderIcon aria-hidden="true" className="text-muted-foreground" />
                        ) : (
                          <FileCodeIcon aria-hidden="true" className="text-muted-foreground" />
                        )}
                        <span className="truncate">{entry.title}</span>
                        <span className="shrink-0 rounded-full border px-1.5 text-[11px] leading-4 text-muted-foreground">
                          {topicNames.get(entry.topic) ?? entry.topic}
                        </span>
                        <CommandShortcut className="max-w-[45%] truncate font-mono tracking-normal">
                          {entry.path}
                        </CommandShortcut>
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
