import { useEffect, useEffectEvent } from 'react'
import { X } from 'lucide-react'
import { Button } from '../../../shared/ui'
import { ACTION_TOAST_MS, ERROR_TOAST_MS, TOAST_MS } from '../../../shared/ui/Toast/Toast'
import type { ToastInput } from '../../../shared/ui/Toast/toastContext'
import styles from './Counter.module.css'

/** The one message of the counter's screen, low on the picture where no button is; the next change or Undo takes it away. */
export function Message({ message, onClose }: { message: ToastInput | null; onClose: () => void }) {
  const close = useEffectEvent(onClose)
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => close(), message.action ? ACTION_TOAST_MS : message.tone === 'error' ? ERROR_TOAST_MS : TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [message])
  return (
    <div className={styles.message} role="status">
      {message && (
        <div className={styles.messageBox} data-tone={message.tone}>
          <p><strong>{message.title}</strong>{message.description && <span>{message.description}</span>}</p>
          {message.action && <Button size="sm" onClick={() => { onClose(); message.action!.onClick() }}>{message.action.label}</Button>}
          <Button variant="ghost" size="sm" iconOnly icon={<X />} aria-label="Close" onClick={onClose} />
        </div>
      )}
    </div>
  )
}
