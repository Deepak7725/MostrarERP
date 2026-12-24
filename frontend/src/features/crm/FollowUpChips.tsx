import { Button } from '../../shared/ui'
import { addDays } from '../quotations/quotationSchema'
import { todayIst } from './leadsApi'
import styles from './Leads.module.css'

const CHOICES = [{ label: 'Tomorrow', days: 1 }, { label: '3 days', days: 3 }, { label: '1 week', days: 7 }]

/** One-tap dates under a "Next follow-up" date box. */
export const FollowUpChips = ({ onPick }: { onPick: (date: string) => void }) => <DateChips label="Quick follow-up dates" choices={CHOICES} onPick={onPick} />

/** One-tap dates under a date box, counted from today in India. */
export function DateChips({ label, choices, onPick }: { label: string; choices: { label: string; days: number }[]; onPick: (date: string) => void }) {
  return (
    <div role="group" aria-label={label} className={styles.quickDates}>
      {choices.map((c) => <Button key={c.days} size="sm" onClick={() => onPick(addDays(todayIst(), c.days))}>{c.label}</Button>)}
    </div>
  )
}
