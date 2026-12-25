import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import {
  Breadcrumbs, Button, Card, CardBody, Dialog, Field, Input, LeaveGuard, Notice, PageHeader, SaveBar, Select, Textarea, useToast,
} from '../../shared/ui'
import { INDIAN_STATES } from '../../shared/lib/india'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { RecordError } from '../../shared/records/RecordError'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { saveProblem } from '../settings/saveProblem'
import { useSession } from '../auth/useSession'
import {
  createLead, findLeadsByMobile, getLead, getLeadOptions, LEAD_OPTIONS_KEY, leadKey, LEADS_KEY, statusName, updateLead,
  type DuplicateLead, type Lead, type LeadInput, type LeadOptions,
} from './leadsApi'
import { findCustomerMatches, type CustomerMatch } from './customersApi'
import { FollowUpChips } from './FollowUpChips'
import { leadSchema, type LeadValues } from './leadSchema'
import styles from './Leads.module.css'

/** Add a lead (/leads/new) or edit one (/leads/:id/edit). Loads the lead and the drop-downs first. */
export function LeadFormPage() {
  const { id } = useParams()
  const leadId = id ? Number(id) : null
  const { data: options, isLoadingError: optionsFailed, error: optionsError } = useQuery({ queryKey: LEAD_OPTIONS_KEY, queryFn: ({ signal }) => getLeadOptions(signal) })
  const { data: latest, isLoadingError: leadFailed, error: leadError } = useQuery({
    queryKey: leadKey(leadId ?? 0),
    queryFn: ({ signal }) => getLead(leadId!, signal),
    enabled: leadId !== null,
  })
  const lead = useFormBase(latest, leadId)
  if (optionsFailed || leadFailed)
    return <RecordError title="Could not load this lead" error={optionsError ?? leadError} />
  if (!options || (leadId !== null && !lead)) return <PageSkeleton />
  return <LeadForm key={lead?.version ?? 'new'} lead={lead ?? null} options={options} />
}

function LeadForm({ lead, options }: { lead: Lead | null; options: LeadOptions }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const session = useSession()
  const [problem, setProblem] = useState<string | null>(null)
  const [duplicates, setDuplicates] = useState<{ found: DuplicateLead[]; customers: CustomerMatch[]; values: LeadValues } | null>(null)
  const isOpen = !lead || options.statuses.find((s) => s.key === lead.status)?.isOpen !== false
  const form = useForm<LeadValues>({
    resolver: zodResolver(leadSchema({ followUpRequired: options.followUpRequired && isOpen, savedFollowUp: lead?.nextFollowUpDate ?? null })),
    defaultValues: {
      sourceId: lead ? String(lead.sourceId) : '',
      businessName: lead?.businessName ?? '',
      contactName: lead?.contactName ?? '',
      mobile: lead?.mobile ?? '',
      email: lead?.email ?? '',
      city: lead?.city ?? '',
      stateCode: lead?.stateCode ?? options.defaultStateCode ?? '',
      assignedToId: String(lead?.assignedToId ?? session.id),
      nextFollowUpDate: lead?.nextFollowUpDate ?? '',
      notes: lead?.notes ?? '',
    },
  })
  const e = form.formState.errors
  const dirty = form.formState.isDirty
  // A switched-off source or person stays selectable on a lead that already has them.
  const sources = lead && !options.sources.some((s) => s.id === lead.sourceId) ? [{ id: lead.sourceId, name: lead.source ?? '—' }, ...options.sources] : options.sources
  const people = lead && !options.people.some((p) => p.id === lead.assignedToId) ? [{ id: lead.assignedToId, name: lead.assignedTo ?? '—' }, ...options.people] : options.people

  async function save(v: LeadValues) {
    setProblem(null)
    const input: LeadInput = {
      sourceId: Number(v.sourceId),
      businessName: v.businessName.trim(),
      contactName: v.contactName.trim(),
      mobile: v.mobile.trim(),
      email: v.email.trim() || null,
      city: v.city.trim() || null,
      stateCode: v.stateCode,
      assignedToId: options.canAssign ? Number(v.assignedToId) : null,
      notes: v.notes.trim() || null,
      nextFollowUpDate: isOpen && v.nextFollowUpDate ? v.nextFollowUpDate : null,
      version: lead?.version ?? null,
    }
    try {
      const saved = await (lead ? updateLead(lead.id, input) : createLead(input))
      form.reset(v) // clean, so leaving the page does not warn
      await queryClient.invalidateQueries({ queryKey: LEADS_KEY })
      toast({ tone: 'success', title: lead ? 'Lead saved' : `Lead ${saved.number} added` })
      void navigate(`/leads/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'lead')
      form.setError('root.save', { message }) // not saved: leaving still asks (LeaveGuard)
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof LeadValues, { message: text })
      setProblem(message)
    }
  }

  // A mobile number already on another lead or on a customer's contact is a warning, never a block (19 and 25 Nov 2026).
  const submit = form.handleSubmit(async (v) => {
    if (!lead || v.mobile.replace(/\D/g, '').slice(-10) !== lead.mobile) {
      const [found, customers] = await Promise.all([
        findLeadsByMobile(v.mobile, lead?.id ?? null).catch(() => []),
        findCustomerMatches(v.mobile, '').catch(() => []), // no right to see customers: nothing to warn about
      ])
      if (found.length > 0 || customers.length > 0) {
        setDuplicates({ found, customers, values: v })
        return
      }
    }
    await save(v)
  })

  const title = lead ? `Edit ${lead.number}` : 'Add lead'
  return (
    <>
      <Breadcrumbs items={[{ label: 'Leads', to: '/leads' }, ...(lead ? [{ label: lead.number, to: `/leads/${lead.id}` }] : []), { label: lead ? 'Edit' : 'Add lead' }]} />
      <PageHeader title={title} description={lead ? lead.businessName : 'Save the enquiry as it comes in. Sizes and prices come later, from the shop design and the quotation.'} />
      <form onSubmit={submit} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Card>
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Showroom name" required error={e.businessName?.message}>
                  <Input autoFocus autoComplete="off" placeholder="Ruby Jewels" {...form.register('businessName')} />
                </Field>
                <Field label="Source" required hint="Where the enquiry came from." error={e.sourceId?.message}>
                  <Select {...form.register('sourceId')}>
                    <option value="">Choose…</option>
                    {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
                <Field label="Contact name" required error={e.contactName?.message}>
                  <Input autoComplete="off" {...form.register('contactName')} />
                </Field>
                <Field label="Mobile" required error={e.mobile?.message}>
                  <Input type="tel" inputMode="tel" placeholder="98470 12345" {...form.register('mobile')} />
                </Field>
                <Field label="Email" error={e.email?.message}>
                  <Input type="email" autoComplete="off" spellCheck={false} {...form.register('email')} />
                </Field>
                <Field label="City" error={e.city?.message}>
                  <Input autoComplete="off" {...form.register('city')} />
                </Field>
                <Field label="State" required error={e.stateCode?.message}>
                  <Select {...form.register('stateCode')}>
                    <option value="">Choose…</option>
                    {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                  </Select>
                </Field>
                {options.canAssign ? (
                  <Field label="Assigned to" required hint="The salesperson who follows it up." error={e.assignedToId?.message}>
                    <Select {...form.register('assignedToId')}>
                      {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  </Field>
                ) : (
                  <Field label="Assigned to" hint="Your leads stay with you. Your Owner can hand one to someone else.">
                    <Input readOnly value={lead?.assignedTo ?? session.fullName} />
                  </Field>
                )}
                {isOpen && (
                  <Field label="Next follow-up" required={options.followUpRequired} hint="When to call or visit next." error={e.nextFollowUpDate?.message}>
                    <Input type="date" {...form.register('nextFollowUpDate')} />
                    <FollowUpChips
                      onPick={(date) => {
                        form.setValue('nextFollowUpDate', date, { shouldDirty: true })
                        form.clearErrors('nextFollowUpDate')
                      }}
                    />
                  </Field>
                )}
                <Field label="Notes" className={styles.full} hint="Anything useful: what they asked for, best time to call…" error={e.notes?.message}>
                  <Textarea rows={3} {...form.register('notes')} />
                </Field>
              </div>
            </CardBody>
          </Card>
        </div>
        <SaveBar
          dirty={dirty}
          saving={form.formState.isSubmitting}
          saveLabel={lead ? 'Save' : 'Add lead'}
          onCancel={() => void navigate(lead ? `/leads/${lead.id}` : '/leads')}
        />
      </form>
      {duplicates && (
        <Dialog
          open
          onOpenChange={(open) => !open && setDuplicates(null)}
          title={duplicates.customers.length > 0 ? 'This mobile number is already in use' : 'This mobile number is already on a lead'}
          description="Check it is not the same enquiry or customer. You can still save."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDuplicates(null)}>Go back</Button>
              <Button
                variant="primary"
                loading={form.formState.isSubmitting}
                onClick={() => {
                  const values = duplicates.values
                  setDuplicates(null)
                  void save(values)
                }}
              >
                Save anyway
              </Button>
            </>
          }
        >
          <ul className={styles.duplicates}>
            {duplicates.found.map((d) => (
              <li key={d.id}>
                {d.canOpen ? (
                  <Link className={styles.link} to={`/leads/${d.id}`} target="_blank" rel="noopener">
                    {d.businessName}
                  </Link>
                ) : (
                  <strong>{d.businessName}</strong>
                )}{' '}
                <span className={styles.meta}>
                  {d.number} · {statusName(options, d.status)}
                  {d.assignedTo ? ` · ${d.assignedTo}` : ''}
                </span>
              </li>
            ))}
            {duplicates.customers.map((c) => (
              <li key={'c' + c.id}>
                {c.canOpen ? (
                  <Link className={styles.link} to={`/customers/${c.id}`} target="_blank" rel="noopener">
                    {c.businessName}
                  </Link>
                ) : (
                  <strong>{c.businessName}</strong>
                )}{' '}
                <span className={styles.meta}>
                  Customer {c.code}
                  {c.assignedTo ? ` · ${c.assignedTo}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </>
  )
}
