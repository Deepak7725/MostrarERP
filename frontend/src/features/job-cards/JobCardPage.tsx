import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { FileDown, Pencil, Trash2 } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, KeyValueList, PageHeader, State, Tabs, TabsContent, TabsList,
  TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { SCREENS, usePermission } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import quotationStyles from '../quotations/Quotations.module.css'
import { saveProblem } from '../settings/saveProblem'
import {
  deleteJobCard, downloadJobCardPdf, getJobCard, getJobCardOptions, JOB_CARD_BADGE, JOB_CARD_OPTIONS_KEY, jobCardKey, jobCardStatusName, JOB_CARDS_KEY,
  type JobCard,
} from './jobCardsApi'

const styles = quotationStyles

/** One job card (/job-cards/:id): components, stages, Activity and Attachments; Print, Edit and Delete while Open. */
export function JobCardPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canPrint = usePermission(SCREENS.jobCards, 'print')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const { data: j, isError } = useQuery({ queryKey: jobCardKey(id), queryFn: ({ signal }) => getJobCard(id, signal) })
  const { data: options } = useQuery({ queryKey: JOB_CARD_OPTIONS_KEY, queryFn: ({ signal }) => getJobCardOptions(signal) })

  if (isError) return <State kind="error" title="Could not open this job card" description="It may not exist, or you may not have access to it." />
  if (!j || !options) return <PageSkeleton />

  const print = async () => {
    try {
      await downloadJobCardPdf(j.id)
    } catch {
      toast({ tone: 'error', title: 'Could not make the PDF. Try again.' })
    }
  }
  const remove = async () => {
    setBusy(true)
    try {
      await deleteJobCard(j.id, j.version)
      await queryClient.invalidateQueries({ queryKey: JOB_CARDS_KEY })
      queryClient.removeQueries({ queryKey: jobCardKey(j.id) })
      toast({ tone: 'success', title: `Job card ${j.number} deleted` })
      void navigate('/job-cards')
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'job card').message ?? 'Could not delete it. Try again.' })
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }

  const rows: KeyValue[] = [
    { label: 'Order', value: <Link className={styles.link} to={`/orders/${j.orderId}`}>{j.orderNumber}</Link> },
    { label: 'Customer', value: <Link className={styles.link} to={`/customers/${j.customerId}`}>{j.customerName}</Link> },
    ...(j.showroom ? [{ label: 'Delivery site', value: j.showroom }] : []),
    { label: 'Target date', value: formatDate(j.targetDate) },
    { label: 'Salesperson', value: j.assignedTo ?? '—' },
    { label: 'Made on', value: `${formatDate(j.createdAtUtc)}${j.createdBy ? ` by ${j.createdBy}` : ''}` },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Job cards', to: '/job-cards' }, { label: j.number }]} />
      <PageHeader
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{j.number}</span>
            <Badge variant={JOB_CARD_BADGE[j.status]}>{jobCardStatusName(options, j.status)}</Badge>
          </span>
        }
        description={j.title}
        actions={
          <>
            {canPrint && <Button variant="secondary" icon={<FileDown />} onClick={() => void print()}>Print</Button>}
            {j.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/job-cards/${j.id}/edit`)}>Edit</Button>}
            {j.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setConfirmDelete(true)}>Delete</Button>}
          </>
        }
      />
      <div className={styles.stack}>
        <DetailLayout
          main={
            <Card>
              <CardBody>
                <Tabs defaultValue="components">
                  <TabsList aria-label="Job card">
                    <TabsTrigger value="components">Components</TabsTrigger>
                    <TabsTrigger value="stages">Stages</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                    <TabsTrigger value="files">Attachments</TabsTrigger>
                  </TabsList>
                  <TabsContent value="components">
                    <Components card={j} />
                  </TabsContent>
                  <TabsContent value="stages">
                    <Stages card={j} />
                  </TabsContent>
                  <TabsContent value="activity">
                    <RecordActivity type="job-card" id={j.id} />
                  </TabsContent>
                  <TabsContent value="files">
                    <RecordAttachments type="job-card" id={j.id} />
                  </TabsContent>
                </Tabs>
              </CardBody>
            </Card>
          }
          aside={
            <div className={styles.stack}>
              <Card>
                <CardHeader title="Summary" />
                <CardBody>
                  <KeyValueList rows={rows} />
                </CardBody>
              </Card>
              {j.notes && (
                <Card>
                  <CardHeader title="Notes" />
                  <CardBody>
                    <p className={styles.notes}>{j.notes}</p>
                  </CardBody>
                </Card>
              )}
            </div>
          }
        />
      </div>
      {confirmDelete && (
        <Dialog
          open
          onOpenChange={(open) => !open && setConfirmDelete(false)}
          title="Delete this job card?"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Keep it</Button>
              <Button variant="primary" loading={busy} onClick={() => void remove()}>Delete job card</Button>
            </>
          }
        >
          <p>{j.number} ({j.title}) and its components are removed from the lists. The number is not used again.</p>
        </Dialog>
      )}
    </>
  )
}

function Components({ card }: { card: JobCard }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.lines}>
        <thead>
          <tr>
            <th>Component</th>
            <th>Size (cm)</th>
            <th className={styles.num}>Pcs</th>
            <th>Material</th>
            <th>Finish</th>
          </tr>
        </thead>
        <tbody>
          {card.components.map((c, i) => (
            <tr key={i}>
              <td className={styles.wide}>
                <span className={styles.itemText}>
                  <span>{c.name}</span>
                  {c.notes && <span className={styles.meta}>{c.notes}</span>}
                </span>
              </td>
              <td><span className={styles.cellLabel}>Size (cm)</span>{c.size ?? '—'}</td>
              <td className={styles.num}><span className={styles.cellLabel}>Pcs</span>{c.quantity}</td>
              <td><span className={styles.cellLabel}>Material</span>{c.material ?? '—'}</td>
              <td><span className={styles.cellLabel}>Finish</span>{c.finish ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Stages({ card }: { card: JobCard }) {
  if (card.stages.length === 0) return <State title="No stages" description="Add production stages in Settings → Workflow; new job cards copy them." />
  return (
    <div className={styles.tableWrap}>
      <table className={styles.lines}>
        <thead>
          <tr>
            <th>Stage</th>
            <th className={styles.num}>Planned days</th>
          </tr>
        </thead>
        <tbody>
          {card.stages.map((s, i) => (
            <tr key={i}>
              <td className={styles.wide}>{s.name}</td>
              <td className={styles.num}><span className={styles.cellLabel}>Planned days</span>{s.plannedDays}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
