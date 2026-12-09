import { useState } from 'react'

const STORAGE_PREFIX = 'mostrar.tab.'

/** The last tab used on a screen, kept in browser storage (UX task, 9 Dec 2026). Use it when the page also changes the tab itself. */
export function useRememberedTab(key: string, fallback: string): [string, (tab: string) => void] {
  const [tab, setTab] = useState(() => localStorage.getItem(STORAGE_PREFIX + key) ?? fallback)
  const choose = (next: string) => {
    localStorage.setItem(STORAGE_PREFIX + key, next)
    setTab(next)
  }
  return [tab, choose]
}
