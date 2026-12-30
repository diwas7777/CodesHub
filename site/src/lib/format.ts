const dateFormat = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
})

/** `"2024-03-04T10:00:00.000Z"` → `"Mar 4, 2024"`, always in UTC so builds are reproducible. */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso))
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? singular : pluralForm}`
}

/**
 * `"a"` or `"an"` for a name, by sound: "a Python snippet", "an HTML
 * snippet". Initialisms whose first letter sounds like a vowel, such as
 * HTML or SQL, take "an".
 */
export function aOrAn(name: string): "a" | "an" {
  return /^([AEIOUaeiou]|[FHLMNRSX]([A-Z+#]|$))/.test(name) ? "an" : "a"
}

/** `["A", "B", "C"]` → `"A, B and C"`. */
export function listOf(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`
}

/** `["A", "B", "C", "D"]` with `max` 2 → `"A, B and 2 more"`. */
export function listSome(items: string[], max: number): string {
  if (items.length <= max) return listOf(items)
  return `${items.slice(0, max).join(", ")} and ${items.length - max} more`
}

/** The names `formatPeople` writes out. The rest are counted as "others". */
export function shownPeople(names: string[], max = 3): string[] {
  return names.length <= max ? names : names.slice(0, max - 1)
}

/** `["Ann", "Bo", "Cy", "Di"]` → `"Ann, Bo and 2 others"`. */
export function formatPeople(names: string[], max = 3): string {
  const shown = shownPeople(names, max)
  if (shown.length === names.length) return listOf(names)
  return `${shown.join(", ")} and ${names.length - shown.length} others`
}
