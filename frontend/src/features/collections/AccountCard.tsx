import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { IndianRupee, Undo2 } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, KeyValueList, State } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { ApiError } from '../../shared/api/http'
import { SCREENS, usePermission } from '../auth/permissions'
import { accountKey, getAccount } from './collectionsApi'
import { CreditRefundList, PayBackDialog } from './CreditRefunds'
import styles from '../../shared/ui/page.module.css'

/** The customer page's money card (task 4.2): free credit, the open invoices and the credit paid back (task H.3); owed and overdue are in the page's heading. `onReceive`: Receive payment, when it is not the page's main button. */
export function AccountCard({ customerId, onReceive }: { customerId: number; onReceive?: () => void }) {
  const { data: account, isLoadingError: isError, error } = useQuery({ queryKey: accountKey(customerId), queryFn: ({ signal }) => getAccount(customerId, signal) })
  const canSeeReceipts = usePermission(SCREENS.receipts, 'view')
  const canPayBack = usePermission(SCREENS.receipts, 'create')
  const [payingBack, setPayingBack] = useState(false)
  const notMine = error instanceof ApiError && error.status === 404 // task F.50: outside this person's Outstanding records
  return (
    <Card>
      <CardHeader
        title="Money"
        actions={onReceive && !notMine && <Button variant="secondary" size="sm" icon={<IndianRupee />} onClick={onReceive}>Receive payment</Button>}
      />
      <CardBody>
        {notMine ? (
          <p className={styles.meta}>Only the people responsible for this customer can see their money.</p>
        ) : isError ? (
          <State kind="error" title="Could not load what is owed" />
        ) : (
          <div className={styles.stack}>
            <KeyValueList
              rows={[
                { label: 'Free credit', value: account ? formatINR(account.credit) : '…' },
              ]}
            />
            {account && account.credit > 0 && canPayBack && (
              <div className={styles.lineActions}>
                <Button variant="secondary" size="sm" icon={<Undo2 />} onClick={() => setPayingBack(true)}>Pay back credit</Button>
              </div>
            )}
            {account && account.openInvoices.length > 0 && (
              <ul className={styles.plainList} aria-label="Open invoices">
                {account.openInvoices.map((i) => (
                  <li key={i.id} className={styles.person}>
                    <span>{i.canOpen ? <Link className={styles.link} to={`/invoices/${i.id}`}>{i.number}</Link> : i.number} · {formatINR(i.balance)}</span>
                    <span className={styles.meta}>Due {formatDate(i.dueDate)}{i.daysOverdue > 0 ? ` · ${i.daysOverdue} days late` : ''}</span>
                  </li>
                ))}
              </ul>
            )}
            {canSeeReceipts && <CreditRefundList customerId={customerId} />}
          </div>
        )}
      </CardBody>
      {payingBack && account && <PayBackDialog account={account} onClose={() => setPayingBack(false)} />}
    </Card>
  )
}
