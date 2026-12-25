import { useState } from 'react'
import { Popover } from 'radix-ui'
import { CalendarDays, Check, ChevronDown } from 'lucide-react'
import { datesText, quickLabel, quickRanges, rangeProblem, rangeText, todayIst, type DateRangeValue } from '../../lib/dateRange'
import { Field } from '../Field/Field'
import { useFieldControl } from '../Field/fieldContext'
import { Input } from '../Field/inputs'
import styles from './DateRange.module.css'

/**
 * Design system §4 Date range: one box for "from" and "to" in a list's toolbar. It opens the quick choices and two date boxes.
 * Typed dates are used as soon as they make sense; until then the list keeps its dates and the panel says why.
 */
export function DateRange({ label = 'Dates', from, to, onChange, bothNeeded = false }: DateRangeValue & {
  /** Which dates: "Invoice date". Read out with the choice. */
  label?: string
  onChange: (range: DateRangeValue) => void
  /** The page cannot do without dates (Reports): no "All dates". */
  bothNeeded?: boolean
}) {
  const { id } = useFieldControl()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<DateRangeValue>({ from, to })
  const today = todayIst()
  const chosen = quickLabel({ from, to }, today)
  const problem = rangeProblem(draft, bothNeeded)
  const type = (patch: Partial<DateRangeValue>) => {
    const next = { ...draft, ...patch }
    setDraft(next)
    if (!rangeProblem(next, bothNeeded)) onChange(next)
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setDraft({ from, to })
        setOpen(o)
      }}
    >
      <Popover.Trigger asChild>
        <button id={id} type="button" className={styles.trigger} aria-label={`${label}: ${rangeText({ from, to }, today)}`}>
          <CalendarDays size={16} aria-hidden="true" />
          <span className={styles.text}>{rangeText({ from, to }, today)}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className={styles.panel} align="start" sideOffset={6} collisionPadding={16} aria-label={label}>
          <div role="group" aria-label="Quick choices">
            {quickRanges(today).filter((q) => q.from || !bothNeeded).map((q) => (
              <button
                key={q.label}
                type="button"
                className={styles.choice}
                aria-pressed={q.label === chosen}
                onClick={() => {
                  onChange({ from: q.from, to: q.to })
                  setOpen(false)
                }}
              >
                <Check size={14} aria-hidden="true" className={styles.tick} />
                <span>{q.label}</span>
                {q.from && <span className={styles.dates}>{datesText(q)}</span>}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Choose dates" className={styles.own}>
            <p className={styles.ownTitle}>Choose dates</p>
            <div className={styles.boxes}>
              <Field label="From">
                <Input type="date" value={draft.from} onChange={(e) => type({ from: e.target.value })} />
              </Field>
              <Field label="To">
                <Input type="date" value={draft.to} onChange={(e) => type({ to: e.target.value })} />
              </Field>
            </div>
            {problem && <p role="alert" className={styles.problem}>{problem}</p>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
