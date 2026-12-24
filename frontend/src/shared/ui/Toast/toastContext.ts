import { createContext, useContext } from 'react'

export type ToastTone = 'success' | 'error' | 'info'

export interface ToastInput {
  tone: ToastTone
  title: string
  description?: string
  /** Takes the place of the message shown with the same `instead`: taps in a row leave one, not a stack over the buttons. Its button brings that one back, so nothing is lost (task F.52). */
  instead?: string
  /** A button in the toast, for example Undo. Such a toast stays a little longer. */
  action?: { label: string; onClick: () => void }
}

export type ShowToast = (toast: ToastInput) => void

export const ToastContext = createContext<ShowToast | null>(null)

/** Show a toast: `toast({ tone: 'success', title: 'Quotation sent' })`. Errors stay until closed. */
export function useToast(): ShowToast {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast must be used inside <ToastProvider>')
  return show
}
