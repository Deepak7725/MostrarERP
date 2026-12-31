import { useState } from 'react'
import { Field, Slider } from '../../../shared/ui'
import { LengthInput } from '../../../shared/length/LengthField'
import { formatLength, useLengthUnit } from '../../../shared/length/lengthUnit'
import type { UnitValues } from '../siteDesignSchema'
import type { Sized } from './shelves'
import styles from './Counter.module.css'

/**
 * One size, slid or typed. It stops at the last size that fits and says why right there, until the counter changes again. While it slides only the picture changes
 * (`onDraft`); letting go writes it once (`onApply`), so one slide is one Undo.
 */
export function SizeSlider({ label, value, min, max, fit, unit: u, words, onDraft, onApply }: {
  label: string
  value: number
  min: number
  max: number
  /** The unit at the size nearest to this one that fits. */
  fit: (mm: number) => Sized
  /** The unit as it is now. */
  unit: UnitValues
  words: (text: string) => string
  onDraft: (unit: UnitValues | null) => void
  onApply: (unit: UnitValues) => void
}) {
  const unit = useLengthUnit()
  const [sliding, setSliding] = useState<number | null>(null)
  const [stopped, setStopped] = useState<{ why: string; at: number; of: string } | null>(null)
  const [typed, setTyped] = useState<number | null>(null)
  const show = (mm: number, letGo = false) => {
    const s = fit(Math.min(max, Math.max(min, mm)))
    const why = s.why ?? (mm > max ? `The most here is ${max} mm.` : mm < min ? `The least here is ${min} mm.` : null)
    const of = JSON.stringify(s.value === value ? u : s.unit)
    // Letting go gives the size where it stopped, which fits: the reason stays.
    setStopped((was) => (why ? { why, at: s.value, of } : letGo && was?.at === s.value ? { ...was, of } : null))
    return s
  }
  const apply = (mm: number) => {
    const s = show(mm, true)
    setSliding(null)
    setTyped(null)
    if (s.value === value) onDraft(null)
    else onApply(s.unit)
  }
  const enter = () => { if (typed !== null && Number.isFinite(typed) && typed !== value) apply(typed); else setTyped(null) }
  const at = sliding ?? value
  const why = stopped?.at === at && (sliding !== null || stopped.of === JSON.stringify(u)) ? words(stopped.why) : null
  return (
    <div className={styles.size}>
      <Field label={`${label} (${unit})`} className={styles.sizeBox}>
        <LengthInput unit={unit} valueMm={at} onChangeMm={setTyped} onBlur={enter} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
      </Field>
      <Slider aria-label={label} className={styles.sizeSlider} min={min} max={Math.max(min, max)} step={10} value={at} valueText={formatLength(at, unit)}
        onChange={(mm) => {
          const s = show(mm)
          setSliding(s.value === value ? null : s.value)
          onDraft(s.value === value ? null : s.unit)
        }}
        onCommit={apply}
        onCancel={() => {
          setSliding(null)
          setStopped(null)
          onDraft(null)
        }} />
      <p className={styles.sizeWhy} role="status">{why}</p>
    </div>
  )
}
