import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowRightLeft, CalendarCheck, Pencil, Trash2, UserCheck } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, Field, Input, KeyValueList, Notice, PageHeader, Select,
  StatusSteps, State, Tabs, TabsContent, TabsList, TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { stateName } from '../../shared/lib/india'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { recordKey } from '../../shared/records/recordsApi'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { SCREENS, usePermission } from '../auth/permissions'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { FollowUpDoneDialog } from './FollowUpDoneDialog'
import { PartyQuotations } from '../quotations/QuotationsPage'
import { PartySiteDesigns } from '../site-designer/SiteDesignsPage'
import { saveProblem } from '../settings/saveProblem'
import {
  changeLeadStatus, deleteLead, getLead, getLeadOptions, LEAD_OPTIONS_KEY, leadKey, LEADS_KEY, STATUS_BADGE, statusName, todayIst,
  type Lead, type LeadOptions, type LeadStatus,
} from './leadsApi'
import styles from './Leads.module.css'

/** The main steps of a lead (process map §2). Lost and On hold are side exits, shown by the badge only. */
const STEPS: LeadStatus[] = ['New', 'Contacted', 'RequirementTaken', 'Quoted', 'Won']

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
  const canSeeDesigns = usePermission(SCREENS.siteDesigns, 'view')
  const { data: lead, isError } = useQuery({ queryKey: leadKey(id), queryFn: ({ signal }) => getLead(id, signal) })
  const { data: options } = useQuery({ queryKey: LEAD_OPTIONS_KEY, queryFn: ({ signal }) => getLeadOptions(signal) })

  if (isError) return <State kind="error" title="Could not open this lead" description="It may have been deleted, or you may not have access to it." />
  if (!lead || !options) return <PageSkeleton />

  const name = (key: string) => statusName(options, key)
  const step = STEPS.indexOf(lead.status)
  const overdue = lead.nextFollowUpDate !== null && lead.nextFollowUpDate < todayIst()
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
            {canFollowUp && lead.status !== 'Won' && lead.status !== 'Lost' && (
              <Button variant={lead.canConvert ? 'secondary' : 'primary'} icon={<CalendarCheck />} onClick={() => setFollowingUp(true)}>Follow-up done</Button>
            )}
            {lead.canConvert && (
              <Button variant="primary" icon={<UserCheck />} onClick={() => void navigate(`/leads/${lead.id}/convert`)}>Convert to customer</Button>
            )}
            {lead.canEdit && lead.status !== 'Won' && (
              <Button variant="secondary" icon={<ArrowRightLeft />} onClick={() => setChanging(true)}>Change status</Button>
            )}
            {lead.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/leads/${lead.id}/edit`)}>Edit</Button>}
            {lead.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDeleting(true)}>Delete</Button>}
          </>
        }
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
                    <PartySiteDesigns leadId={lead.id} open={lead.status !== 'Won' && lead.status !== 'Lost'} />
                  </TabsContent>
                )}
                {canSeeQuotations && (
                  <TabsContent value="quotations">
                    <PartyQuotations leadId={lead.id} open={lead.status !== 'Won' && lead.status !== 'Lost'} />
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
function ChangeStatusDialog({ lead, options, onClose, onSaved }: {
  lead: Lead
  options: LeadOptions
  onClose: () => void
  onSaved: (lead: Lead) => Promise<void>
}) {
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
            <Input type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
          </Field>
        )}
        <p className={styles.meta}>
          {statusName(options, 'Won')} is set when the lead is converted to a customer (the Convert to customer button).
        </p>
      </div>
    </Dialog>
  )
}
