/**
 * Task E.3 (short keypad on tablets and phones), for every number box in the app at once:
 * - a number box (inputmode numeric/decimal, or type=number) shows "Next" on the keypad, or "Done" on the last box;
 * - Enter in a number box moves to the next box of the same form or dialog; on the last box Enter works as before (saves);
 * - on a touch screen, the box being typed is scrolled back into view when the keypad (or a sticky bar) covers it.
 * Number boxes already open the number keypad through inputMode (NumberInput, MoneyInput, LengthInput and the rest).
 */

const NEXT = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]), select, textarea'

export function isNumberBox(el: EventTarget | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false
  const mode = el.inputMode || el.getAttribute('inputmode')
  return mode === 'numeric' || mode === 'decimal' || el.type === 'number'
}

/** The box after this one in its form or dialog (or page), skipping disabled, read-only and hidden ones. */
export function nextBox(el: HTMLInputElement): HTMLElement | null {
  const scope = el.form ?? el.closest('[role=dialog], main') ?? el.ownerDocument.body
  const boxes = Array.from(scope.querySelectorAll<HTMLInputElement>(NEXT)).filter(
    (b) => b === el || (!b.disabled && !b.readOnly && b.tabIndex >= 0 && b.getClientRects().length > 0),
  )
  return boxes[boxes.indexOf(el) + 1] ?? null
}

/** Starts the behaviour for the whole page; returns a function that stops it. Call once at start-up. */
export function installNumberKeys(doc: Document = document): () => void {
  const win = doc.defaultView ?? window
  const touch = () => win.matchMedia('(pointer: coarse)').matches

  const onFocus = (e: FocusEvent) => {
    const el = e.target
    if (!isNumberBox(el)) return
    el.setAttribute('enterkeyhint', nextBox(el) ? 'next' : 'done')
    if (touch()) keepInView(el, win)
  }

  const onKey = (e: KeyboardEvent) => {
    const el = e.target
    if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !isNumberBox(el)) return
    const next = nextBox(el)
    if (!next) return // last box: Enter saves, as before
    e.preventDefault()
    next.focus()
    if (next instanceof HTMLInputElement && isNumberBox(next)) next.select()
  }

  doc.addEventListener('focusin', onFocus)
  doc.addEventListener('keydown', onKey)
  return () => {
    doc.removeEventListener('focusin', onFocus)
    doc.removeEventListener('keydown', onKey)
  }
}

/** After the keypad opens, scroll the box to the middle of what is still visible if it sits under the keypad or a sticky bar. */
function keepInView(el: HTMLElement, win: Window) {
  const vv = win.visualViewport
  let done = false
  const check = () => {
    if (done) return
    done = true
    vv?.removeEventListener('resize', check)
    if (el.ownerDocument.activeElement !== el) return
    const r = el.getBoundingClientRect()
    const top = vv?.offsetTop ?? 0
    const bottom = top + (vv?.height ?? win.innerHeight)
    // 72 px: room for the sticky Save bar at the bottom and the top bar
    if (r.top < top + 72 || r.bottom > bottom - 72) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  vv?.addEventListener('resize', check)
  win.setTimeout(check, 400) // keypad already open (moving between boxes) or no resize event
}
