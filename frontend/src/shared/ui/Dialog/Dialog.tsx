import type { ReactNode } from 'react'
import { Dialog as RadixDialog } from 'radix-ui'
import { X } from 'lucide-react'
import { cx } from '../../lib/cx'
import styles from './Dialog.module.css'

export interface DialogProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Element that opens the dialog (for example a Button). */
  trigger?: ReactNode
  title: string
  description?: ReactNode
  /** Buttons, aligned to the end. Destructive confirms use a danger button with a specific verb. */
  footer?: ReactNode
  /** 720px instead of 480px. */
  wide?: boolean
  children?: ReactNode
}

/** Design system §4 Dialog: scrim, raised surface, 14px radius, focus trapped, Esc closes. */
export function Dialog({ open, onOpenChange, trigger, title, description, footer, wide = false, children }: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={styles.overlay} />
        <RadixDialog.Content
          className={cx(styles.content, wide && styles.wide)}
          onOpenAutoFocus={(e) => {
            // Start on the first field (or footer button for confirms), not on the close button.
            const first = (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>(
              `.${styles.body} :is(input, select, textarea):not(:disabled), .${styles.footer} button:not(:disabled)`,
            )
            if (first) {
              e.preventDefault()
              first.focus()
            }
          }}
        >
          <header className={styles.header}>
            <div>
              <RadixDialog.Title className={styles.title}>{title}</RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className={styles.description}>{description}</RadixDialog.Description>
              ) : (
                <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close className={styles.close} aria-label="Close">
              <X size={18} aria-hidden="true" />
            </RadixDialog.Close>
          </header>
          {children && <div className={styles.body}>{children}</div>}
          {footer && <footer className={styles.footer}>{footer}</footer>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

/** Wrap a button so it closes the dialog when clicked (for Cancel). */
export const DialogClose = RadixDialog.Close
