import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { FileText, IndianRupee, Pencil, Plus, Wallet } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DataTable, DetailLayout, KeyValueList, NextStep, RecordHeader, State,
  Tabs, TabsContent, TabsList, TabsTrigger, type Column, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { stateName } from '../../shared/lib/india'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { RecordError } from '../../shared/records/RecordError'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { isSwitchedOff, SCREENS, usePermission, usePermissions, useWho } from '../auth/permissions'
import { ContactsPanel, ShowroomsPanel } from './CustomerPanels'
import { customerKey, getCustomer, getCustomerLeads, type CustomerLead } from './customersApi'
import { STATUS_BADGE } from './leadsApi'
import { PartyQuotations } from '../quotations/QuotationsPage'
import { PartyOrders } from '../orders/OrdersPage'
import { InvoicesPanel } from '../invoices/InvoicesPage'
import { ReceiptsPanel } from '../receipts/ReceiptsPanel'
import { AccountCard } from '../collections/AccountCard'
import { ReceivePaymentDialog } from '../collections/CollectionDialogs'
import { accountKey, getAccount } from '../collections/collectionsApi'
import { customerNext, type CustomerStep } from './customerNext'
import { PartySiteDesigns } from '../site-designer/SiteDesignsPage'
import styles from './Leads.module.css'

/**
 * Customer 360 (/customers/:id, task 1.4): the customer, its contacts and showrooms, its leads, Activity and Attachments.
 * Shop designs, quotations, orders, invoices and receipts each have a tab for people who may see them.
 */
export function CustomerPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const canSeeLeads = usePermission(SCREENS.leads, 'view')
  const canSeeQuotations = usePermission(SCREENS.quotations, 'view')
  const canSeeOrders = usePermission(SCREENS.orders, 'view')
  const canSeeReceipts = usePermission(SCREENS.receipts, 'view')
  const canSeeDesigns = usePermission(SCREENS.siteDesigns, 'view')
  const canSeeMoney = usePermission(SCREENS.outstanding, 'view')
  const canReceive = usePermission(SCREENS.receipts, 'create')
  const canSeeInvoices = usePermission(SCREENS.invoices, 'view')
  const canDesign = usePermission(SCREENS.siteDesigns, 'create')
  const canQuote = usePermission(SCREENS.quotations, 'create')
  const designsOff = isSwitchedOff(usePermissions().data, [SCREENS.siteDesigns])
  const who = useWho()
  const [paying, setPaying] = useState(false)
  const account = useQuery({ queryKey: accountKey(id), queryFn: ({ signal }) => getAccount(id, signal), enabled: canSeeMoney })
  const { data: customer, isLoadingError: isError, error } = useQuery({ queryKey: customerKey(id), queryFn: ({ signal }) => getCustomer(id, signal) })

  if (isError) return <RecordError title="Could not open this customer" error={error} />
  if (!customer || account.isLoading) return <PageSkeleton /> // the money decides the next step

  const oldest = account.data?.openInvoices[0] // oldest due first
  const { state: nextState, main } = customerNext(
    { isActive: customer.isActive, overdue: account.data?.overdue ?? null, credit: account.data?.credit },
    { useCredit: canReceive && canSeeInvoices && !!oldest?.canOpen, receive: canReceive, newDesign: canDesign, newQuotation: canQuote },
    { receive: who(SCREENS.receipts, 'create'), newDesign: designsOff ? undefined : who(SCREENS.siteDesigns, 'create'), newQuotation: who(SCREENS.quotations, 'create') },
  )
  const steps: Record<CustomerStep, { label: string; icon: ReactNode; run: () => void }> = {
    useCredit: { label: 'Open the invoice', icon: <Wallet />, run: () => void navigate(`/invoices/${oldest?.id}`) },
    receive: { label: 'Receive payment', icon: <IndianRupee />, run: () => setPaying(true) },
    newDesign: { label: 'New shop design', icon: <Plus />, run: () => void navigate(`/site-designs/new?customerId=${customer.id}`) },
    newQuotation: { label: 'New quotation', icon: <FileText />, run: () => void navigate(`/quotations/new?customerId=${customer.id}`) },
  }

  const primary = customer.contacts.find((c) => c.isPrimary)
  const rows: KeyValue[] = [
    ...(primary ? [{ label: 'Contact', value: `${primary.name}${primary.role ? ` (${primary.role})` : ''}` }, { label: 'Mobile', value: <a className={styles.link} href={`tel:+91${primary.mobile}`}>{primary.mobile}</a>, mono: true }] : []),
    { label: 'GSTIN', value: customer.gstin ?? '—', mono: true },
    { label: 'PAN', value: customer.pan ?? '—', mono: true },
    { label: 'Billing address', value: [customer.addressLine1, customer.addressLine2, [customer.city, customer.pinCode].filter(Boolean).join(' '), stateName(customer.stateCode)].filter(Boolean).join(', ') },
    { label: 'Payment terms', value: customer.paymentTermDays === 0 ? 'On delivery' : `${customer.paymentTermDays} days` },
    { label: 'Added on', value: `${formatDate(customer.createdAtUtc)}${customer.createdBy ? ` by ${customer.createdBy}` : ''}` },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Customers', to: '/customers' }, { label: customer.code }]} />
      <RecordHeader
        title={customer.businessName}
        number={customer.code}
        badge={<Badge variant={customer.isActive ? 'ok' : 'neutral'}>{customer.isActive ? 'Active' : 'Switched off'}</Badge>}
        facts={[
          account.data && { label: 'Owed', value: formatINR(account.data.owed) },
          account.data && { label: 'Overdue', value: formatINR(account.data.overdue) },
          { label: 'Salesperson', value: customer.assignedTo ?? '—' },
        ]}
        actions={customer.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/customers/${customer.id}/edit`)}>Edit</Button>}
      />
      <NextStep state={nextState} action={main && <Button variant="primary" icon={steps[main].icon} onClick={steps[main].run}>{steps[main].label}</Button>} />
      <DetailLayout
        main={
          <Card>
            <CardBody>
              <Tabs remember="customer" defaultValue="contacts">
                <TabsList aria-label="Customer">
                  <TabsTrigger value="contacts">Contacts ({customer.contacts.length})</TabsTrigger>
                  <TabsTrigger value="showrooms">Showrooms ({customer.showrooms.length})</TabsTrigger>
                  {canSeeLeads && <TabsTrigger value="leads">Leads</TabsTrigger>}
                  {canSeeDesigns && <TabsTrigger value="designs">Shop designs</TabsTrigger>}
                  {canSeeQuotations && <TabsTrigger value="quotations">Quotations</TabsTrigger>}
                  {canSeeOrders && <TabsTrigger value="orders">Orders</TabsTrigger>}
                  {canSeeInvoices && <TabsTrigger value="invoices">Invoices</TabsTrigger>}
                  {canSeeReceipts && <TabsTrigger value="receipts">Receipts</TabsTrigger>}
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                  <TabsTrigger value="files">Attachments</TabsTrigger>
                </TabsList>
                <TabsContent value="contacts">
                  <ContactsPanel customer={customer} />
                </TabsContent>
                <TabsContent value="showrooms">
                  <ShowroomsPanel customer={customer} />
                </TabsContent>
                {canSeeLeads && (
                  <TabsContent value="leads">
                    <LeadsPanel customerId={customer.id} />
                  </TabsContent>
                )}
                {canSeeDesigns && (
                  <TabsContent value="designs">
                    <PartySiteDesigns customerId={customer.id} />
                  </TabsContent>
                )}
                {canSeeQuotations && (
                  <TabsContent value="quotations">
                    <PartyQuotations customerId={customer.id} />
                  </TabsContent>
                )}
                {canSeeOrders && (
                  <TabsContent value="orders">
                    <PartyOrders customerId={customer.id} />
                  </TabsContent>
                )}
                {canSeeInvoices && (
                  <TabsContent value="invoices">
                    <InvoicesPanel customerId={customer.id} />
                  </TabsContent>
                )}
                {canSeeReceipts && (
                  <TabsContent value="receipts">
                    <ReceiptsPanel customerId={customer.id} />
                  </TabsContent>
                )}
                <TabsContent value="activity">
                  <RecordActivity type="customer" id={customer.id} />
                </TabsContent>
                <TabsContent value="files">
                  <RecordAttachments type="customer" id={customer.id} />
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
            {canSeeMoney && <AccountCard customerId={customer.id} onReceive={canReceive && main !== 'receive' ? () => setPaying(true) : undefined} />}
            {customer.notes && (
              <Card>
                <CardHeader title="Notes" />
                <CardBody>
                  <p className={styles.notes}>{customer.notes}</p>
                </CardBody>
              </Card>
            )}
          </div>
        }
      />
      {paying && <ReceivePaymentDialog customerId={customer.id} onClose={() => setPaying(false)} />}
    </>
  )
}

/** The leads that became (or were linked to) this customer. */
function LeadsPanel({ customerId }: { customerId: number }) {
  const { data, isPending, isLoadingError: isError } = useQuery({
    queryKey: [...customerKey(customerId), 'leads'],
    queryFn: ({ signal }) => getCustomerLeads(customerId, signal),
  })
  const columns: Column<CustomerLead>[] = [
    {
      id: 'number',
      header: 'Lead',
      primary: true,
      mono: true,
      cell: (l) => <Link className={styles.link} to={`/leads/${l.id}`}>{l.number}</Link>,
    },
    { id: 'status', header: 'Status', cell: (l) => <Badge variant={STATUS_BADGE[l.status]}>{l.statusName}</Badge> },
    { id: 'contact', header: 'Contact', phone: 'plain', value: (l) => l.contactName },
    { id: 'assignedTo', header: 'Assigned to', value: (l) => l.assignedTo ?? '' },
    { id: 'added', header: 'Added on', cell: (l) => <span className={styles.nowrap}>{formatDate(l.createdAtUtc)}</span> },
  ]
  if (isError) return <State kind="error" title="Could not load the leads" />
  return (
    <DataTable
      caption="Leads of this customer"
      columns={columns}
      data={data ?? []}
      getRowId={(l) => String(l.id)}
      loading={isPending}
      empty={<State title="No leads yet" description="A lead shows here when it is converted to this customer." />}
    />
  )
}
