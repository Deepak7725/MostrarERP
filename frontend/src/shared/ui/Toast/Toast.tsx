import { useCallback, useState, type ReactNode } from 'react'
import { Toast as RadixToast } from 'radix-ui'
import { CircleCheck, CircleExclamationPoint, Info, X } from 'lucide-react'
import { cx } from '../../lib/cx'
import { ToastContext, type ShowToast, type ToastInput } from './toastContext'
import styles from './Toast.module.css'

interface ToastItem extends ToastInput {
  id: number
  /** The message whose place it took. */
  before?: ToastItem
}

const ICONS = { success: CircleCheck, error: CircleExclamationPoint, info: Info }

let nextId = 1

/** How long a success or info toast stays, and how many show at once (owner's choice, 30 Nov 2026). */
export const TOAST_MS = 3000
export const MAX_TOASTS = 3
/** A toast with a button (Undo) stays longer, so there is time to press it. */
export const ACTION_TOAST_MS = 12000
/** Task F.8 (owner, 18 Dec 2026): errors also go by themselves, after longer, so they never follow the person to the next page. */
export const ERROR_TOAST_MS = 8000

/**
 * Design system §4 Toast: bottom-right stack of at most three (the oldest leaves first); success and info go after 3 s,
 * errors after 8 s, one with a button (Undo) after 12 s (× closes any sooner). Wrap the app once. Our own timer, not Radix's: Radix pauses on window blur, so toasts shown
 * while the window was not focused never went away.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const remove = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), [])
  const show = useCallback<ShowToast>((t) => {
    const id = nextId++
    const again = (x: ToastItem) => (!!t.instead && x.instead === t.instead) || (!t.action && !x.action && x.title === t.title && x.description === t.description) // tapped again: one message, not a stack
    setItems((list) => [...list.filter((x) => !again(x)), { ...t, id, before: (t.instead ? list.find(again) : undefined) ?? (t as ToastItem).before }].slice(-MAX_TOASTS))
    setTimeout(() => remove(id), t.action ? ACTION_TOAST_MS : t.tone === 'error' ? ERROR_TOAST_MS : TOAST_MS)
  }, [remove])

  return (
    <ToastContext.Provider value={show}>
      <RadixToast.Provider swipeDirection="right" label="Notification">
        {children}
        {items.map((t) => {
          const Icon = ICONS[t.tone]
          return (
            <RadixToast.Root
              key={t.id}
              className={cx(styles.toast, styles[t.tone])}
              duration={Infinity}
              type={t.tone === 'error' ? 'foreground' : 'background'}
              onOpenChange={(open) => !open && remove(t.id)}
            >
              <Icon className={styles.icon} size={18} aria-hidden="true" />
              <div className={styles.text}>
                <RadixToast.Title className={styles.title}>{t.title}</RadixToast.Title>
                {t.description && <RadixToast.Description className={styles.description}>{t.description}</RadixToast.Description>}
              </div>
              {t.action && (
                <RadixToast.Action
                  className={styles.action}
                  altText={t.action.label}
                  onClick={() => {
                    t.action?.onClick()
                    remove(t.id)
                    if (t.before) show(t.before)
                  }}
                >
                  {t.action.label}
                </RadixToast.Action>
              )}
              <RadixToast.Close className={styles.close} aria-label="Close">
                <X size={16} aria-hidden="true" />
              </RadixToast.Close>
            </RadixToast.Root>
          )
        })}
        <RadixToast.Viewport data-messages className={styles.viewport} />
      </RadixToast.Provider>
    </ToastContext.Provider>
  )
}
