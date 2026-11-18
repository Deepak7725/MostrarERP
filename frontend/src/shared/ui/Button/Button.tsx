import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Slot } from 'radix-ui'
import { cx } from '../../lib/cx'
import { Spinner } from '../Spinner/Spinner'
import styles from './Button.module.css'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'md' | 'sm'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shows a spinner, keeps the button's width and blocks clicks. */
  loading?: boolean
  /** Icon before the label (a Lucide icon element). */
  icon?: ReactNode
  /** Icon-only button: pass `icon` and an `aria-label`, no children. */
  iconOnly?: boolean
  /** Render the child element (for example a router Link) with button styles. */
  asChild?: boolean
}

/** Design system §4 Button: primary (one per area), secondary, ghost, danger; md 40px and sm 32px. */
export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  iconOnly = false,
  asChild = false,
  className,
  children,
  disabled,
  type,
  ref,
  ...rest
}: ButtonProps & { ref?: React.Ref<HTMLButtonElement> }) {
  const classes = cx(styles.button, styles[variant], styles[size], iconOnly && styles.iconOnly, loading && styles.loading, className)

  if (asChild) {
    return (
      <Slot.Root className={classes} {...rest}>
        {children}
      </Slot.Root>
    )
  }

  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      <span className={styles.content}>
        {icon && <span className={styles.icon}>{icon}</span>}
        {!iconOnly && children}
      </span>
      {loading && (
        <span className={styles.spinner}>
          <Spinner size={size === 'sm' ? 14 : 16} />
        </span>
      )}
    </button>
  )
}
