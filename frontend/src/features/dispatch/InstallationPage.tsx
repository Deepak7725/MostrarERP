import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { CircleCheck, Pencil, Trash2 } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, KeyValueList, NextStep, PageHeader, State, useToast,
  type KeyValue,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { saveProblem } from '../settings/saveProblem'
import styles from '../quotations/Quotations.module.css'
import { InstallationDialog } from './DispatchPanel'
import { FittedDialog } from './FittedDialog'
import {
  deleteInstallation, getInstallation, getInstallationStatuses, INSTALLATION_BADGE, installationKey, INSTALLATIONS_KEY, statusName,
} from './dispatchApi'

/**
 * One installation visit (/dispatch/installations/:id), phone-first: the site and who to meet, the photos (before, after and
 * the signed sheet), and the Fitted box (task G.5). Done moves the order to Installed.
 */
export function InstallationPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [dialog, setDialog] = useState<'edit' | 'fitted' | 'delete' | null>(null)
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
    { label: 'Fitted by', value: i.doneBy ?? '—' },
    ...(i.doneOn ? [{ label: 'Fitted on', value: formatDate(i.doneOn) }] : []),
    ...(i.signOffName ? [{ label: 'Signed by', value: i.signOffName }] : []),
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
            {i.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => setDialog('edit')}>Change</Button>}
            {i.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDialog('delete')}>Delete</Button>}
          </>
        }
      />
      <NextStep
        state={i.status === 'Done' ? { kind: 'done', text: `Fitted, and signed by ${i.signOffName}.` }
          : i.canMarkDone ? { kind: 'next', text: 'fit it at the shop, then add a photo and who signed' }
          : { kind: 'waiting', who: i.waitingFor ?? 'the Owner', text: 'fit it at the shop' }}
        action={i.status === 'Done' ? <Button asChild><Link to={`/orders/${i.orderId}`}>Back to the order</Link></Button>
          : i.canMarkDone && <Button variant="primary" icon={<CircleCheck />} onClick={() => setDialog('fitted')}>Fitted</Button>}
      />
      <div className={styles.stack}>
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
      {dialog === 'fitted' && <FittedDialog orderId={i.orderId} installationId={i.id} onClose={() => setDialog(null)} />}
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
