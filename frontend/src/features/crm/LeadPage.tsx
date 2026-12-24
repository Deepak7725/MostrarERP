import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowRightLeft, CalendarCheck, FileText, MessageCircle, Pencil, Plus, Ruler, Trash2, UserCheck } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, Field, Input, KeyValueList, MoreMenu, NextStep, Notice, PageHeader, Select,
  StatusSteps, State, Tabs, TabsContent, TabsList, TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { stateName } from '../../shared/lib/india'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { recordKey } from '../../shared/records/recordsApi'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { isSwitchedOff, SCREENS, usePermission, usePermissions, useWho } from '../auth/permissions'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { FollowUpChips } from './FollowUpChips'
import { FollowUpDoneDialog } from './FollowUpDoneDialog'
import { whatsAppLink } from './followUpsApi'
import { leadNext, type LeadAction } from './leadActions'
import { PartyQuotations } from '../quotations/QuotationsPage'
import { PartySiteDesigns } from '../site-designer/SiteDesignsPage'
import { getSiteDesigns, SITE_DESIGNS_KEY } from '../site-designer/siteDesignsApi'
import { saveProblem } from '../settings/saveProblem'
import {
  changeLeadStatus, deleteLead, getLead, getLeadOptions, LEAD_OPTIONS_KEY, leadKey, LEADS_KEY, STATUS_BADGE, statusName, todayIst,
  type Lead, type LeadOptions, type LeadStatus,
} from './leadsApi'
import styles from './Leads.module.css'

/** The main steps of a lead (process map §2). Lost and On hold are side exits, shown by the badge only. */
const STEPS: LeadStatus[] = ['New', 'Contacted', 'RequirementTaken', 'Quoted', 'Won']

/** The list the Shop designs tab (PartySiteDesigns) asks for: the same values, so both share one request. Last saved first. */
const leadDesigns = (leadId: number) =>
  ({ status: 'current', assignedToId: '', sort: '-updatedAtUtc', search: '', customerId: '', leadId: String(leadId), page: 1, pageSize: 50 })

/** One lead (/leads/:id): summary, the steps, Activity and Attachments (task 1.1 page kit). */
export function LeadPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [changing, setChanging] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [followingUp, setFollowingUp] = useState(false)
  const canFollowUp = usePermission(SCREENS.followUps, 'edit')
  const canSeeQuotations = usePermission(SCREENS.quotations, 'view')
  const canQuote = usePermission(SCREENS.quotations, 'create')
  const canSeeDesigns = usePermission(SCREENS.siteDesigns, 'view')
  const canDesign = usePermission(SCREENS.siteDesigns, 'create')
  const canEditDesign = usePermission(SCREENS.siteDesigns, 'edit')
  const canSeeCustomers = usePermission(SCREENS.customers, 'view')
  const designsOff = isSwitchedOff(usePermissions().data, [SCREENS.siteDesigns])
  const who = useWho()
  const { data: lead, isLoadingError: isError } = useQuery({ queryKey: leadKey(id), queryFn: ({ signal }) => getLead(id, signal) })
  const { data: options } = useQuery({ queryKey: LEAD_OPTIONS_KEY, queryFn: ({ signal }) => getLeadOptions(signal) })
  const needsDesign = canSeeDesigns && lead?.status === 'RequirementTaken'
  const designs = useQuery({
    queryKey: [...SITE_DESIGNS_KEY, 'list', leadDesigns(id)],
    queryFn: ({ signal }) => getSiteDesigns(leadDesigns(id), signal),
    enabled: needsDesign,
  })

  if (isError) return <State kind="error" title="Could not open this lead" description="It may have been deleted, or you may not have access to it." />
  if (!lead || !options) return <PageSkeleton />

  const name = (key: string) => statusName(options, key)
  const step = STEPS.indexOf(lead.status)
  const overdue = lead.nextFollowUpDate !== null && lead.nextFollowUpDate < todayIst()
  const open = lead.status !== 'Won' && lead.status !== 'Lost'
  const design = designs.data?.items[0]
  // Until this visit has asked for the designs the button waits, so it does not say New quotation and then change under a finger.
  const lookingUp = needsDesign && !design && !designs.isFetchedAfterMount
  // Seeing the design is not enough: the step is to finish it or quote it.
  const mayOpen = canEditDesign || canQuote
  const finding = mayOpen && lookingUp
  const { state: nextState, main } = leadNext(lead.status, {
    newDesign: canDesign, openDesign: mayOpen && needsDesign && (finding || design !== undefined), newQuotation: canQuote, followUp: canFollowUp, convert: lead.canConvert,
  }, {
    ...(!designsOff && { newDesign: who(SCREENS.siteDesigns, 'create'), ...((design || lookingUp) && { openDesign: who(SCREENS.siteDesigns, 'edit') }) }),
    newQuotation: who(SCREENS.quotations, 'create'), followUp: who(SCREENS.followUps, 'edit'), convert: who(SCREENS.customers, 'create'),
  })
  const convert = () => void navigate(`/leads/${lead.id}/convert`)
  const mainButtons: Record<LeadAction, { label: string; icon: ReactNode; run: () => void }> = {
    newDesign: { label: 'New shop design', icon: <Plus />, run: () => void navigate(`/site-designs/new?leadId=${lead.id}`) },
    openDesign: { label: design ? `Open design ${design.number}` : 'Next step', icon: <Ruler />, run: () => void navigate(`/site-designs/${design?.id}`) },
    newQuotation: { label: 'New quotation', icon: <FileText />, run: () => void navigate(`/quotations/new?leadId=${lead.id}`) },
    convert: { label: 'Convert to customer', icon: <UserCheck />, run: convert },
    followUp: { label: 'Follow-up done', icon: <CalendarCheck />, run: () => setFollowingUp(true) },
  }
  const rows: KeyValue[] = [
    { label: 'Contact', value: lead.contactName },
    { label: 'Mobile', value: <a className={styles.link} href={`tel:+91${lead.mobile}`}>{lead.mobile}</a>, mono: true },
    ...(lead.email ? [{ label: 'Email', value: <a className={styles.link} href={`mailto:${lead.email}`}>{lead.email}</a> }] : []),
    { label: 'Place', value: [lead.city, stateName(lead.stateCode)].filter(Boolean).join(', ') },
    { label: 'Source', value: lead.source ?? '—' },
    { label: 'Assigned to', value: lead.assignedTo ?? '—' },
    ...(lead.customerId
      ? [{ label: 'Customer', value: <Link className={styles.link} to={`/customers/${lead.customerId}`}>{lead.customerCode} · {lead.customerName}</Link> }]
      : []),
    ...(lead.nextFollowUpDate
      ? [{ label: 'Next follow-up', value: <span className={overdue ? styles.overdue : undefined}>{formatDate(lead.nextFollowUpDate)}{overdue ? ' (overdue)' : ''}</span> }]
      : []),
    ...(lead.lostReason ? [{ label: 'Lost because', value: lead.lostReason }] : []),
    { label: 'Added on', value: `${formatDate(lead.createdAtUtc)}${lead.createdBy ? ` by ${lead.createdBy}` : ''}` },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Leads', to: '/leads' }, { label: lead.number }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{lead.number}</span>
            <Badge variant={STATUS_BADGE[lead.status]}>{name(lead.status)}</Badge>
          </span>
        }
        description={lead.businessName}
        actions={
          <>
            {open && canFollowUp && main !== 'followUp' && (
              <Button variant="secondary" icon={<CalendarCheck />} onClick={() => setFollowingUp(true)}>Follow-up done</Button>
            )}
            <Button asChild variant="secondary">
              <a href={whatsAppLink(lead.mobile)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${lead.contactName}`}>
                <MessageCircle size={16} aria-hidden="true" /> WhatsApp
              </a>
            </Button>
            <MoreMenu
              items={[
                lead.canEdit && { label: 'Edit', icon: <Pencil />, onSelect: () => void navigate(`/leads/${lead.id}/edit`) },
                lead.canEdit && lead.status !== 'Won' && { label: 'Change status', icon: <ArrowRightLeft />, onSelect: () => setChanging(true) },
                lead.canConvert && main !== 'convert' && { label: 'Convert to customer', icon: <UserCheck />, onSelect: convert },
                lead.canDelete && { label: 'Delete', icon: <Trash2 />, onSelect: () => setDeleting(true) },
              ]}
            />
          </>
        }
      />
      <NextStep
        state={finding ? { kind: 'next', text: 'open the design or make the quotation' } : nextState}
        action={main ? (
          <Button variant="primary" icon={mainButtons[main].icon} loading={main === 'openDesign' && finding} onClick={mainButtons[main].run}>
            {mainButtons[main].label}
          </Button>
        ) : lead.status === 'Won' && lead.customerId && canSeeCustomers ? <Button asChild><Link to={`/customers/${lead.customerId}`}>Open the customer</Link></Button>
          : !open && <Button asChild><Link to="/leads">Back to leads</Link></Button>}
      />
      {step >= 0 && <StatusSteps label="Lead progress" steps={STEPS.map(name)} current={step} />}
      <DetailLayout
        main={
          <Card>
            <CardBody>
              <Tabs remember="lead" defaultValue="activity">
                <TabsList aria-label="Lead">
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                  {canSeeDesigns && <TabsTrigger value="designs">Shop designs</TabsTrigger>}
                  {canSeeQuotations && <TabsTrigger value="quotations">Quotations</TabsTrigger>}
                  <TabsTrigger value="files">Attachments</TabsTrigger>
                </TabsList>
                {canSeeDesigns && (
                  <TabsContent value="designs">
                    <PartySiteDesigns leadId={lead.id} open={open} />
                  </TabsContent>
                )}
                {canSeeQuotations && (
                  <TabsContent value="quotations">
                    <PartyQuotations leadId={lead.id} open={open} />
                  </TabsContent>
                )}
                <TabsContent value="activity">
                  <RecordActivity type="lead" id={lead.id} />
                </TabsContent>
                <TabsContent value="files">
                  <RecordAttachments type="lead" id={lead.id} />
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
            {lead.notes && (
              <Card>
                <CardHeader title="Notes" />
                <CardBody>
                  <p className={styles.notes}>{lead.notes}</p>
                </CardBody>
              </Card>
            )}
          </div>
        }
      />
      {changing && (
        <ChangeStatusDialog
          lead={lead}
          options={options}
          onClose={() => setChanging(false)}
          onSaved={async (saved) => {
            queryClient.setQueryData(leadKey(saved.id), saved)
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: LEADS_KEY }),
              queryClient.invalidateQueries({ queryKey: recordKey('lead', saved.id) }),
            ])
            toast({ tone: 'success', title: `Status changed to ${name(saved.status)}` })
          }}
        />
      )}
      {followingUp && <FollowUpDoneDialog lead={lead} onClose={() => setFollowingUp(false)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${lead.number}?`}
          description="Only for a lead added by mistake. It disappears from the lists; the audit log keeps it."
          action="Delete lead"
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deleteLead(lead.id)
            await queryClient.invalidateQueries({ queryKey: LEADS_KEY })
            toast({ tone: 'success', title: `${lead.number} deleted` })
            void navigate('/leads')
          }}
        />
      )}
    </>
  )
}

/**
 * Change status by hand (decided 20 Nov 2026): Contacted, Requirement taken, Quoted, On hold, Lost (with a reason), or
 * back to New. Won comes from converting the lead (task 1.4). Opening a closed lead again asks for a follow-up date.
 */
function ChangeStatusDialog({ lead: live, options, onClose, onSaved }: {
  lead: Lead
  options: LeadOptions
  onClose: () => void
  onSaved: (lead: Lead) => Promise<void>
}) {
  const [lead] = useState(live) // as it was when the box opened (task F.48)
  const choices = options.statuses.filter((s) => s.canSetByHand && s.key !== lead.status)
  const [status, setStatus] = useState<LeadStatus | ''>('')
  const [lostReasonId, setLostReasonId] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const target = options.statuses.find((s) => s.key === status)
  const leadIsOpen = options.statuses.find((s) => s.key === lead.status)?.isOpen ?? true
  const asksFollowUp = target?.isOpen === true && !leadIsOpen
  const pickDate = (date: string) => {
    setFollowUp(date)
    setErrors((e) => ({ ...e, nextFollowUpDate: '' }))
  }

  const save = async () => {
    const found: Record<string, string> = {}
    if (!status) found.status = 'Choose the new status.'
    if (status === 'Lost' && !lostReasonId) found.lostReasonId = 'Choose why the lead was lost.'
    if (asksFollowUp && options.followUpRequired && !followUp) found.nextFollowUpDate = 'Pick the next follow-up date.'
    if (asksFollowUp && followUp && followUp < todayIst()) found.nextFollowUpDate = 'Pick today or a later date.'
    setErrors(found)
    if (Object.keys(found).length > 0 || !status) return
    setBusy(true)
    setProblem(null)
    try {
      const saved = await changeLeadStatus(lead.id, {
        status,
        lostReasonId: status === 'Lost' ? Number(lostReasonId) : null,
        nextFollowUpDate: asksFollowUp && followUp ? followUp : null,
        version: lead.version,
      })
      await onSaved(saved)
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'lead')
      setErrors(fields)
      setProblem(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title="Change status"
      description={`Now: ${statusName(options, lead.status)}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>Save</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field label="New status" required error={errors.status}>
          <Select autoFocus value={status} onChange={(e) => setStatus(e.target.value as LeadStatus | '')}>
            <option value="">Choose…</option>
            {choices.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
          </Select>
        </Field>
        {status === 'Lost' && (
          <Field label="Why was it lost?" required error={errors.lostReasonId} hint="Reasons are kept in Settings → Lists.">
            <Select value={lostReasonId} onChange={(e) => setLostReasonId(e.target.value)}>
              <option value="">Choose…</option>
              {options.lostReasons.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        )}
        {asksFollowUp && (
          <Field label="Next follow-up" required={options.followUpRequired} error={errors.nextFollowUpDate}>
            <Input type="date" value={followUp} onChange={(e) => pickDate(e.target.value)} />
            <FollowUpChips onPick={pickDate} />
          </Field>
        )}
        <p className={styles.meta}>
          {statusName(options, 'Won')} is set when the lead is converted to a customer (Convert to customer).
        </p>
      </div>
    </Dialog>
  )
}
