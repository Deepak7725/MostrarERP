import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  Breadcrumbs, Button, Card, CardBody, CardHeader, Checkbox, Dialog, Field, Input, LeaveGuard, Notice, PageHeader, SaveBar, Select, State, Textarea, useToast,
} from '../../shared/ui'
import { letUnsavedWorkGo } from '../../shared/lib/unsavedWork'
import { INDIAN_STATES, isValidGstin, stateName } from '../../shared/lib/india'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { RecordError } from '../../shared/records/RecordError'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { saveProblem } from '../settings/saveProblem'
import { SCREENS, usePermission } from '../auth/permissions'
import { useSession } from '../auth/useSession'
import { backToConvertPath, quotationKey, QUOTATIONS_KEY, returnQuotationId } from '../quotations/quotationsApi'
import { getLead, leadKey, LEADS_KEY, type Lead } from './leadsApi'
import {
  convertLead, createCustomer, CUSTOMER_OPTIONS_KEY, customerKey, CUSTOMERS_KEY, findCustomerMatches, getCustomer, getCustomerOptions,
  updateCustomer, type Customer, type CustomerMatch, type CustomerOptions,
} from './customersApi'
import { customerSchema, formField, toCustomerInput, toNewCustomerInput, type CustomerValues } from './customerSchema'
import styles from './Leads.module.css'

/** Add a customer (/customers/new) or edit one (/customers/:id/edit). Loads the customer and the drop-downs first. */
export function CustomerFormPage() {
  const { id } = useParams()
  const customerId = id ? Number(id) : null
  const { data: options, isLoadingError: optionsFailed, error: optionsError } = useQuery({ queryKey: CUSTOMER_OPTIONS_KEY, queryFn: ({ signal }) => getCustomerOptions(signal) })
  const { data: latest, isLoadingError: customerFailed, error: customerError } = useQuery({
    queryKey: customerKey(customerId ?? 0),
    queryFn: ({ signal }) => getCustomer(customerId!, signal),
    enabled: customerId !== null,
  })
  const customer = useFormBase(latest, customerId)
  if (optionsFailed || customerFailed)
    return <RecordError title="Could not load this customer" error={optionsError ?? customerError} />
  if (!options || (customerId !== null && !customer)) return <PageSkeleton />
  return <CustomerForm key={customer?.version ?? 'new'} customer={customer ?? null} lead={null} options={options} />
}

/** Convert a lead (/leads/:id/convert): the same form, filled in from the lead (decided 25 Nov 2026).
 * Opened from a quotation's Customer said yes box (?quotationId=3), it goes back there. */
export function ConvertLeadPage() {
  const navigate = useNavigate()
  const quotationId = returnQuotationId(useSearchParams()[0])
  const leadId = Number(useParams().id)
  const canCreate = usePermission(SCREENS.customers, 'create')
  const { data: options, isLoadingError: optionsFailed, error: optionsError } = useQuery({ queryKey: CUSTOMER_OPTIONS_KEY, queryFn: ({ signal }) => getCustomerOptions(signal), enabled: canCreate })
  const { data: latest, isLoadingError: leadFailed, error: leadError } = useQuery({ queryKey: leadKey(leadId), queryFn: ({ signal }) => getLead(leadId, signal) })
  const lead = useFormBase(latest, leadId)
  if (!canCreate) return <State kind="error" title="You don't have access to this page" description="Ask your Owner." />
  if (optionsFailed || leadFailed)
    return <RecordError title="Could not load this lead" error={optionsError ?? leadError} />
  if (!options || !lead) return <PageSkeleton />
  if (lead.status === 'Won')
    return (
      <State
        title="This lead is already a customer"
        description={lead.customerCode ? `It was converted to ${lead.customerCode}.` : undefined}
        action={quotationId !== null && <Button onClick={() => void navigate(`/quotations/${quotationId}`)}>Back to the quotation</Button>}
      />
    )
  return <CustomerForm key={lead.version} customer={null} lead={lead} options={options} quotationId={quotationId} />
}

function CustomerForm({ customer, lead, options, quotationId = null }: {
  customer: Customer | null
  lead: Lead | null
  options: CustomerOptions
  /** Go back to this quotation after a lead is converted, or on Cancel. */
  quotationId?: number | null
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const session = useSession()
  const [problem, setProblem] = useState<string | null>(null)
  const [matches, setMatches] = useState<{ found: CustomerMatch[]; values: CustomerValues } | null>(null)
  const [linking, setLinking] = useState(false)
  const isNew = !customer
  const form = useForm<CustomerValues>({
    resolver: zodResolver(customerSchema(isNew)),
    defaultValues: {
      businessName: customer?.businessName ?? lead?.businessName ?? '',
      gstin: customer?.gstin ?? '',
      pan: customer?.pan ?? '',
      addressLine1: customer?.addressLine1 ?? '',
      addressLine2: customer?.addressLine2 ?? '',
      city: customer?.city ?? lead?.city ?? '',
      pinCode: customer?.pinCode ?? '',
      stateCode: customer?.stateCode ?? lead?.stateCode ?? options.defaultStateCode ?? '',
      assignedToId: String(customer?.assignedToId ?? lead?.assignedToId ?? session.id),
      paymentTermDays: String(customer?.paymentTermDays ?? 30), // new customers start at 30 days (owner, 30 Nov 2026)
      notes: customer?.notes ?? lead?.notes ?? '',
      isActive: customer?.isActive ?? true,
      contactName: lead?.contactName ?? '',
      contactRole: '',
      contactMobile: lead?.mobile ?? '',
      contactEmail: lead?.email ?? '',
      addShowroom: lead !== null,
      showroomName: lead?.businessName ?? '',
      showroomAddressLine1: '',
      showroomAddressLine2: '',
      showroomCity: '',
      showroomPinCode: '',
      showroomStateCode: '',
      showroomContactName: '',
      showroomContactMobile: '',
    },
  })
  const e = form.formState.errors
  const dirty = form.formState.isDirty
  const gstin = useWatch({ control: form.control, name: 'gstin' }).trim().toUpperCase()
  const gstinOk = isValidGstin(gstin)
  const addShowroom = useWatch({ control: form.control, name: 'addShowroom' })
  const personId = useWatch({ control: form.control, name: 'assignedToId' })
  // The state is read from a valid GSTIN (spec §3): shown, not picked.
  useEffect(() => {
    if (gstinOk) form.setValue('stateCode', gstin.slice(0, 2), { shouldValidate: true })
  }, [gstin, gstinOk, form])
  // A switched-off person stays selectable on a customer that already has them.
  const people = customer && !options.people.some((p) => p.id === customer.assignedToId) ? [{ id: customer.assignedToId, name: customer.assignedTo ?? '—' }, ...options.people] : options.people
  const handedTo = customer && personId !== String(customer.assignedToId) ? people.find((p) => String(p.id) === personId)?.name : undefined

  function showProblem(err: unknown) {
    const { fields, message } = saveProblem(err, 'customer')
    form.setError('root.save', { message }) // not saved: leaving still asks (LeaveGuard)
    for (const [key, text] of Object.entries(fields)) form.setError(formField(key) as keyof CustomerValues, { message: text })
    setProblem(message)
  }

  async function finish(id: number, what: string) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY }),
      queryClient.invalidateQueries({ queryKey: LEADS_KEY }),
    ])
    toast({ tone: 'success', title: what })
    letUnsavedWorkGo() // saved: a slow screen may still hold the form as changed, and would ask "Leave without saving?"
    if (quotationId === null) return void navigate(`/customers/${id}`)
    // Forget the copy that is still on the lead, so the quotation page waits for the one with the customer.
    queryClient.removeQueries({ queryKey: quotationKey(quotationId) })
    void queryClient.invalidateQueries({ queryKey: QUOTATIONS_KEY })
    void navigate(backToConvertPath(quotationId), { replace: true }) // Back must not land on the used-up form
  }

  async function save(v: CustomerValues) {
    setProblem(null)
    try {
      if (customer) {
        await updateCustomer(customer.id, toCustomerInput(v, options.canAssign, customer.version))
        form.reset(v) // clean, so leaving the page does not warn
        if (handedTo) await queryClient.invalidateQueries() // the open work moved too: every list and record may show another person
        await finish(customer.id, 'Customer saved')
      } else if (lead) {
        const result = await convertLead(lead.id, { existingCustomerId: null, newCustomer: toNewCustomerInput(v, options.canAssign), version: lead.version })
        form.reset(v)
        await finish(result.customerId, `${lead.number} is now customer ${result.code}`)
      } else {
        const created = await createCustomer(toNewCustomerInput(v, options.canAssign))
        form.reset(v)
        await finish(created.id, `Customer ${created.code} added`)
      }
    } catch (err) {
      showProblem(err)
    }
  }

  async function linkTo(match: CustomerMatch) {
    if (!lead) return
    setLinking(true)
    try {
      await convertLead(lead.id, { existingCustomerId: match.id, newCustomer: null, version: lead.version })
      setMatches(null)
      form.reset(form.getValues())
      await queryClient.invalidateQueries({ queryKey: leadKey(lead.id) })
      await finish(match.id, `${lead.number} linked to ${match.code}`)
    } catch (err) {
      setMatches(null)
      showProblem(err)
    } finally {
      setLinking(false)
    }
  }

  // A mobile or GSTIN that already belongs to a customer is a warning with a choice, never a block (decided 25 Nov 2026).
  const submit = form.handleSubmit(async (v) => {
    if (isNew) {
      const found = await findCustomerMatches(v.contactMobile, v.gstin).catch(() => [])
      if (found.length > 0) {
        setMatches({ found, values: v })
        return
      }
    }

    await save(v)
  })

  const title = customer ? `Edit ${customer.code}` : lead ? `Convert ${lead.number} to a customer` : 'Add customer'
  return (
    <>
      <Breadcrumbs
        items={
          lead
            ? [{ label: 'Leads', to: '/leads' }, { label: lead.number, to: `/leads/${lead.id}` }, { label: 'Convert to customer' }]
            : [{ label: 'Customers', to: '/customers' }, ...(customer ? [{ label: customer.code, to: `/customers/${customer.id}` }] : []), { label: customer ? 'Edit' : 'Add customer' }]
        }
      />
      <PageHeader
        title={title}
        description={
          customer
            ? customer.businessName
            : lead
              ? 'Check what we know, add the billing address and GSTIN, then save. The lead becomes Won.'
              : 'A jeweller or brand. Contacts and showrooms can be added later too.'
        }
      />
      <form onSubmit={submit} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Card>
            <CardHeader title="Business" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Business name" required error={e.businessName?.message}>
                  <Input autoFocus autoComplete="off" placeholder="Ruby Jewels" {...form.register('businessName')} />
                </Field>
                <Field label="GSTIN" hint="Optional. The state is read from it." error={e.gstin?.message}>
                  <Input autoComplete="off" spellCheck={false} maxLength={15} placeholder="33ABCDE1234F1Z7" {...form.register('gstin')} />
                </Field>
                <Field label="PAN" hint="Optional. Read from the GSTIN when left blank." error={e.pan?.message}>
                  <Input autoComplete="off" spellCheck={false} maxLength={10} placeholder="ABCDE1234F" {...form.register('pan')} />
                </Field>
                {options.canAssign ? (
                  <Field
                    label="Salesperson"
                    required
                    hint={handedTo
                      ? `${handedTo} also takes over this customer's open work: designs, quotations, orders, job cards, deliveries and draft invoices. Raised invoices stay as ${customer?.assignedTo ?? 'the old salesperson'}'s sales.`
                      : 'Who looks after this customer.'}
                    error={e.assignedToId?.message}
                  >
                    <Select {...form.register('assignedToId')}>
                      {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  </Field>
                ) : (
                  <Field label="Salesperson" hint="Your customers stay with you. Your Owner can hand one to someone else.">
                    <Input readOnly value={customer?.assignedTo ?? session.fullName} />
                  </Field>
                )}
                <Field label="Payment terms (days)" hint="Days after the invoice date. 0 = on delivery." error={e.paymentTermDays?.message}>
                  <Input type="number" inputMode="numeric" min={0} max={365} {...form.register('paymentTermDays')} />
                </Field>
                {customer && (
                  <div className={styles.full}>
                    <Checkbox label="Active" hint="Switch off a customer you no longer deal with. It is hidden from lists, never deleted." {...form.register('isActive')} />
                  </div>
                )}
                <Field label="Notes" className={styles.full} error={e.notes?.message}>
                  <Textarea rows={3} {...form.register('notes')} />
                </Field>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Billing address" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Address line 1" required className={styles.full} error={e.addressLine1?.message}>
                  <Input autoComplete="off" {...form.register('addressLine1')} />
                </Field>
                <Field label="Address line 2" className={styles.full} error={e.addressLine2?.message}>
                  <Input autoComplete="off" {...form.register('addressLine2')} />
                </Field>
                <Field label="City" required error={e.city?.message}>
                  <Input autoComplete="off" {...form.register('city')} />
                </Field>
                <Field label="PIN code" error={e.pinCode?.message}>
                  <Input inputMode="numeric" maxLength={6} placeholder="641001" {...form.register('pinCode')} />
                </Field>
                {gstinOk ? (
                  <Field label="State" hint="Read from the GSTIN.">
                    <Input readOnly value={stateName(gstin.slice(0, 2))} />
                  </Field>
                ) : (
                  <Field label="State" required hint="Decides CGST + SGST or IGST." error={e.stateCode?.message}>
                    <Select {...form.register('stateCode')}>
                      <option value="">Choose…</option>
                      {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                    </Select>
                  </Field>
                )}
              </div>
            </CardBody>
          </Card>

          {isNew && (
            <Card>
              <CardHeader title="First contact" />
              <CardBody>
                <div className={styles.formGrid}>
                  <Field label="Contact name" required error={e.contactName?.message}>
                    <Input autoComplete="off" {...form.register('contactName')} />
                  </Field>
                  <Field label="Role" hint="For example Owner or Store manager." error={e.contactRole?.message}>
                    <Input autoComplete="off" {...form.register('contactRole')} />
                  </Field>
                  <Field label="Mobile" required hint="Also used for WhatsApp." error={e.contactMobile?.message}>
                    <Input type="tel" inputMode="tel" placeholder="98470 12345" {...form.register('contactMobile')} />
                  </Field>
                  <Field label="Email" error={e.contactEmail?.message}>
                    <Input type="email" autoComplete="off" spellCheck={false} {...form.register('contactEmail')} />
                  </Field>
                </div>
              </CardBody>
            </Card>
          )}

          {isNew && (
            <Card>
              <CardHeader title="First showroom" />
              <CardBody>
                <div className={styles.stack}>
                  <Checkbox label="Add a showroom (delivery and installation site)" hint="You can add more on the customer page." {...form.register('addShowroom')} />
                  {addShowroom && (
                    <div className={styles.formGrid}>
                      <Field label="Showroom name" required error={e.showroomName?.message}>
                        <Input autoComplete="off" {...form.register('showroomName')} />
                      </Field>
                      <Field label="Address" hint="Leave blank to use the billing address." error={e.showroomAddressLine1?.message}>
                        <Input autoComplete="off" {...form.register('showroomAddressLine1')} />
                      </Field>
                      <Field label="City" hint="Blank = billing city." error={e.showroomCity?.message}>
                        <Input autoComplete="off" {...form.register('showroomCity')} />
                      </Field>
                      <Field label="Person to meet" error={e.showroomContactName?.message}>
                        <Input autoComplete="off" {...form.register('showroomContactName')} />
                      </Field>
                      <Field label="Their mobile" error={e.showroomContactMobile?.message}>
                        <Input type="tel" inputMode="tel" {...form.register('showroomContactMobile')} />
                      </Field>
                    </div>
                  )}
                </div>
              </CardBody>
            </Card>
          )}
        </div>
        <SaveBar
          dirty={dirty}
          canSave={dirty || lead !== null}
          saving={form.formState.isSubmitting}
          saveLabel={customer ? 'Save' : lead ? 'Convert to customer' : 'Add customer'}
          onCancel={() => void navigate(customer ? `/customers/${customer.id}` : quotationId !== null ? `/quotations/${quotationId}` : lead ? `/leads/${lead.id}` : '/customers', { replace: quotationId !== null })}
        />
      </form>
      {matches && (
        <Dialog
          open
          onOpenChange={(open) => !open && setMatches(null)}
          title={matches.found.length === 1 ? 'A customer with this mobile or GSTIN exists' : 'Customers with this mobile or GSTIN exist'}
          description={lead ? 'Link the lead to the customer you already have, or create a new one.' : 'Check it is not the same customer. You can still save.'}
          footer={
            <>
              <Button variant="ghost" onClick={() => setMatches(null)}>Go back</Button>
              <Button
                variant={lead ? 'secondary' : 'primary'}
                loading={form.formState.isSubmitting}
                onClick={() => {
                  const values = matches.values
                  setMatches(null)
                  void save(values)
                }}
              >
                {lead ? 'Create a new customer' : 'Save anyway'}
              </Button>
            </>
          }
        >
          <ul className={styles.duplicates}>
            {matches.found.map((m) => (
              <li key={m.id} className={styles.matchRow}>
                <span>
                  {m.canOpen ? (
                    <Link className={styles.link} to={`/customers/${m.id}`} target="_blank" rel="noopener">{m.businessName}</Link>
                  ) : (
                    <strong>{m.businessName}</strong>
                  )}{' '}
                  <span className={styles.meta}>
                    {m.code} · same {m.matchedOn.toLowerCase()}
                    {m.assignedTo ? ` · ${m.assignedTo}` : ''}
                    {m.isActive ? '' : ' · switched off'}
                    {m.canOpen ? '' : ' · ask the Owner to link it'}
                  </span>
                </span>
                {lead && m.canOpen && <Button size="sm" variant="primary" loading={linking} onClick={() => void linkTo(m)}>Link lead to this customer</Button>}
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </>
  )
}
