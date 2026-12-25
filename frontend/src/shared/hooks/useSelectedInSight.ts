import { useEffect, useRef } from 'react'

/**
 * For a row of tabs or sections that scrolls sideways: the selected one stays in sight, at the start and whenever it changes
 * (a link, a remembered tab). Only the row moves, never the page, so not `scrollIntoView`.
 */
export function useSelectedInSight<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const row = ref.current
    if (!row) return
    const show = () => {
      const selected = row.querySelector('[data-state="active"], [aria-current="page"]')?.getBoundingClientRect()
      if (!selected) return
      const box = row.getBoundingClientRect()
      row.scrollLeft += selected.left + selected.width / 2 - (box.left + box.width / 2) // the browser stops at both ends
    }
    show()
    const watch = new MutationObserver(show)
    watch.observe(row, { subtree: true, attributeFilter: ['data-state', 'aria-current'] })
    return () => watch.disconnect()
  }, [])
  return ref
}
