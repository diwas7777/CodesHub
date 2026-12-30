import { ChevronRightIcon, FileCodeIcon, FolderIcon, SearchIcon } from "lucide-react"
import { useDeferredValue, useId, useMemo, useState } from "react"

import { Input } from "@/components/ui/input"

export interface FilterItem {
  title: string
  path: string
  url: string
  kind: "snippet" | "project"
  /** Short facts such as "42 lines" or "5 files". */
  detail: string
  /** Formatted last-updated date. */
  updated?: string
  updatedIso?: string
}

export interface FilterSection {
  /** Topic slug, used for the section's anchor (`#topic-<slug>`). */
  slug: string
  name: string
  items: FilterItem[]
}

interface Props {
  languageName: string
  sections: FilterSection[]
}

/** Client-side filter over a language's snippets and projects, grouped by topic. */
export default function LanguageFilter({ languageName, sections }: Props) {
  const [query, setQuery] = useState("")
  const deferred = useDeferredValue(query)
  const inputId = useId()
  const statusId = useId()
  const total = useMemo(() => sections.reduce((sum, section) => sum + section.items.length, 0), [sections])

  const visible = useMemo(() => {
    const terms = deferred.toLowerCase().split(/\s+/).filter(Boolean)
    if (terms.length === 0) return sections
    return sections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => {
          const haystack = `${item.title} ${item.path} ${section.name}`.toLowerCase()
          return terms.every((term) => haystack.includes(term))
        }),
      }))
      .filter((section) => section.items.length > 0)
  }, [deferred, sections])
  const shown = visible.reduce((sum, section) => sum + section.items.length, 0)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <label htmlFor={inputId} className="sr-only">
            Filter {languageName} snippets and projects
          </label>
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Filter ${total} items…`}
            aria-describedby={statusId}
            autoComplete="off"
            spellCheck={false}
            className="pl-8"
            data-testid="language-filter"
          />
        </div>
        <p
          id={statusId}
          role="status"
          aria-live="polite"
          className="text-sm text-muted-foreground tabular-nums"
        >
          {shown === total ? `${total} items` : `Showing ${shown} of ${total}`}
        </p>
      </div>

      {visible.length > 0 ? (
        <div className="flex flex-col gap-8" data-testid="entry-list">
          {visible.map((section) => (
            <section
              key={section.slug}
              id={`topic-${section.slug}`}
              aria-labelledby={`topic-${section.slug}-heading`}
              className="flex scroll-mt-20 flex-col gap-3"
              data-topic={section.slug}
            >
              <h2
                id={`topic-${section.slug}-heading`}
                className="flex items-baseline gap-2 text-lg font-semibold tracking-tight"
              >
                {section.name}
                <span className="text-sm font-normal text-muted-foreground tabular-nums">
                  {section.items.length}
                </span>
              </h2>
              <ul className="divide-y overflow-hidden rounded-lg border bg-card">
                {section.items.map((item) => (
                  <li key={item.url}>
                    <a
                      href={item.url}
                      className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/60 focus-visible:-outline-offset-2"
                    >
                      {item.kind === "project" ? (
                        <FolderIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <FileCodeIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      )}
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-sm font-medium">
                          {item.title}
                          {item.kind === "project" && (
                            <span className="ml-2 inline-flex h-5 items-center rounded-full border px-2 align-middle text-[11px] font-medium text-muted-foreground">
                              Project
                            </span>
                          )}
                        </span>
                        <span className="truncate font-mono text-xs text-muted-foreground">{item.path}</span>
                      </span>
                      <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:block">
                        {item.detail}
                      </span>
                      {item.updated && (
                        <time
                          dateTime={item.updatedIso}
                          className="hidden w-24 shrink-0 text-right text-xs text-muted-foreground tabular-nums md:block"
                        >
                          {item.updated}
                        </time>
                      )}
                      <ChevronRightIcon
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed px-6 py-12 text-center">
          <p className="text-sm font-medium">No matches for &quot;{query}&quot;</p>
          <p className="text-sm text-muted-foreground">
            Try a shorter word, or press ⌘K to search every language.
          </p>
        </div>
      )}
    </div>
  )
}
