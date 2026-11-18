import { useCallback, useSyncExternalStore } from 'react'

/** "system" follows the operating system; "light" and "dark" are the user's choice. */
export type ThemeChoice = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'mostrar.theme'
const listeners = new Set<() => void>()

function read(): ThemeChoice {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

/** Puts the choice on <html data-theme>. "system" removes it so the CSS media query decides. */
export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement
  if (choice === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', choice)
}

export function setTheme(choice: ThemeChoice): void {
  try {
    if (choice === 'system') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, choice)
  } catch {
    // Storage blocked (private mode): the choice still applies for this visit.
  }
  applyTheme(choice)
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Current theme choice and a function that moves to the next one (system → light → dark). */
export function useTheme(): { theme: ThemeChoice; setTheme: (c: ThemeChoice) => void; cycleTheme: () => void } {
  const theme = useSyncExternalStore(subscribe, read, () => 'system' as ThemeChoice)
  const cycleTheme = useCallback(() => {
    const next: ThemeChoice = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system'
    setTheme(next)
  }, [theme])
  return { theme, setTheme, cycleTheme }
}
