import { useState, type RefObject } from 'react'

/** The button of the menu this element sits in: a menu's items are gone by the time the box they opened closes. */
const menuButton = (el: Element | null): HTMLElement | null =>
  document.getElementById(el?.closest('[role="menu"]')?.getAttribute('aria-labelledby') ?? '')

/**
 * For Radix's `onCloseAutoFocus` on a box opened without a Radix trigger (task H.5): the focus goes back to what opened it, or to
 * its menu's button, or to the page when both are gone. It never takes the focus from a field that got it in the meantime.
 */
export function useReturnFocus(open: boolean, returnTo?: RefObject<HTMLElement | null>) {
  const [seen, setSeen] = useState<{ open: boolean; opener: Element | null }>({ open: false, opener: null })
  // Read while rendering: an autofocused field in the box takes the focus before any effect runs.
  if (seen.open !== open) setSeen({ open, opener: open ? document.activeElement : seen.opener })

  return (e: Event) => {
    e.preventDefault()
    const lost = () => !document.activeElement || document.activeElement === document.body
    const { opener } = seen
    for (const el of [returnTo?.current, opener === document.body ? null : opener, menuButton(opener), document.getElementById('content')]) {
      if (!lost()) return
      if (el instanceof HTMLElement && el.isConnected) el.focus({ preventScroll: el.id === 'content' })
    }
  }
}
