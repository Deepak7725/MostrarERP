import { Button } from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import { paiseText } from './receiptRules'
import styles from './FullBalanceButton.module.css'

/** Under the Amount box: fills in all that is owed with one tap. Not shown when nothing is owed. */
export function FullBalanceButton({ amount, onFill }: { amount: number; onFill: (text: string) => void }) {
  const text = paiseText(amount)
  if (!(Number(text) > 0)) return null
  return <Button size="sm" className={styles.button} onClick={() => onFill(text)}>Full balance {formatINR(Number(text))}</Button>
}
