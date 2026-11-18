import { useCallback, useState, type ReactNode } from 'react'
import { Toast as RadixToast } from 'radix-ui'
import { CircleCheck, CircleExclamationPoint, Info, X } from 'lucide-react'
import { cx } from '../../lib/cx'
import { ToastContext, type ShowToast, type ToastInput } from './toastContext'
import styles from './Toast.module.css'

interface ToastItem extends ToastInput {
  id: number
}

const ICONS = { success: CircleCheck, error: CircleExclamationPoint, info: Info }

let nextId = 1

/** Design system §4 Toast: bottom-right stack, auto-dismiss after 5s except errors. Wrap the app once. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const show = useCallback<ShowToast>((t) => setItems((list) => [...list, { ...t, id: nextId++ }]), [])
  const remove = (id: number) => setItems((list) => list.filter((t) => t.id !== id))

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
              duration={t.tone === 'error' ? Infinity : 5000}
              type={t.tone === 'error' ? 'foreground' : 'background'}
              onOpenChange={(open) => !open && remove(t.id)}
            >
              <Icon className={styles.icon} size={18} aria-hidden="true" />
              <div className={styles.text}>
                <RadixToast.Title className={styles.title}>{t.title}</RadixToast.Title>
                {t.description && <RadixToast.Description className={styles.description}>{t.description}</RadixToast.Description>}
              </div>
              <RadixToast.Close className={styles.close} aria-label="Close">
                <X size={16} aria-hidden="true" />
              </RadixToast.Close>
            </RadixToast.Root>
          )
        })}
        <RadixToast.Viewport className={styles.viewport} />
      </RadixToast.Provider>
    </ToastContext.Provider>
  )
}
