import type { ReactNode, RefObject } from 'react'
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
  /** As big as the screen allows (the whole screen on a phone): a live picture with many choices beside it (task F.53). */
  roomy?: boolean
  /** The footer stays in sight while the box scrolls (a picture and choices taller than a phone, task F.52). */
  stickyFooter?: boolean
  /**
   * Makes the body and footer one form, so Enter in a field saves: give the footer's main button `type="submit"`.
   * The submit never reaches a form on the page behind the dialog.
   */
  onSubmit?: () => void
  /** Without a trigger (opened from a menu): the button that gets the focus back on closing. */
  returnTo?: RefObject<HTMLElement | null>
  children?: ReactNode
}

/** Design system §4 Dialog: scrim, raised surface, 14px radius, focus trapped, Esc closes. */
export function Dialog({ open, onOpenChange, trigger, title, description, footer, wide = false, roomy = false, stickyFooter = false, onSubmit, returnTo, children }: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={styles.overlay} />
        <RadixDialog.Content
          className={cx(styles.content, wide && styles.wide, roomy && styles.roomy, stickyFooter && styles.stickyFooter)}
          onInteractOutside={(e) => e.preventDefault()} // a tap beside the box must not throw away what was typed (task F.48)
          onCloseAutoFocus={returnTo && ((e) => {
            e.preventDefault()
            returnTo.current?.focus()
          })}
          onOpenAutoFocus={(e) => {
            // Start on the first field (or footer button for confirms), not on the close button. `data-first` on a button
            // wins: for a box whose first footer button would lose work on Enter.
            const box = e.currentTarget as HTMLElement | null
            const first = box?.querySelector<HTMLElement>('[data-first]:not(:disabled)') ?? box?.querySelector<HTMLElement>(
              `.${styles.body} :is(input, select, textarea):not(:disabled, [hidden]), .${styles.footer} button:not(:disabled)`,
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
          {onSubmit ? (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onSubmit()
              }}
            >
              {children && <div className={styles.body}>{children}</div>}
              {footer && <footer className={styles.footer}>{footer}</footer>}
            </form>
          ) : (
            <>
              {children && <div className={styles.body}>{children}</div>}
              {footer && <footer className={styles.footer}>{footer}</footer>}
            </>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

/** Wrap a button so it closes the dialog when clicked (for Cancel). */
export const DialogClose = RadixDialog.Close
