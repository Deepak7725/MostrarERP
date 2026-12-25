import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { Pencil } from 'lucide-react'
import { Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, KeyValueList, RecordHeader, State, type KeyValue } from '../../shared/ui'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { SCREENS, usePermission } from '../auth/permissions'
import { getSupplier, supplierKey } from './purchaseApi'
import { PurchaseOrdersPanel } from './PurchaseOrdersPage'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

/** One supplier (/suppliers/:id, task 3.2): details on the side, its purchase orders in the main card. */
export function SupplierPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const canSeeOrders = usePermission(SCREENS.purchaseOrders, 'view')
  const { data: s, isLoadingError: isError, error } = useQuery({ queryKey: supplierKey(id), queryFn: ({ signal }) => getSupplier(id, signal) })

  if (isError) return <RecordError title="Could not open this supplier" error={error} />
  if (!s) return <PageSkeleton />

  const address = [s.addressLine1, s.addressLine2, [s.city, s.pinCode].filter(Boolean).join(' '), s.state].filter(Boolean).join(', ')
  const rows: KeyValue[] = [
    ...(s.mobile ? [{ label: 'Mobile', value: <a className={styles.link} href={`tel:+91${s.mobile}`}>{s.mobile}</a>, mono: true }] : []),
    ...(s.email ? [{ label: 'Email', value: <a className={styles.link} href={`mailto:${s.email}`}>{s.email}</a> }] : []),
    ...(s.gstin ? [{ label: 'GSTIN', value: s.gstin, mono: true }] : []),
    { label: 'Address', value: address },
    ...(s.materialsSupplied ? [{ label: 'Supplies', value: s.materialsSupplied }] : []),
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Suppliers', to: '/suppliers' }, { label: s.name }]} />
      <RecordHeader
        title={s.name}
        badge={<Badge variant={s.isActive ? 'ok' : 'neutral'}>{s.isActive ? 'Active' : 'Switched off'}</Badge>}
        facts={[
          Boolean(s.contactPerson) && { label: 'Contact', value: s.contactPerson },
          { label: 'Place', value: s.city || s.state },
          { label: 'Payment terms', value: s.paymentTermsDays == null ? '—' : s.paymentTermsDays === 0 ? 'Immediate' : `${s.paymentTermsDays} days` },
        ]}
        actions={s.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/suppliers/${s.id}/edit`)}>Edit</Button>}
      />
      <DetailLayout
        main={
          <Card>
            <CardHeader title="Purchase orders" />
            <CardBody>
              {canSeeOrders ? <PurchaseOrdersPanel supplierId={s.id} /> : <State title="No access" description="You cannot see purchase orders." />}
            </CardBody>
          </Card>
        }
        aside={
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <KeyValueList rows={rows} />
            </CardBody>
          </Card>
        }
      />
    </>
  )
}
