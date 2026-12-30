/**
 * Client-side theme store, shared by the theme toggle. The inline script
 * in `BaseLayout.astro` applies the same preference before first paint.
 */
export type Theme = "light" | "dark" | "system"

const STORAGE_KEY = "theme"
const listeners = new Set<() => void>()

export function getTheme(): Theme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored === "light" || stored === "dark" ? stored : "system"
  } catch {
    return "system"
  }
}

export function setTheme(theme: Theme): void {
  try {
    if (theme === "system") localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // Storage can be unavailable (private mode); the choice still applies to this page.
  }
  applyTheme(theme)
  for (const listener of listeners) listener()
}

function applyTheme(theme: Theme): void {
  const root = document.documentElement
  const dark =
    theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  // Suppress colour transitions while the palette swaps.
  const style = document.createElement("style")
  style.textContent = "*,*::before,*::after{transition:none!important}"
  document.head.appendChild(style)
  root.classList.toggle("dark", dark)
  root.style.colorScheme = dark ? "dark" : "light"
  void window.getComputedStyle(document.body).opacity
  requestAnimationFrame(() => style.remove())
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener("storage", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}
