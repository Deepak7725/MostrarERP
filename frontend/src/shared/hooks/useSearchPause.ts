import { useEffect, useState } from 'react'

export const SEARCH_PAUSE_MS = 250

/**
 * What to ask the server for while someone types in a search box (task H.6): the text after a short pause in typing. The box
 * itself shows `text`, so typing stays instant. Enter and an emptied box act at once.
 */
export function useSearchPause(text: string): string {
  const [settled, setSettled] = useState(text)
  if (!text.trim() && settled) setSettled('')
  useEffect(() => {
    if (!text.trim() || text === settled) return
    const now = () => setSettled(text)
    const onKey = (e: KeyboardEvent) => e.key === 'Enter' && now()
    const timer = setTimeout(now, SEARCH_PAUSE_MS)
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [text, settled])
  return settled
}
