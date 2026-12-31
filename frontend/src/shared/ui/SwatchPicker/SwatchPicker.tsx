import { RadioGroup } from 'radix-ui'
import { cx } from '../../lib/cx'
import { useFieldControl } from '../Field/fieldContext'
import styles from './SwatchPicker.module.css'

export interface SwatchOption {
  id: number
  name: string
  /** "#RRGGBB" from the palette; for the default swatch any CSS background, such as two colours half and half. */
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
  defaultTrue = false,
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
  /** Shows `defaultSwatch` in its true colour with a dashed ring, not faded: where people match it with the picture beside it (the counter screen). */
  defaultTrue?: boolean
  'aria-label': string
  className?: string
}) {
  const { id, 'aria-describedby': describedBy } = useFieldControl()
  const picked = options.find((o) => o.id === value)
  const standard = `${defaultLabel}${defaultSwatch ? `: ${defaultSwatch.name}` : ''}`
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
        <RadioGroup.Item value="" className={cx(styles.swatch, defaultTrue ? styles.trueColour : styles.inherit)} aria-label={standard} title={standard}>
          {/* The colour is data from the palette, so it is set inline. */}
          <span className={styles.fill} style={defaultSwatch ? { background: defaultSwatch.hex } : undefined} />
        </RadioGroup.Item>
        {options.map((o) => (
          <RadioGroup.Item key={o.id} value={String(o.id)} className={styles.swatch} aria-label={o.name} title={o.name}>
            <span className={styles.fill} style={{ background: o.hex }} />
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      <span className={styles.name} aria-hidden="true">{picked ? picked.name : standard}</span>
    </div>
  )
}
