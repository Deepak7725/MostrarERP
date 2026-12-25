import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { Pencil, Trash2 } from 'lucide-react'
import { SCREENS, usePermission } from '../auth/permissions'
import {
  Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, KeyValueList, NextStep, RecordHeader, Tabs, TabsContent, TabsList, TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { deleteExpense, EXPENSES_KEY, expenseKey, getExpense } from './payablesApi'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

/** One expense (/expenses/:id): details, a photo of the bill under Files, and Activity. */
export function ExpensePage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canSee = usePermission(SCREENS.expenses, 'view')
  const canAdd = usePermission(SCREENS.expenses, 'create')
  const [deleting, setDeleting] = useState(false)
  const { data: x, isLoadingError: isError, error } = useQuery({ queryKey: expenseKey(id), queryFn: ({ signal }) => getExpense(id, signal) })

  if (isError) return <RecordError title="Could not open this expense" error={error} />
  if (!x || !canSee) return <PageSkeleton />

  const rows: KeyValue[] = [
    { label: 'GST included', value: x.gstAmount == null ? '—' : formatINR(x.gstAmount) },
    { label: 'Paid by', value: x.mode ?? '—' },
    { label: 'Paid to', value: x.paidTo ?? '—' },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Expenses', to: '/expenses' }, { label: x.head }]} />
      <RecordHeader
        title={x.head}
        facts={[
          { label: 'Amount', value: formatINR(x.amount) },
          { label: 'Date', value: formatDate(x.expenseDate) },
          Boolean(x.paidTo) && { label: 'Paid to', value: x.paidTo },
        ]}
        actions={
          <>
            {x.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/expenses/${x.id}/edit`)}>Edit</Button>}
            {x.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDeleting(true)}>Delete</Button>}
          </>
        }
      />
      <NextStep
        state={{ kind: 'done', text: 'The expense is saved. A photo of the bill can go under Files.' }}
        action={canAdd && <Button asChild><Link to="/expenses/new">New expense</Link></Button>}
      />
      <DetailLayout
        main={
          <Card>
            <CardBody>
              <Tabs remember="expense" defaultValue="files">
                <TabsList aria-label="Expense">
                  <TabsTrigger value="files">Files</TabsTrigger>
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                </TabsList>
                <TabsContent value="files"><RecordAttachments type="expense" id={x.id} /></TabsContent>
                <TabsContent value="activity"><RecordActivity type="expense" id={x.id} /></TabsContent>
              </Tabs>
            </CardBody>
          </Card>
        }
        aside={
          <div className={styles.stack}>
            <Card>
              <CardHeader title="Details" />
              <CardBody><KeyValueList rows={rows} /></CardBody>
            </Card>
            {x.note && (
              <Card>
                <CardHeader title="Note" />
                <CardBody><p className={styles.notes}>{x.note}</p></CardBody>
              </Card>
            )}
          </div>
        }
      />
      {deleting && (
        <ConfirmDelete
          title="Delete this expense?"
          description="It disappears from the lists; the audit log keeps it."
          action="Delete expense"
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deleteExpense(x.id)
            await queryClient.invalidateQueries({ queryKey: EXPENSES_KEY })
            toast({ tone: 'success', title: 'Expense deleted' })
            void navigate('/expenses')
          }}
        />
      )}
    </>
  )
}
