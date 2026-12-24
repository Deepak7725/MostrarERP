import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { RadioGroup } from 'radix-ui'
import { Check } from 'lucide-react'
import { cx } from '../../lib/cx'
import styles from './PictureTiles.module.css'

export interface PictureTile<T extends string> {
  value: T
  label: string
  /** An SVG; it fills the tile's picture box. */
  picture: ReactNode
  /** A second, quieter line under the name. */
  meta?: string
}

/**
 * Design system §4 Picture tiles (task F.53): pick one of a few things by its picture, for people who read little. A radio
 * group drawn as tiles: the picture first, a short name under it, a tick and a gold border on the picked one.
 */
export function PictureTiles<T extends string>({ options, value, onChange, 'aria-label': ariaLabel, className }: {
  options: PictureTile<T>[]
  value: T
  onChange: (value: T) => void
  'aria-label': string
  className?: string
}) {
  return (
    <RadioGroup.Root className={cx(styles.group, className)} value={value} onValueChange={(v) => onChange(v as T)} aria-label={ariaLabel} orientation="horizontal">
      {options.map((o) => (
        <RadioGroup.Item key={o.value} value={o.value} className={styles.tile}>
          <span className={styles.picture} aria-hidden="true">{o.picture}</span>
          <span className={styles.name}>{o.label}</span>
          {o.meta && <span className={styles.meta}>{o.meta}</span>}
          <RadioGroup.Indicator className={styles.tick}><Check aria-hidden="true" /></RadioGroup.Indicator>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}

/** The same tile as a button that does something at once (add this unit). */
export function PictureButton({ picture, label, className, ...rest }: { picture: ReactNode; label: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'type'>) {
  return (
    <button type="button" className={cx(styles.tile, className)} {...rest}>
      <span className={styles.picture} aria-hidden="true">{picture}</span>
      <span className={styles.name}>{label}</span>
    </button>
  )
}
