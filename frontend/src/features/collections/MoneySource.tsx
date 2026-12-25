import { Link } from 'react-router'
import { SCREENS, usePermission } from '../auth/permissions'
import styles from '../../shared/ui/page.module.css'

/** Where money came from: the number of a credit note (its page) or a receipt (found in the Receipts list), as a link when the person may open it. */
export function MoneySource({ creditNoteId, number }: { creditNoteId: number | null; number: string }) {
  const canSeeNotes = usePermission(SCREENS.creditNotes, 'view')
  const canSeeReceipts = usePermission(SCREENS.receipts, 'view')
  if (creditNoteId !== null ? !canSeeNotes : !canSeeReceipts) return number
  return <Link className={styles.link} to={creditNoteId !== null ? `/credit-notes/${creditNoteId}` : `/receipts?search=${encodeURIComponent(number)}`}>{number}</Link>
}
