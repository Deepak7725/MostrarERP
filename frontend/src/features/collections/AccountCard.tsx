import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { IndianRupee } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, KeyValueList, State } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { ApiError } from '../../shared/api/http'
import { SCREENS, usePermission } from '../auth/permissions'
import { ReceivePaymentDialog } from './CollectionDialogs'
import { accountKey, getAccount } from './collectionsApi'
import styles from '../quotations/Quotations.module.css'

/** The customer page's money card (task 4.2): owed, overdue, credit, the open invoices and Receive payment. */
export function AccountCard({ customerId }: { customerId: number }) {
  const canReceive = usePermission(SCREENS.receipts, 'create')
  const [paying, setPaying] = useState(false)
  const { data: account, isLoadingError: isError, error } = useQuery({ queryKey: accountKey(customerId), queryFn: ({ signal }) => getAccount(customerId, signal) })
  const notMine = error instanceof ApiError && error.status === 404 // task F.50: outside this person's Outstanding records
  return (
    <Card>
      <CardHeader
        title="Money"
        actions={canReceive && !notMine && <Button variant="secondary" size="sm" icon={<IndianRupee />} onClick={() => setPaying(true)}>Receive payment</Button>}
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
                { label: 'Owed', value: account ? formatINR(account.owed) : '…' },
                { label: 'Overdue', value: account ? formatINR(account.overdue) : '…' },
                { label: 'Credit', value: account ? formatINR(account.credit) : '…' },
              ]}
            />
            {account && account.openInvoices.length > 0 && (
              <ul className={styles.partyList} aria-label="Open invoices">
                {account.openInvoices.map((i) => (
                  <li key={i.id} className={styles.person}>
                    <span><Link className={styles.link} to={`/invoices/${i.id}`}>{i.number}</Link> · {formatINR(i.balance)}</span>
                    <span className={styles.meta}>Due {formatDate(i.dueDate)}{i.daysOverdue > 0 ? ` · ${i.daysOverdue} days late` : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardBody>
      {paying && <ReceivePaymentDialog customerId={customerId} onClose={() => setPaying(false)} />}
    </Card>
  )
}
