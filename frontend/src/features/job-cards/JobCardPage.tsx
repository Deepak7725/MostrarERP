import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { FileDown, Pencil, Trash2 } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, KeyValueList, Notice, PageHeader, State, Tabs, TabsContent, TabsList,
  TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatDateTime } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { isSwitchedOff, SCREENS, usePermission, usePermissions } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import quotationStyles from '../quotations/Quotations.module.css'
import { saveProblem } from '../settings/saveProblem'
import {
  deleteJobCard, downloadJobCardPdf, getJobCard, getJobCardOptions, JOB_CARD_BADGE, JOB_CARD_OPTIONS_KEY, jobCardKey, jobCardStatusName, JOB_CARDS_KEY,
  type JobCard,
} from './jobCardsApi'
import { JobBadges } from './BoardPage'
import { JobMaterials } from './JobMaterials'
import { JobMoves, type MoveTarget } from './JobMoves'
import moveStyles from './JobMoves.module.css'

const styles = quotationStyles

/** One job card (/job-cards/:id): components, stages, Activity and Attachments; Print, Edit and Delete while Open. */
export function JobCardPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canPrint = usePermission(SCREENS.jobCards, 'print')
  const stock = !isSwitchedOff(usePermissions().data, [SCREENS.materials]) // Inventory & purchase module (task 3.4 Materials tab)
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
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{j.number}</span>
            <Badge variant={JOB_CARD_BADGE[j.status]}>{jobCardStatusName(options, j.status)}</Badge>
            <JobBadges late={j.late} rework={false} onHold={j.onHold} />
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
        {j.orderStatus === 'Cancelled' && <Notice tone="bad">Order cancelled. Work on this job has stopped.</Notice>}
        <DetailLayout
          main={
            <Card>
              <CardBody>
                <Tabs defaultValue={j.status === 'Open' ? 'components' : 'stages'}>
                  <TabsList aria-label="Job card">
                    <TabsTrigger value="components">Components</TabsTrigger>
                    <TabsTrigger value="stages">Stages</TabsTrigger>
                    {stock && <TabsTrigger value="materials">Materials</TabsTrigger>}
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                    <TabsTrigger value="files">Attachments</TabsTrigger>
                  </TabsList>
                  <TabsContent value="components">
                    <Components card={j} />
                  </TabsContent>
                  <TabsContent value="stages">
                    <Stages card={j} />
                  </TabsContent>
                  {stock && (
                    <TabsContent value="materials">
                      <JobMaterials jobCardId={j.id} jobNumber={j.number} />
                    </TabsContent>
                  )}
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
            <th>Size</th>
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
              <td><span className={styles.cellLabel}>Size</span>{c.size ?? '—'}</td>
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

/** The job card as the move buttons see it (same shape as a board card). */
function pageTarget(card: JobCard): MoveTarget {
  const inProgress = card.stages.findIndex((s) => s.status === 'InProgress')
  const currentStage = card.status === 'Open' ? -1 : card.status === 'Packed' || card.status === 'Done' ? card.stages.length : inProgress
  return {
    id: card.id,
    number: card.number,
    version: card.version,
    status: card.status,
    stages: card.stages.map((s) => s.name),
    currentStage,
    atQc: card.status === 'QC',
    nextStage: card.stages[currentStage + 1]?.name ?? null,
    onHold: card.onHold,
  }
}

/** Task 2.4: the stages as a timeline (planned days, started, done, notes) with the move buttons below. */
function Stages({ card }: { card: JobCard }) {
  if (card.stages.length === 0) return <State title="No stages" description="Add production stages in Settings → Workflow; new job cards copy them." />
  const status = (s: JobCard['stages'][number]) => s.status === 'Done' ? 'Done' : s.status === 'InProgress' ? 'In progress' : 'Waiting'
  return (
    <>
      <ol className={moveStyles.timeline}>
        {card.stages.map((s, i) => (
          <li key={i} className={moveStyles.step}>
            <span className={moveStyles.dot} data-status={s.status} aria-hidden="true" />
            <span className={moveStyles.stepName}>{s.name}</span>
            <p className={moveStyles.stepMeta}>
              {status(s)}{s.isQc ? ' · QC check' : ''} · planned {s.plannedDays} {s.plannedDays === 1 ? 'day' : 'days'}
              {s.startedAtUtc && ` · started ${formatDateTime(s.startedAtUtc)}`}
              {s.doneAtUtc && ` · done ${formatDateTime(s.doneAtUtc)}`}
            </p>
            {s.note && <p className={moveStyles.stepMeta}>{s.note}</p>}
          </li>
        ))}
      </ol>
      <div className={moveStyles.pageMoves}>
        <JobMoves job={pageTarget(card)} canMove={card.canMove} canMoveBack={card.canMoveBack} size="md" />
      </div>
    </>
  )
}
