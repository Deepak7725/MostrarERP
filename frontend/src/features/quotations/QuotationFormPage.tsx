import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Image, PenLine, Plus, Shapes, Trash2 } from 'lucide-react'
import {
  Breadcrumbs, Button, Card, CardBody, CardHeader, ChoiceChips, Dialog, Field, Input, LeaveGuard, LineCell, LinesTable, MoneyInput, Notice,
  PageHeader, SaveBar, SearchInput, Select, Skeleton, State, Textarea, useToast,
} from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { formatDateTime, formatINR } from '../../shared/lib/format'
import { INDIAN_STATES } from '../../shared/lib/india'
import { attachmentUrl } from '../../shared/records/recordsApi'
import { letUnsavedWorkGo } from '../../shared/lib/unsavedWork'
import { LengthInput } from '../../shared/length/LengthField'
import { useLengthUnit } from '../../shared/length/lengthUnit'
import { getProductOptions, PRODUCT_OPTIONS_KEY } from '../catalogue/productsApi'
import { useSession } from '../auth/useSession'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { saveProblem } from '../settings/saveProblem'
import { getCustomer, getCustomers } from '../crm/customersApi'
import { getLead, getLeads, todayIst } from '../crm/leadsApi'
import { dropDraft, keepDraft, newKey, ownKey } from '../site-designer/designDraft'
import { LockedQuotation } from './LockedQuotation'
import { ProductPicker } from './ProductPicker'
import { Totals } from './QuotationPage'
import {
  createQuotation, docNo, getQuotation, getQuotationOptions, previewQuotation, QUOTATION_OPTIONS_KEY, quotationKey, QUOTATIONS_KEY, updateQuotation,
  type Quotation, type QuotationOptions,
} from './quotationsApi'
import {
  addDays, formField, newCharge, newTypedLine, quotationSchema, toInput, toPreview, toValues, type LineValues, type QuotationValues,
} from './quotationSchema'
import { quotationDraftKey, readQuotationDraft } from './quotationDraft'
import { chargeAmount } from '../design-library/designSchema'
import styles from './Quotations.module.css'
import page from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

/** Who the quotation is for: a customer (with showrooms) or a lead. */
interface Party {
  customerId: number | null
  leadId: number | null
  name: string
  code: string
  stateCode: string
  showrooms: { id: number; name: string; stateCode: string }[]
  /** The customer's or lead's salesperson: a new quotation starts with them (owner, 30 Nov 2026). */
  assignedToId: number | null
}

/**
 * New quotation (/quotations/new, optionally ?customerId= or ?leadId=) or edit a Draft (/quotations/:id/edit).
 * A new one first asks who it is for, then opens the editor.
 */
export function QuotationFormPage() {
  const { id } = useParams()
  const [search] = useSearchParams()
  const quotationId = id ? Number(id) : null
  const [picked, setPicked] = useState<{ customerId: number | null; leadId: number | null } | null>(() => {
    const customerId = Number(search.get('customerId')) || null
    const leadId = Number(search.get('leadId')) || null
    return customerId || leadId ? { customerId, leadId } : null
  })
  const { data: options, isLoadingError: optionsFailed, error: optionsError } = useQuery({ queryKey: QUOTATION_OPTIONS_KEY, queryFn: ({ signal }) => getQuotationOptions(signal) })
  const { data: latest, isLoadingError: quotationFailed, error: quotationError } = useQuery({
    queryKey: quotationKey(quotationId ?? 0),
    queryFn: ({ signal }) => getQuotation(quotationId!, signal),
    enabled: quotationId !== null,
  })
  // The saved quotation unsaved changes were made on: a newer one from the server never replaces them (Save then says so).
  const [holding, setHolding] = useState<Quotation | null>(null)
  const quotation = holding?.id === quotationId ? holding : latest
  const target = quotation ? { customerId: quotation.customerId, leadId: quotation.leadId } : picked
  const { data: party, isLoadingError: partyFailed, error: partyError } = useQuery({
    queryKey: ['quotations', 'party', target?.customerId ?? 0, target?.leadId ?? 0],
    queryFn: async ({ signal }): Promise<Party> => {
      if (target!.customerId) {
        const c = await getCustomer(target!.customerId, signal)
        return { customerId: c.id, leadId: null, name: c.businessName, code: c.code, stateCode: c.stateCode, showrooms: c.showrooms, assignedToId: c.assignedToId }
      }
      const l = await getLead(target!.leadId!, signal)
      return { customerId: null, leadId: l.id, name: l.businessName, code: l.number, stateCode: l.stateCode, showrooms: [], assignedToId: l.assignedToId }
    },
    enabled: target !== null,
    // The form takes its place of supply and showrooms from this once, so never start from an old copy: a customer
    // edited a minute ago (state changed) must not give the old GST type (role test, 30 Nov 2026).
    gcTime: 0,
  })

  // A refresh in the background that fails (the connection dropped) never closes an open editor.
  if ((optionsFailed && !options) || (quotationFailed && !quotation) || (partyFailed && !party)) {
    return <RecordError title="Could not load this quotation" error={optionsError ?? quotationError ?? partyError} />
  }
  if (!options || (quotationId !== null && !quotation)) return <PageSkeleton />
  if (quotation && !quotation.canEdit) return <LockedQuotation key={quotation.id} quotation={quotation} />
  if (!target) return <PartyPicker onPick={setPicked} />
  if (!party) return <PageSkeleton />
  return (
    <QuotationForm
      key={quotation ? `${quotation.id}-${quotation.version}` : `new-${party.customerId}-${party.leadId}`}
      quotation={quotation ?? null}
      party={party}
      options={options}
      onChangeParty={quotation ? null : () => setPicked(null)}
      onHolding={setHolding}
    />
  )
}

/**
 * Step 1 of a new quotation or shop design: pick a customer or an open lead (decided 25 Nov 2026: either can be quoted).
 * The wording defaults to the quotation's.
 */
export function PartyPicker({
  onPick,
  list = { label: 'Quotations', to: '/quotations' },
  title = 'New quotation',
  description = 'Who is it for? A lead can be quoted before it becomes a customer.',
  confirm,
}: {
  onPick: (p: { customerId: number | null; leadId: number | null }) => void
  list?: { label: string; to: string }
  title?: string
  description?: string
  /** A tap only chooses; `label` ("Save for Joy Jewels") on the button at the bottom picks. For a screen where a tap too many must not decide (task K.2a). */
  confirm?: { label: (name: string) => string; back: string; onBack: () => void }
}) {
  const [kind, setKind] = useState<'customer' | 'lead'>('customer')
  const [text, setText] = useState('')
  const [chosen, setChosen] = useState<{ kind: typeof kind; id: number; name: string } | null>(null)
  const pick = (p: { kind: typeof kind; id: number }) => onPick(p.kind === 'customer' ? { customerId: p.id, leadId: null } : { customerId: null, leadId: p.id })
  const term = useDebounced(text, 300)
  const { data, isPending, isLoadingError: isError } = useQuery({
    queryKey: ['quotations', 'party-search', kind, term],
    queryFn: async ({ signal }) =>
      kind === 'customer'
        ? (await getCustomers({ sort: 'businessName', search: term, assignedToId: '', showInactive: false, page: 1, pageSize: 8 }, signal)).items.map((c) => ({
            id: c.id, name: c.businessName, meta: [c.code, c.city, c.contactMobile].filter(Boolean).join(' · '),
          }))
        : (await getLeads({ sort: '-createdAtUtc', search: term, status: 'open', sourceId: '', assignedToId: '', page: 1, pageSize: 8 }, signal)).items.map((l) => ({
            id: l.id, name: l.businessName, meta: [l.number, l.city, l.mobile].filter(Boolean).join(' · '),
          })),
    placeholderData: keepPreviousData,
  })
  return (
    <>
      <Breadcrumbs items={[list, { label: title }]} />
      <PageHeader title={title} description={description} />
      <Card>
        <CardBody>
          <div className={page.stack}>
            <ChoiceChips
              aria-label="For a customer or a lead"
              options={[{ value: 'customer', label: 'Customer' }, { value: 'lead', label: 'Lead' }]}
              value={kind}
              onChange={(v) => setKind(v)}
            />
            <SearchInput label={kind === 'customer' ? 'Search customers' : 'Search open leads'} placeholder="Name, number, city or mobile" value={text} onChange={setText} />
            {isError ? (
              <State kind="error" title="Could not search" />
            ) : isPending ? (
              <div className={page.stack} role="status" aria-label="Loading names">{[1, 2, 3, 4].map((n) => <Skeleton key={n} height="3.5rem" />)}</div>
            ) : data.length === 0 ? (
              <State title={kind === 'customer' ? 'No customer matches' : 'No open lead matches'} description="Change the search." />
            ) : (
              <ul className={page.plainList}>
                {data.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={styles.partyButton}
                      aria-pressed={confirm && (chosen?.kind === kind && chosen.id === p.id)}
                      onClick={() => (confirm ? setChosen({ kind, id: p.id, name: p.name }) : pick({ kind, id: p.id }))}
                    >
                      <strong>{p.name}</strong>
                      <span className={page.meta}>{p.meta}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardBody>
      </Card>
      {confirm && (
        <form className={styles.pickBar} onSubmit={(ev) => { ev.preventDefault(); if (chosen) pick(chosen) }}>
          <SaveBar dirty={!!chosen} note={chosen ? '' : `Tap a ${kind}`} saveLabel={chosen ? confirm.label(chosen.name) : 'Save'} cancelLabel={confirm.back} onCancel={confirm.onBack} />
        </form>
      )}
    </>
  )
}

/** The active items, plus the one the line already has even if it was switched off since. */
const active = <T extends { id: number; isActive: boolean }>(items: T[], current: string) => items.filter((i) => i.isActive || String(i.id) === current)

function QuotationForm({ quotation, party, options, onChangeParty, onHolding }: {
  quotation: Quotation | null
  party: Party
  options: QuotationOptions
  onChangeParty: (() => void) | null
  onHolding: (quotation: Quotation | null) => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const [picking, setPicking] = useState<{ index: number | null } | null>(null)
  const form = useForm<QuotationValues>({
    resolver: zodResolver(quotationSchema),
    defaultValues: toValues(
      quotation,
      {
        validTill: addDays(todayIst(), options.validityDays),
        placeOfSupply: party.showrooms[0]?.stateCode ?? party.stateCode,
        showroomId: party.showrooms[0]?.id ?? null,
        terms: options.defaultTerms,
        // the customer's salesperson when they are in the list (else "Me"), so their quotation and order show for them
        assignedToId: options.people.some((p) => p.id === party.assignedToId) ? party.assignedToId : null,
      },
      options.hsnCodes,
    ),
  })
  const lines = useFieldArray({ control: form.control, name: 'lines' })
  const charges = useFieldArray({ control: form.control, name: 'charges' })
  const values = useWatch({ control: form.control })
  const e = form.formState.errors
  const dirty = form.formState.isDirty

  // Unsaved work is kept on this device and offered back, the same way as in the Site designer (SiteDesignFormPage, F.27 and F.33).
  const me = useSession()
  const copyKey = quotationDraftKey(me.id, quotation?.id ?? null, party)
  const [kept, setKept] = useState(() => readQuotationDraft(copyKey))
  const [noRoom, setNoRoom] = useState(false)
  const [editor] = useState(newKey)
  const myKey = ownKey(copyKey, editor) // another tab keeps its own
  const clientKey = useRef(editor) // task F.43: a new quotation's own key, so saving it again after a lost answer never makes a second one
  const [newer, setNewer] = useState<Quotation | null>(null) // the version someone else saved, when Save found one
  const [finished, setFinished] = useState(false) // saved: this page is about to close
  const savedSince = !!kept && kept.version !== (quotation?.version ?? null)
  const keepNow = () => keepDraft(myKey, { at: new Date().toISOString(), version: quotation?.version ?? null, values: form.getValues(), clientKey: clientKey.current })
  useEffect(() => onHolding(dirty || finished ? quotation : null), [dirty, finished, quotation, onHolding])
  const keepLater = useEffectEvent(() => { if (dirty && !kept) setNoRoom(!keepNow()) })
  useEffect(() => {
    if (kept) return // the person has not chosen yet
    if (!dirty) return dropDraft(myKey)
    const timer = window.setTimeout(() => keepLater(), 500)
    return () => window.clearTimeout(timer)
  }, [values, dirty, kept, myKey])
  // At once when the tab is hidden: a tablet may close it without another word.
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') keepLater() }
    document.addEventListener('visibilitychange', hidden)
    return () => document.removeEventListener('visibilitychange', hidden)
  }, [])
  const bringBack = () => {
    form.reset(kept!.values, { keepDefaultValues: true })
    clientKey.current = kept!.clientKey ?? clientKey.current
    if (keepNow()) dropDraft(kept!.key) // it is this editor's copy now
    setKept(null)
  }

  // Live totals from the server's GST calculator, a moment after typing stops; the last good totals stay while a row is half typed.
  const request = useDebounced(JSON.stringify(toPreview(values)), 400)
  const preview = useQuery({
    queryKey: ['quotations', 'preview', request],
    queryFn: ({ signal }) => previewQuotation(JSON.parse(request), signal),
    enabled: request !== 'null' && (values.lines?.length ?? 0) + (values.charges?.length ?? 0) > 0,
    placeholderData: keepPreviousData,
  })
  const rowResults = preview.data && preview.data.lines.length === (values.lines?.length ?? 0) ? preview.data.lines : null

  /** `version` = the saved one these changes go on: the one opened, or (Save mine) the one someone else saved since. */
  async function save(v: QuotationValues, version = quotation?.version ?? null) {
    setProblem(null)
    try {
      const input = toInput(v, { customerId: party.customerId, leadId: party.leadId }, version)
      const saved = quotation ? await updateQuotation(quotation.id, input) : await createQuotation({ ...input, clientKey: clientKey.current })
      dropDraft(myKey)
      setFinished(true)
      form.reset(v)
      queryClient.setQueryData(quotationKey(saved.id), saved)
      await queryClient.invalidateQueries({ queryKey: QUOTATIONS_KEY })
      toast({ tone: 'success', title: quotation ? 'Quotation saved' : `Quotation ${saved.number} made` })
      letUnsavedWorkGo() // saved: a refresh answered before the page is redrawn must not make LeaveGuard ask
      void navigate(`/quotations/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'quotation')
      form.setError('root.save', { message }) // not saved: leaving still asks (LeaveGuard)
      // Someone else saved or sent it meanwhile. Closing the page would throw the changes away, so offer a way on.
      const refused = err instanceof ApiError && (err.status === 409 || err.status === 422)
      const now = quotation && refused ? await getQuotation(quotation.id).catch(() => null) : null
      if (now && !now.canEdit && keepNow()) { // LockedQuotation offers them
        queryClient.setQueryData(quotationKey(now.id), now)
        return onHolding(null)
      }
      if (now?.canEdit && refused && err.status === 409) return setNewer(now)
      const known = new Set(['showroomId', 'validTill', 'placeOfSupply', 'assignedToId', 'terms', 'notes'])
      for (const [key, text] of Object.entries(fields)) {
        const field = formField(key)
        if (known.has(field) || /^(lines|charges)\.\d+\./.test(field)) form.setError(field as keyof QuotationValues, { message: text })
      }
      const why = !refused || err.status !== 409 ? message
        : quotation ? 'Someone else saved this quotation meanwhile. Press Save again to choose what to keep.'
        : 'Your earlier Save has just arrived. Press Save again to add your latest changes.'
      setProblem(`Not saved. Your changes are still here. ${why}`)
    }
  }

  const pickLine = (line: LineValues) => {
    if (picking?.index == null) lines.append(line)
    else lines.update(picking.index, line)
  }

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'Quotations', to: '/quotations' },
          ...(quotation ? [{ label: docNo(quotation), to: `/quotations/${quotation.id}` }] : []),
          { label: quotation ? 'Edit' : 'New quotation' },
        ]}
      />
      <PageHeader title={quotation ? `Edit ${docNo(quotation)}` : 'New quotation'} description={`${party.code} · ${party.name}`} />
      <form onSubmit={(ev) => void form.handleSubmit((v) => save(v))(ev)} noValidate>
        <LeaveGuard when={dirty} onLeave={() => dropDraft(myKey)} />
        {kept && (
          // Closing leaves the copy under its own key: it is offered at the next opening. Its key: with two copies the second
          // one comes in a new box, so Enter pressed twice never throws both away.
          <Dialog key={kept.key} open onOpenChange={(open) => !open && setKept(null)} title="Unsaved changes found" description={`You changed this quotation on ${formatDateTime(kept.at)} and did not save.`}
            footer={
              <>
                <Button variant={savedSince ? 'secondary' : 'ghost'} onClick={() => { dropDraft(kept.key); setKept(readQuotationDraft(copyKey)) }}>Throw away</Button>
                <Button data-first variant={savedSince ? 'secondary' : 'primary'} onClick={bringBack}>Bring back</Button>
              </>
            }>
            <div className={page.stack}>
              {savedSince && <Notice tone="warn">The quotation was saved again after that. Bringing these changes back replaces what was saved since.</Notice>}
              <p>Closing this box keeps these changes for later.</p>
            </div>
          </Dialog>
        )}
        {newer && (
          <Dialog open onOpenChange={(open) => !open && setNewer(null)} title="This quotation was saved meanwhile" description="A newer version was saved. Your changes are still here."
            footer={
              <>
                <Button variant="ghost" onClick={() => {
                  dropDraft(myKey)
                  queryClient.setQueryData(quotationKey(newer.id), newer)
                  onHolding(null)
                }}>Use the newer one</Button>
                <Button variant="primary" onClick={() => { setNewer(null); void form.handleSubmit((v) => save(v, newer.version))() }}>Save mine</Button>
              </>
            }>
            <p>Someone else saved it, or your last Save reached the server but its answer did not reach you.</p>
            <p><strong>Save mine</strong> replaces what was saved. <strong>Use the newer one</strong> throws your changes away.</p>
          </Dialog>
        )}
        {/* While a save is on its way nothing can be changed, or that change would be lost. */}
        <div className={page.formCards} inert={form.formState.isSubmitting}>
          {noRoom && dirty && <Notice tone="warn">This device has no room to keep a copy of your unsaved changes. Save often.</Notice>}
          {problem && <Notice tone="bad">{problem}</Notice>}
          {quotation?.turnedDownReason && <Notice tone="warn">Discount turned down: {quotation.turnedDownReason}</Notice>}

          <Card>
            <CardHeader title="Quote to" />
            <CardBody>
              <div className={page.formGrid}>
                <div className={`${styles.chosen} ${page.full}`}>
                  <span className={page.person}>
                    <strong>{party.name}</strong>
                    <span className={page.meta}>{party.customerId ? 'Customer' : 'Lead'} · {party.code}</span>
                  </span>
                  {onChangeParty && <Button variant="ghost" size="sm" onClick={onChangeParty}>Change</Button>}
                </div>
                {party.customerId && (
                  <Field label="Showroom" hint="Where the goods go." error={e.showroomId?.message}>
                    <Select
                      {...form.register('showroomId', {
                        onChange: (ev) => {
                          const state = party.showrooms.find((s) => String(s.id) === ev.target.value)?.stateCode ?? party.stateCode
                          form.setValue('placeOfSupply', state, { shouldDirty: true })
                        },
                      })}
                    >
                      <option value="">None</option>
                      {party.showrooms.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  </Field>
                )}
                <Field label="Place of supply" required hint="Same state as yours = CGST + SGST; another state = IGST." error={e.placeOfSupply?.message}>
                  <Select {...form.register('placeOfSupply')}>
                    <option value="">Choose…</option>
                    {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
                  </Select>
                </Field>
                <Field label="Valid till" required error={e.validTill?.message}>
                  <Input type="date" min={quotation?.quoteDate ?? todayIst()} {...form.register('validTill')} />
                </Field>
                {options.canAssign && (
                  <Field label="Salesperson" error={e.assignedToId?.message}>
                    <Select {...form.register('assignedToId')}>
                      <option value="">Me</option>
                      {options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  </Field>
                )}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Lines" />
            <CardBody>
              {typeof e.lines?.message === 'string' && <Notice tone="bad">{e.lines.message}</Notice>}
              {lines.fields.length > 0 && (
                <LinesTable caption="Quotation lines" columns={['Item', 'Qty', 'Unit', 'Rate', 'Disc %', 'GST', { header: 'Taxable', num: true }]}>
                  {lines.fields.map((row, i) => (
                    <LineRow key={row.id} form={form} index={i} options={options} taxable={rowResults?.[i]?.taxable}
                      onChange={() => setPicking({ index: i })} onRemove={() => lines.remove(i)} />
                  ))}
                </LinesTable>
              )}
              <div className={page.addRow}>
                <Button variant="secondary" icon={<Shapes />} onClick={() => setPicking({ index: null })}>Add product</Button>
                <Button variant="secondary" icon={<PenLine />} onClick={() => lines.append(newTypedLine())}>Add typed line</Button>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Other charges and totals" />
            <CardBody>
              <div className={page.bottom}>
                <div className={page.stack}>
                  {charges.fields.length === 0 && <p className={page.meta}>Transport, installation, packing… each with its own GST. Never discounted.</p>}
                  {charges.fields.map((row, i) => (
                    <div key={row.id} className={styles.charge}>
                      <Field label="Charge" error={e.charges?.[i]?.name?.message}>
                        <Input placeholder="Transport" {...form.register(`charges.${i}.name`)} />
                      </Field>
                      <Field label="Amount" error={e.charges?.[i]?.amount?.message}>
                        <MoneyInput {...form.register(`charges.${i}.amount`)} />
                      </Field>
                      <Field label="GST" error={e.charges?.[i]?.taxRateId?.message}>
                        <Select {...form.register(`charges.${i}.taxRateId`)}>
                          <option value="">Choose…</option>
                          {active(options.taxRates, values.charges?.[i]?.taxRateId ?? '').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </Select>
                      </Field>
                      <Field label="HSN/SAC">
                        <Select {...form.register(`charges.${i}.hsnCodeId`)}>
                          <option value="">None</option>
                          {active(options.hsnCodes, values.charges?.[i]?.hsnCodeId ?? '').map((h) => <option key={h.id} value={h.id}>{h.code} · {h.description}</option>)}
                        </Select>
                      </Field>
                      <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove charge ${i + 1}`} onClick={() => charges.remove(i)} />
                    </div>
                  ))}
                  <div className={styles.chargeAdd}>
                    {options.extraCharges.length > 0 && (
                      <Select
                        aria-label="Add a charge from the list"
                        value=""
                        onChange={(ev) => {
                          const picked = options.extraCharges.find((c) => String(c.id) === ev.target.value)
                          if (!picked) return
                          const itemsTaxable = (preview.data?.lines ?? []).reduce((sum, l) => sum + l.taxable, 0)
                          charges.append({ name: picked.name, amount: String(chargeAmount(picked, itemsTaxable)), taxRateId: String(picked.taxRateId), hsnCodeId: picked.hsnCodeId ? String(picked.hsnCodeId) : '' })
                        }}
                      >
                        <option value="">Add from list…</option>
                        {options.extraCharges.map((c) => <option key={c.id} value={c.id}>{c.defaultPercent !== null ? `${c.name} (${c.defaultPercent}% of items)` : c.name}</option>)}
                      </Select>
                    )}
                    <Button variant="secondary" icon={<Plus />} onClick={() => charges.append(newCharge())}>Add charge</Button>
                  </div>
                </div>
                <div className={page.stack}>
                  {preview.data && lines.fields.length > 0 ? <Totals totals={preview.data.totals} /> : <p className={page.meta}>Totals appear as you add lines.</p>}
                  {preview.data?.needsApproval && (
                    <Notice tone="info">
                      A discount of {preview.data.totals.highestDiscountPercent}% is above your limit
                      {options.maxDiscountPercent !== null ? ` of ${options.maxDiscountPercent}%` : ''}.{' '}
                      {(quotation?.approvedDiscountPercent ?? 0) >= preview.data.totals.highestDiscountPercent
                        ? `The Owner allowed up to ${quotation?.approvedDiscountPercent}%. They are asked again only if you add or raise a discount above your limit, or give it on more pieces.`
                        : 'The Owner approves it before it can be sent.'}
                    </Notice>
                  )}
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Terms and notes" />
            <CardBody>
              <div className={page.formGrid}>
                <Field label="Terms" hint="Printed on the quotation. Starts from Settings → Templates." className={page.full} error={e.terms?.message}>
                  <Textarea rows={5} {...form.register('terms')} />
                </Field>
                <Field label="Notes" hint="For your team; not printed." className={page.full} error={e.notes?.message}>
                  <Textarea rows={2} {...form.register('notes')} />
                </Field>
              </div>
            </CardBody>
          </Card>
        </div>
        <SaveBar
          dirty={dirty}
          canSave={dirty || !quotation}
          saving={form.formState.isSubmitting}
          saveLabel={quotation ? 'Save' : 'Save quotation'}
          summary={preview.data && lines.fields.length > 0 ? <>Total <strong>{formatINR(preview.data.totals.grandTotal)}</strong></> : undefined}
          onCancel={() => void navigate(quotation ? `/quotations/${quotation.id}` : '/quotations')}
        />
      </form>
      {picking && (
        <ProductPicker
          line={picking.index === null ? null : (form.getValues(`lines.${picking.index}`) as LineValues)}
          onPick={pickLine}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  )
}

/** One editor row: a product line (rate from the catalogue, read-only) or a typed line (everything typed). */
function LineRow({ form, index: i, options, taxable, onChange, onRemove }: {
  form: UseFormReturn<QuotationValues>
  index: number
  options: QuotationOptions
  taxable: number | undefined
  onChange: () => void
  onRemove: () => void
}) {
  const line = useWatch({ control: form.control, name: `lines.${i}` })
  const err = form.formState.errors.lines?.[i]
  const isProduct = line.variantId !== null
  const gst = options.taxRates.find((r) => String(r.id) === line.taxRateId)
  const unit = options.units.find((u) => String(u.id) === line.unitId)

  return (
    <tr>
      <LineCell wide>
        <span className={styles.itemCell}>
          {isProduct && (
            <span className={styles.thumb}>{line.photoId ? <img src={attachmentUrl(line.photoId)} alt="" /> : <Image size={18} aria-hidden="true" />}</span>
          )}
          <span className={page.itemText}>
            {isProduct && <span className={page.meta}>{[line.label, line.finish, line.colour].filter(Boolean).join(' · ')}</span>}
            <Field label={`Line ${i + 1} description`} hideLabel error={err?.description?.message}>
              <Input placeholder={isProduct ? undefined : 'Counter set with arch backdrop'} {...form.register(`lines.${i}.description`)} />
            </Field>
            {!isProduct && (
              <Field label={`Line ${i + 1} HSN/SAC code`} hideLabel>
                <Select
                  {...form.register(`lines.${i}.hsnCodeId`, {
                    onChange: (ev) => {
                      const usual = options.hsnCodes.find((h) => String(h.id) === ev.target.value)?.defaultTaxRateId
                      if (usual) form.setValue(`lines.${i}.taxRateId`, String(usual), { shouldDirty: true })
                    },
                  })}
                >
                  <option value="">HSN/SAC code (optional)</option>
                  {active(options.hsnCodes, line.hsnCodeId).map((h) => <option key={h.id} value={h.id}>{h.code} · {h.description}</option>)}
                </Select>
              </Field>
            )}
            {!isProduct && <TypedLineDetails form={form} index={i} />}
            <span className={page.lineActions}>
              {isProduct && <Button variant="ghost" size="sm" onClick={onChange}>Change</Button>}
              <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove line ${i + 1}`} onClick={onRemove}>Remove</Button>
            </span>
          </span>
        </span>
      </LineCell>
      <LineCell label="Qty">
        <Field label={`Line ${i + 1} quantity`} hideLabel error={err?.quantity?.message}>
          <Input inputMode="decimal" className={page.narrow} {...form.register(`lines.${i}.quantity`)} />
        </Field>
      </LineCell>
      <LineCell label="Unit">
        {isProduct ? (
          <span className={page.nowrap}>{unit?.name ?? ''}</span>
        ) : (
          <Field label={`Line ${i + 1} unit`} hideLabel error={err?.unitId?.message}>
            <Select className={page.narrow} {...form.register(`lines.${i}.unitId`)}>
              <option value="">Unit…</option>
              {active(options.units, line.unitId).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </Select>
          </Field>
        )}
      </LineCell>
      <LineCell label="Rate">
        {isProduct ? (
          <span className={page.num} title="From the price list">{formatINR(Number(line.rate))}</span>
        ) : (
          <Field label={`Line ${i + 1} rate`} hideLabel error={err?.rate?.message}>
            <MoneyInput className={page.mid} {...form.register(`lines.${i}.rate`)} />
          </Field>
        )}
      </LineCell>
      <LineCell label="Disc %">
        <Field label={`Line ${i + 1} discount %`} hideLabel error={err?.discount?.message}>
          <Input inputMode="decimal" placeholder="0" className={page.narrow} {...form.register(`lines.${i}.discount`)} />
        </Field>
      </LineCell>
      <LineCell label="GST">
        {isProduct ? (
          <span className={page.nowrap}>{gst?.name ?? ''}</span>
        ) : (
          <Field label={`Line ${i + 1} GST`} hideLabel error={err?.taxRateId?.message}>
            <Select className={page.mid} {...form.register(`lines.${i}.taxRateId`)}>
              <option value="">GST…</option>
              {active(options.taxRates, line.taxRateId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        )}
      </LineCell>
      <LineCell num label="Taxable">
        {taxable === undefined ? '—' : formatINR(taxable)}
      </LineCell>
    </tr>
  )
}

/** Task E.11: a typed line's optional L × W × H (in the chosen unit, stored in mm), finish and colour, like a product line. */
function TypedLineDetails({ form, index: i }: { form: UseFormReturn<QuotationValues>; index: number }) {
  const unit = useLengthUnit()
  const { data: lists } = useQuery({ queryKey: PRODUCT_OPTIONS_KEY, queryFn: ({ signal }) => getProductOptions(signal) })
  const line = useWatch({ control: form.control, name: `lines.${i}` })
  const err = form.formState.errors.lines?.[i]
  const sizes = [['lengthMm', 'L'], ['widthMm', 'W'], ['heightMm', 'H']] as const
  return (
    <span className={styles.typedDetails}>
      <span className={`${page.meta} ${styles.sizeCaption}`} aria-hidden="true">Size L × W × H ({unit}) · optional</span>
      <span className={styles.sizeBoxes}>
        {sizes.map(([key, short]) => (
          <Field key={key} label={`Line ${i + 1} ${short} (${unit})`} hideLabel error={err?.[key]?.message}>
            <Controller
              control={form.control}
              name={`lines.${i}.${key}`}
              render={({ field }) => (
                <LengthInput
                  unit={unit} placeholder={`${short} (${unit})`} name={field.name} ref={field.ref} onBlur={field.onBlur}
                  valueMm={field.value === '' ? null : Number(field.value)} onChangeMm={(mm) => field.onChange(mm === null ? '' : String(mm))}
                />
              )}
            />
          </Field>
        ))}
      </span>
      {/* Drawn once the lists are in, so a saved finish or colour is selected when the box appears. */}
      {lists && (
        <>
          <Field label={`Line ${i + 1} finish`} hideLabel error={err?.finishId?.message}>
            <Select {...form.register(`lines.${i}.finishId`)}>
              <option value="">Finish (optional)</option>
              {active(lists.finishes, line.finishId).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
          </Field>
          <Field label={`Line ${i + 1} colour`} hideLabel error={err?.colourId?.message}>
            <Select {...form.register(`lines.${i}.colourId`)}>
              <option value="">Colour (optional)</option>
              {active(lists.colours, line.colourId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        </>
      )}
    </span>
  )
}

/** The value, once it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}
