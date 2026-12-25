import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { CircleCheck, Pencil, Trash2 } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, KeyValueList, NextStep, RecordHeader, useToast,
  type KeyValue,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { OrderNextStep } from '../orders/OrderNextStep'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'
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
  const { data: i, isLoadingError: isError, error } = useQuery({ queryKey: installationKey(id), queryFn: ({ signal }) => getInstallation(id, signal) })
  const { data: statuses } = useQuery({ queryKey: [...INSTALLATIONS_KEY, 'statuses'], queryFn: ({ signal }) => getInstallationStatuses(signal) })

  if (isError) return <RecordError title="Could not open this installation" error={error} />
  if (!i) return <PageSkeleton />

  const mobile = i.siteContact?.match(/\d{10}/)?.[0]
  const rows: KeyValue[] = [
    { label: 'Order', value: <Link className={styles.link} to={`/orders/${i.orderId}`}>{i.orderNumber}</Link> },
    { label: 'Customer', value: <Link className={styles.link} to={`/customers/${i.customerId}`}>{i.customerName}</Link> },
    ...(i.site ? [{ label: 'Site', value: i.site }] : []),
    ...(i.siteAddress ? [{ label: 'Address', value: i.siteAddress }] : []),
    ...(i.siteContact
      ? [{ label: 'Meet', value: mobile ? <a className={styles.link} href={`tel:+91${mobile}`}>{i.siteContact}</a> : i.siteContact }]
      : []),
    ...(i.signOffName ? [{ label: 'Signed by', value: i.signOffName }] : []),
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Dispatch', to: '/dispatch?tab=installations' }, { label: `Installation · ${i.orderNumber}` }]} />
      <RecordHeader
        title={i.customerName}
        number={`Installation · ${i.orderNumber}`}
        badge={<Badge variant={INSTALLATION_BADGE[i.status]}>{statusName(statuses, i.status)}</Badge>}
        facts={[
          { label: 'Planned', value: formatDate(i.plannedDate) },
          i.doneOn !== null && { label: 'Fitted on', value: formatDate(i.doneOn) },
          i.doneBy !== null && { label: 'Fitted by', value: i.doneBy },
        ]}
        actions={
          <>
            {i.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => setDialog('edit')}>Change</Button>}
            {i.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDialog('delete')}>Delete</Button>}
          </>
        }
      />
      {i.status === 'Done' ? <OrderNextStep orderId={i.orderId} done={{ kind: 'done', text: `Fitted, and signed by ${i.signOffName}.` }} /> : (
      <NextStep
        state={i.canMarkDone ? { kind: 'next', text: 'fit it at the shop, then add a photo and who signed' }
          : { kind: 'waiting', who: i.waitingFor ?? 'the Owner', text: 'fit it at the shop' }}
        action={i.canMarkDone && <Button variant="primary" icon={<CircleCheck />} onClick={() => setDialog('fitted')}>Fitted</Button>}
      />
      )}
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
        <ConfirmDelete
          title="Delete this installation?"
          description={`The planned visit for ${i.orderNumber} is removed. You can plan it again from the order.`}
          action="Delete installation"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await deleteInstallation(i.id)
            await queryClient.invalidateQueries({ queryKey: INSTALLATIONS_KEY })
            queryClient.removeQueries({ queryKey: installationKey(i.id) })
            toast({ tone: 'success', title: 'Installation deleted' })
            void navigate(`/orders/${i.orderId}`)
          }}
        />
      )}
    </>
  )
}
