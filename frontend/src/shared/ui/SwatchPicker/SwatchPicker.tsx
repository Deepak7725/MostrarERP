import { RadioGroup } from 'radix-ui'
import { cx } from '../../lib/cx'
import { useFieldControl } from '../Field/fieldContext'
import styles from './SwatchPicker.module.css'

export interface SwatchOption {
  id: number
  name: string
  /** "#RRGGBB" from the palette. */
  hex: string
}

/**
 * Design system §4 Swatch picker (task D.4): pick a palette colour with one tap. The first swatch is "use the default"
 * (the theme's colour, shown faded); the name of the picked colour shows under the row. Arrow keys move between swatches.
 * The palette is the only source of colours (docs/06 §5.5): there is no free colour picking.
 */
export function SwatchPicker({
  options,
  value,
  onChange,
  defaultLabel = 'Theme',
  defaultSwatch,
  'aria-label': ariaLabel,
  className,
}: {
  options: SwatchOption[]
  value: number | null
  onChange: (value: number | null) => void
  /** What "no pick" means, for example "Theme" or "Shop". */
  defaultLabel?: string
  /** The colour "no pick" gives, when there is one. */
  defaultSwatch?: SwatchOption | null
  'aria-label': string
  className?: string
}) {
  const { id, 'aria-describedby': describedBy } = useFieldControl()
  const picked = options.find((o) => o.id === value)
  const shown = picked ? picked.name : `${defaultLabel}${defaultSwatch ? `: ${defaultSwatch.name}` : ''}`
  return (
    <div className={cx(styles.wrap, className)}>
      <RadioGroup.Root
        className={styles.group}
        value={value === null ? '' : String(value)}
        onValueChange={(v) => onChange(v === '' ? null : Number(v))}
        id={id}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        orientation="horizontal"
        loop
      >
        <RadioGroup.Item value="" className={cx(styles.swatch, styles.inherit)} aria-label={shown} title={shown}>
          {/* The colour is data from the palette, so it is set inline. */}
          <span className={styles.fill} style={defaultSwatch ? { background: defaultSwatch.hex } : undefined} />
        </RadioGroup.Item>
        {options.map((o) => (
          <RadioGroup.Item key={o.id} value={String(o.id)} className={styles.swatch} aria-label={o.name} title={o.name}>
            <span className={styles.fill} style={{ background: o.hex }} />
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      <span className={styles.name} aria-hidden="true">{shown}</span>
    </div>
  )
}
