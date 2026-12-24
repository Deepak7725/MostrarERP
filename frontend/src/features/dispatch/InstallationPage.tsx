import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { CircleCheck, Pencil, Trash2 } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, Field, Input, KeyValueList, Notice, PageHeader, State, Textarea, useToast,
  type KeyValue,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { recordKey } from '../../shared/records/recordsApi'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { todayIst } from '../crm/leadsApi'
import { ORDERS_KEY } from '../orders/ordersApi'
import { saveProblem } from '../settings/saveProblem'
import styles from '../quotations/Quotations.module.css'
import { InstallationDialog } from './DispatchPanel'
import {
  deleteInstallation, getInstallation, getInstallationStatuses, INSTALLATION_BADGE, installationKey, INSTALLATIONS_KEY, markInstallationDone, statusName,
  type Installation,
} from './dispatchApi'

/**
 * One installation visit (/dispatch/installations/:id), phone-first: the site and who to meet, the photos (before, after and
 * the signed sheet), and Mark done with the customer's sign-off. Done moves the order to Installed.
 */
export function InstallationPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [dialog, setDialog] = useState<'edit' | 'done' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const { data: i, isLoadingError: isError } = useQuery({ queryKey: installationKey(id), queryFn: ({ signal }) => getInstallation(id, signal) })
  const { data: statuses } = useQuery({ queryKey: [...INSTALLATIONS_KEY, 'statuses'], queryFn: ({ signal }) => getInstallationStatuses(signal) })

  if (isError) return <State kind="error" title="Could not open this installation" description="It may not exist, or you may not have access to it." />
  if (!i) return <PageSkeleton />

  const remove = async () => {
    setBusy(true)
    try {
      await deleteInstallation(i.id)
      await queryClient.invalidateQueries({ queryKey: INSTALLATIONS_KEY })
      queryClient.removeQueries({ queryKey: installationKey(i.id) })
      toast({ tone: 'success', title: 'Installation deleted' })
      void navigate(`/orders/${i.orderId}`)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'installation').message })
      setDialog(null)
    } finally {
      setBusy(false)
    }
  }

  const mobile = i.siteContact?.match(/\d{10}/)?.[0]
  const rows: KeyValue[] = [
    { label: 'Order', value: <Link className={styles.link} to={`/orders/${i.orderId}`}>{i.orderNumber}</Link> },
    { label: 'Customer', value: <Link className={styles.link} to={`/customers/${i.customerId}`}>{i.customerName}</Link> },
    ...(i.site ? [{ label: 'Site', value: i.site }] : []),
    ...(i.siteAddress ? [{ label: 'Address', value: i.siteAddress }] : []),
    ...(i.siteContact
      ? [{ label: 'Meet', value: mobile ? <a className={styles.link} href={`tel:+91${mobile}`}>{i.siteContact}</a> : i.siteContact }]
      : []),
    { label: 'Planned', value: formatDate(i.plannedDate) },
    { label: 'Fitter', value: i.doneBy ?? '—' },
    ...(i.doneOn ? [{ label: 'Done on', value: formatDate(i.doneOn) }] : []),
    ...(i.signOffName ? [{ label: 'Signed off by', value: i.signOffName }] : []),
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Dispatch', to: '/dispatch?tab=installations' }, { label: `Installation · ${i.orderNumber}` }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span>Installation</span>
            <Badge variant={INSTALLATION_BADGE[i.status]}>{statusName(statuses, i.status)}</Badge>
          </span>
        }
        description={`${i.customerName} · ${i.orderNumber}`}
        actions={
          <>
            {i.canMarkDone && <Button variant="primary" icon={<CircleCheck />} onClick={() => setDialog('done')}>Mark done</Button>}
            {i.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => setDialog('edit')}>Change</Button>}
            {i.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDialog('delete')}>Delete</Button>}
          </>
        }
      />
      <div className={styles.stack}>
        {i.canMarkDone && <Notice tone="info">Add photos below (before, after and the signed sheet), then use Mark done.</Notice>}
        <DetailLayout
          main={
            <div className={styles.stack}>
              <Card>
                <CardHeader title="Photos" />
                <CardBody>
                  <RecordAttachments type="installation" id={i.id} />
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Activity" />
                <CardBody>
                  <RecordActivity type="installation" id={i.id} />
                </CardBody>
              </Card>
            </div>
          }
          aside={
            <div className={styles.stack}>
              <Card>
                <CardHeader title="Visit" />
                <CardBody>
                  <KeyValueList rows={rows} />
                </CardBody>
              </Card>
              {i.notes && (
                <Card>
                  <CardHeader title="Notes" />
                  <CardBody>
                    <p className={styles.notes}>{i.notes}</p>
                  </CardBody>
                </Card>
              )}
            </div>
          }
        />
      </div>

      {dialog === 'edit' && <InstallationDialog orderId={i.orderId} installation={i} onClose={() => setDialog(null)} />}
      {dialog === 'done' && <DoneDialog installation={i} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <Dialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title="Delete this installation?"
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>Keep it</Button>
              <Button variant="primary" loading={busy} onClick={() => void remove()}>Delete installation</Button>
            </>
          }
        >
          <p>The planned visit for {i.orderNumber} is removed. You can plan it again from the order.</p>
        </Dialog>
      )}
    </>
  )
}

function DoneDialog({ installation: live, onClose }: { installation: Installation; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [installation] = useState(live) // as it was when the box opened: a newer copy must not lend its version to these values (task F.48)
  const [doneOn, setDoneOn] = useState(todayIst())
  const [doneBy, setDoneBy] = useState(installation.doneBy ?? '')
  const [signOffName, setSignOffName] = useState('')
  const [notes, setNotes] = useState(installation.notes ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    setErrors({})
    setProblem(null)
    try {
      const saved = await markInstallationDone(installation.id, {
        doneOn, doneBy: doneBy.trim(), signOffName: signOffName.trim(), notes: notes.trim() || null, version: installation.version,
      })
      queryClient.setQueryData(installationKey(saved.id), saved)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: INSTALLATIONS_KEY }),
        queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
        queryClient.invalidateQueries({ queryKey: recordKey('installation', saved.id) }),
      ])
      toast({ tone: 'success', title: 'Installation done' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'installation')
      setErrors(fields)
      setProblem(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title="Mark installation done"
      description="This cannot be undone. The order becomes Installed."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={saving}>Mark done</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field label="Done on" required error={errors.doneOn}>
          <Input type="date" value={doneOn} max={todayIst()} onChange={(e) => setDoneOn(e.target.value)} />
        </Field>
        <Field label="Fitter" required error={errors.doneBy}>
          <Input maxLength={100} value={doneBy} onChange={(e) => setDoneBy(e.target.value)} />
        </Field>
        <Field label="Signed off by" required hint="The customer’s name, as on the signed sheet." error={errors.signOffName}>
          <Input maxLength={100} value={signOffName} onChange={(e) => setSignOffName(e.target.value)} />
        </Field>
        <Field label="Notes" error={errors.notes}>
          <Textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  )
}
