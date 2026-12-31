import { Slider as RadixSlider } from 'radix-ui'
import { cx } from '../../lib/cx'
import styles from './Slider.module.css'

/**
 * Design system §4 Slider (task K.2): a size set by sliding, for people who would rather see it than type it. `onChange` runs while it moves, `onCommit` once when it is let go (one Undo step); `onCancel` when the finger turned out to be scrolling the page: put the value back. Arrow keys move one step, Page Up and Down ten.
 */
export function Slider({ value, onChange, onCommit, onCancel, min, max, step = 1, valueText, disabled, className, 'aria-label': ariaLabel }: {
  value: number
  onChange: (value: number) => void
  onCommit?: (value: number) => void
  onCancel?: () => void
  min: number
  max: number
  step?: number
  /** What a screen reader says for the value: "148 cm". */
  valueText: string
  disabled?: boolean
  className?: string
  'aria-label': string
}) {
  const at = Math.min(max, Math.max(min, value))
  return (
    <RadixSlider.Root className={cx(styles.root, className)} value={[at]} min={min} max={max} step={step} disabled={disabled}
      onValueChange={([v]) => onChange(v!)} onValueCommit={([v]) => onCommit?.(v!)} onPointerCancel={onCancel}>
      <RadixSlider.Track className={styles.track}><RadixSlider.Range className={styles.range} /></RadixSlider.Track>
      <RadixSlider.Thumb className={styles.thumb} aria-label={ariaLabel} aria-valuetext={valueText} />
    </RadixSlider.Root>
  )
}
