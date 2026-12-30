/**
 * Turning repository paths into titles and URL slugs. Pure functions,
 * covered by `src/lib/names.test.ts`.
 */

/** Removes the last extension (`"Radix_sort.c++"` → `"Radix_sort"`). Dotfiles keep their name. */
export function stripExtension(fileName: string): string {
  const index = fileName.lastIndexOf(".")
  return index > 0 ? fileName.slice(0, index) : fileName
}

/**
 * Splits a file or folder name into words on underscores, hyphens,
 * spaces, dots and camelCase boundaries, keeping acronyms together:
 * `"HelpdeskApplicationTest"` → `["Helpdesk", "Application", "Test"]`,
 * `"parseHTMLFile"` → `["parse", "HTML", "File"]`, `"polymorphism1"` →
 * `["polymorphism", "1"]`, while `"12th"` stays whole.
 */
export function splitWords(name: string): string[] {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .split(/[\s_\-.]+/)
    .filter(Boolean)
}

/** Human title from a file or folder name: `"tree_preOrderTrav.c"` → `"Tree Pre Order Trav"`. */
export function titleFromName(fileName: string): string {
  const words = splitWords(stripExtension(fileName))
  if (words.length === 0) return fileName
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ")
}

/**
 * URL slug for a name, including its extension so that `full pyramid`
 * and `Full_Pyramid.c` stay distinct: lower-cased, with every run of
 * other characters turned into one hyphen (`"Radix_sort.c++"` →
 * `"radix-sort-cpp"`, `"SnakeGame.py"` → `"snakegame-py"`).
 */
export function slugify(name: string): string {
  return name
    .replace(/\+\+/g, "pp")
    .replace(/#/g, "sharp")
    .replace(/\+/g, "plus")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

/** Encodes each segment of a repository path for use in a URL. */
export function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/")
}
