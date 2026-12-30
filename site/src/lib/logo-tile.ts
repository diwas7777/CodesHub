import type { LogoTile } from "@/languages"

const TILES: Record<LogoTile, string> = {
  light: "bg-white ring-black/10 dark:bg-zinc-200 dark:ring-transparent",
  dark: "bg-zinc-700 ring-black/10 dark:ring-white/10",
}

/**
 * Classes for the tile behind a logo. A neutral tile keeps every logo
 * readable in both themes: Rust's is black and C's is pale grey.
 */
export function logoTileClass(tile: LogoTile = "light"): string {
  return `inline-flex shrink-0 items-center justify-center shadow-xs ring-1 ring-inset select-none ${TILES[tile]}`
}
