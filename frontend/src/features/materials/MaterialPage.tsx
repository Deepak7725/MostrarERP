import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { Pencil, ShoppingCart } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DataTable, DetailLayout, KeyValueList, NextStep, PageHeader, Pagination, State,
  Tabs, TabsContent, TabsList, TabsTrigger, type Column, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR, formatNumber } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { SCREENS, usePermission, usePermissions, useWho } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { AdjustStock } from './AdjustStock'
import { materialNext } from './materialNext'
import { getLedger, getMaterial, materialKey, MOVEMENT_TEXT, type LedgerLine, type Material } from './materialsApi'
import styles from '../quotations/Quotations.module.css'

/** One material (/materials/:id, task 3.1): Stock ledger, Activity and Files tabs, with a summary on the side. */
export function MaterialPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const canOrder = usePermission(SCREENS.purchaseOrders, 'create')
  const canEditOrders = usePermission(SCREENS.purchaseOrders, 'edit')
  const canApproveOrders = usePermission(SCREENS.purchaseOrders, 'approve')
  const who = useWho()
  const isOwner = usePermissions().data?.isFullAccess ?? false // stock adjustment is Owner only (spec §8)
  const { data: m, isLoadingError: isError } = useQuery({ queryKey: materialKey(id), queryFn: ({ signal }) => getMaterial(id, signal) })

  if (isError) return <State kind="error" title="Could not open this material" description="It may not exist, or you may not have access to it." />
  if (!m) return <PageSkeleton />

  const qty = (n: number | null) => (n == null ? '—' : `${formatNumber(n)} ${m.unit}`)
  const cost = m.averageCost !== undefined
  const { state, main } = materialNext(m, { create: canOrder && cost, edit: canEditOrders, approve: canApproveOrders }, {
    create: canOrder ? 'the Owner' : who(SCREENS.purchaseOrders, 'create'), // the order form needs See cost
    edit: who(SCREENS.purchaseOrders, 'edit'), approve: who(SCREENS.purchaseOrders, 'approve'),
  })
  const rows: KeyValue[] = [
    { label: 'Stock on hand', value: <span className={styles.nowrap}>{qty(m.stockOnHand)} {m.isLow && <Badge variant="warn">Low</Badge>}</span> },
    { label: 'Minimum stock', value: qty(m.minimumStock) },
    { label: 'Reorder qty', value: qty(m.reorderQuantity) },
    ...(cost
      ? [
          { label: 'Average cost', value: `${formatINR(m.averageCost ?? 0)} / ${m.unit}` },
          { label: 'Stock value', value: formatINR(m.stockValue ?? 0) },
          { label: 'Last purchase rate', value: m.lastPurchaseRate == null ? '—' : formatINR(m.lastPurchaseRate) },
        ]
      : []),
    { label: 'Category', value: m.category },
    { label: 'HSN code', value: m.hsnCode ?? '—', mono: true },
    { label: 'GST', value: m.gst ?? '—' },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Materials', to: '/materials' }, { label: m.code }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{m.code}</span>
            <Badge variant={m.isActive ? 'ok' : 'neutral'}>{m.isActive ? 'Active' : 'Switched off'}</Badge>
          </span>
        }
        description={m.name}
        actions={
          <>
            {isOwner && m.isActive && <AdjustStock material={m} />}
            {m.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/materials/${m.id}/edit`)}>Edit</Button>}
          </>
        }
      />
      <NextStep
        state={state}
        action={
          main === 'order' ? <Button variant="primary" icon={<ShoppingCart />} onClick={() => void navigate(`/purchase-orders/new?materialId=${m.id}`)}>Order this</Button>
          : state.kind === 'done' ? <Button asChild><Link to="/materials">Back to materials</Link></Button>
          : m.openOrderId !== null && <Button asChild variant={main ? 'primary' : 'secondary'}><Link to={`/purchase-orders/${m.openOrderId}`}>Open {m.openOrderNumber}</Link></Button>
        }
      />
      <DetailLayout
        main={
          <Card>
            <CardBody>
              <Tabs remember="material" defaultValue="ledger">
                <TabsList aria-label="Material">
                  <TabsTrigger value="ledger">Stock ledger</TabsTrigger>
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                  <TabsTrigger value="files">Files</TabsTrigger>
                </TabsList>
                <TabsContent value="ledger">
                  <Ledger material={m} />
                </TabsContent>
                <TabsContent value="activity">
                  <RecordActivity type="material" id={m.id} />
                </TabsContent>
                <TabsContent value="files">
                  <RecordAttachments type="material" id={m.id} />
                </TabsContent>
              </Tabs>
            </CardBody>
          </Card>
        }
        aside={
          <Card>
            <CardHeader title="Summary" />
            <CardBody>
              <KeyValueList rows={rows} />
            </CardBody>
          </Card>
        }
      />
    </>
  )
}

/** Newest line first; Balance is the stock after the line. Rate shows only with See cost. */
function Ledger({ material: m }: { material: Material }) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...materialKey(m.id), 'ledger', m.version, page, pageSize],
    queryFn: ({ signal }) => getLedger(m.id, page, pageSize, signal),
    placeholderData: keepPreviousData,
  })
  const num = (n: number) => (n === 0 ? '' : <span className={styles.num}>{formatNumber(n)}</span>)
  const columns: Column<LedgerLine>[] = [
    { id: 'date', header: 'Date', cell: (l) => <span className={styles.nowrap}>{formatDate(l.date)}</span> },
    {
      id: 'type',
      header: 'Type',
      primary: true,
      cell: (l) => (
        <span className={styles.person}>
          <span>{MOVEMENT_TEXT[l.type]}</span>
          {(l.reference || l.note) && <span className={styles.meta}>{[l.reference, l.note].filter(Boolean).join(' · ')}</span>}
        </span>
      ),
    },
    { id: 'in', header: 'In', align: 'end', cell: (l) => num(l.quantityIn) },
    { id: 'out', header: 'Out', align: 'end', cell: (l) => num(l.quantityOut) },
    { id: 'balance', header: 'Balance', align: 'end', cell: (l) => <span className={styles.num}>{formatNumber(l.balance)}</span> },
    ...(m.averageCost !== undefined
      ? [{ id: 'rate', header: 'Rate', align: 'end' as const, cell: (l: LedgerLine) => <span className={styles.num}>{formatINR(l.rate ?? 0)}</span> }]
      : []),
  ]
  if (isError) return <State kind="error" title="Could not load the ledger" action={<Button onClick={() => void refetch()}>Try again</Button>} />
  return (
    <>
      <DataTable
        caption={`Stock ledger in ${m.unit}`}
        columns={columns}
        data={data?.items ?? []}
        getRowId={(l) => String(l.id)}
        loading={isPending}
        empty={<State title="No stock recorded yet" description={m.canEdit ? 'Edit the material to enter its opening stock.' : 'Stock lines appear here as material comes in and goes out.'} />}
      />
      {data && data.total > pageSize && (
        <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={setPageSize} />
      )}
    </>
  )
}
