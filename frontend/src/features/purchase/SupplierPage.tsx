import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { Pencil } from 'lucide-react'
import { Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, KeyValueList, PageHeader, State, type KeyValue } from '../../shared/ui'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { SCREENS, usePermission } from '../auth/permissions'
import { getSupplier, supplierKey } from './purchaseApi'
import { PurchaseOrdersPanel } from './PurchaseOrdersPage'
import styles from '../quotations/Quotations.module.css'

/** One supplier (/suppliers/:id, task 3.2): details on the side, its purchase orders in the main card. */
export function SupplierPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const canSeeOrders = usePermission(SCREENS.purchaseOrders, 'view')
  const { data: s, isLoadingError: isError } = useQuery({ queryKey: supplierKey(id), queryFn: ({ signal }) => getSupplier(id, signal) })

  if (isError) return <State kind="error" title="Could not open this supplier" description="It may not exist, or you may not have access to it." />
  if (!s) return <PageSkeleton />

  const address = [s.addressLine1, s.addressLine2, [s.city, s.pinCode].filter(Boolean).join(' '), s.state].filter(Boolean).join(', ')
  const rows: KeyValue[] = [
    ...(s.contactPerson ? [{ label: 'Contact', value: s.contactPerson }] : []),
    ...(s.mobile ? [{ label: 'Mobile', value: <a className={styles.link} href={`tel:+91${s.mobile}`}>{s.mobile}</a>, mono: true }] : []),
    ...(s.email ? [{ label: 'Email', value: <a className={styles.link} href={`mailto:${s.email}`}>{s.email}</a> }] : []),
    ...(s.gstin ? [{ label: 'GSTIN', value: s.gstin, mono: true }] : []),
    { label: 'Address', value: address },
    { label: 'Payment terms', value: s.paymentTermsDays == null ? '—' : s.paymentTermsDays === 0 ? 'Immediate' : `${s.paymentTermsDays} days` },
    ...(s.materialsSupplied ? [{ label: 'Supplies', value: s.materialsSupplied }] : []),
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Suppliers', to: '/suppliers' }, { label: s.name }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{s.name}</span>
            <Badge variant={s.isActive ? 'ok' : 'neutral'}>{s.isActive ? 'Active' : 'Switched off'}</Badge>
          </span>
        }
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
