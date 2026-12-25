import type { ReactNode } from 'react'
import { Dialog as RadixDialog } from 'radix-ui'
import { X } from 'lucide-react'
import { useReturnFocus } from '../../hooks/useReturnFocus'
import { cx } from '../../lib/cx'
import styles from './Drawer.module.css'

export interface DrawerProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger?: ReactNode
  title: string
  /** Hide the title visually (still announced). Used by the mobile navigation. */
  hideTitle?: boolean
  side?: 'left' | 'right'
  /** Default 400px; the navigation drawer passes the sidebar width. */
  width?: string
  /** Remove inner padding and the header (the content brings its own). */
  bare?: boolean
  className?: string
  children: ReactNode
}

/** Design system §4 Drawer: a panel that slides in from the side (mobile navigation, quick-view panels). */
export function Drawer({
  open,
  onOpenChange,
  trigger,
  title,
  hideTitle = false,
  side = 'right',
  width,
  bare = false,
  className,
  children,
}: DrawerProps) {
  const giveFocusBack = useReturnFocus(!!open)
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={styles.overlay} />
        <RadixDialog.Content
          className={cx(styles.panel, styles[side], bare && styles.bare, className)}
          onCloseAutoFocus={trigger ? undefined : giveFocusBack}
          style={width ? { width: `min(${width}, 100vw - 3rem)` } : undefined}
        >
          <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
          {bare ? (
            <RadixDialog.Title className="sr-only">{title}</RadixDialog.Title>
          ) : (
            <header className={styles.header}>
              <RadixDialog.Title className={cx(styles.title, hideTitle && 'sr-only')}>{title}</RadixDialog.Title>
              <RadixDialog.Close className={styles.close} aria-label="Close">
                <X size={18} aria-hidden="true" />
              </RadixDialog.Close>
            </header>
          )}
          <div className={styles.body}>{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
