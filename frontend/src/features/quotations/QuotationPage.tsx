import { useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { Check, CopyPlus, FileDown, Image, Mail, MessageCircle, Pencil, RefreshCw, Send, ShieldCheck, ShoppingCart, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react'
import { SCREENS, usePermission } from '../auth/permissions'
import { useSession } from '../auth/useSession'
import { ConvertToOrderDialog } from '../orders/ConvertToOrderDialog'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, Field, KeyValueList, NextStep, Notice, PageHeader, StatusSteps, State,
  Tabs, TabsContent, TabsList, TabsTrigger, Textarea, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { stateName } from '../../shared/lib/india'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { attachmentUrl, recordKey } from '../../shared/records/recordsApi'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import { LEADS_KEY } from '../crm/leadsApi'
import {
  actOnQuotation, CONVERT_PARAM, deleteQuotation, docNo, downloadQuotationPdf, getQuotation, getQuotationOptions, noPriceWarning, QUOTATION_OPTIONS_KEY, quotationKey, QUOTATIONS_KEY, STATUS_BADGE,
  statusName, type Quotation, type QuotationAction, type QuotationLine, type QuotationTotals,
} from './quotationsApi'
import { sizeText } from '../catalogue/productSchema'
import { useLengthUnit } from '../../shared/length/lengthUnit'
import { DesignPanel } from './DesignPanel'
import { approvedDesign, designsKey, getDesigns } from './designsApi'
import { quotationDraftKey, readQuotationDraft } from './quotationDraft'
import { canSayYes, quotationNext, type QuotationStep } from './quotationNext'
import { SendDialog, type SendChannel } from './SendDialog'
import styles from './Quotations.module.css'

/** The main steps (process map §2). Revised, Expired and Rejected are side exits shown by the badge. */
const STEPS = ['Draft', 'Sent', 'Approved', 'Converted'] as const

/** One quotation (/quotations/:id): lines, totals, what can be done next, versions, Activity and Attachments. */
export function QuotationPage() {
  const id = Number(useParams().id)
  const me = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [asking, setAsking] = useState<'turn-down' | 'customer-rejected' | null>(null)
  const [approving, setApproving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [converting, setConverting] = useState(false)
  const canMakeOrder = usePermission(SCREENS.orders, 'create')
  const [busy, setBusy] = useState<QuotationAction | 'pdf' | null>(null)
  const canSeeDesigns = usePermission(SCREENS.siteDesigns, 'view')
  const canEditQuotations = usePermission(SCREENS.quotations, 'edit')
  // Kept with the page address, so it outlives the reload of the quotation and goes with the next change.
  const notCarried = (useLocation().state as { notCarried?: string[] | null } | null)?.notCarried
  const [sending, setSending] = useState<SendChannel | null>(null)
  const { data: q, isLoadingError: isError } = useQuery({ queryKey: quotationKey(id), queryFn: ({ signal }) => getQuotation(id, signal) })
  const { data: options } = useQuery({ queryKey: QUOTATION_OPTIONS_KEY, queryFn: ({ signal }) => getQuotationOptions(signal) })
  const { data: designs, isLoadingError: designsFailed } = useQuery({ queryKey: designsKey(id), queryFn: ({ signal }) => getDesigns(id, signal) })
  const [params, setParams] = useSearchParams()
  const cameBack = q !== undefined && params.has(CONVERT_PARAM)
  // Back from the customer form: open the box once.
  const [wasBack, setWasBack] = useState(false)
  if (cameBack !== wasBack) {
    setWasBack(cameBack)
    if (cameBack && q.customerId !== null && (canSayYes(q, canMakeOrder) || (q.status === 'Approved' && canMakeOrder))) setConverting(true)
  }
  // The marker goes at once, so refresh or Back never opens the box again.
  useEffect(() => {
    if (!cameBack) return
    setParams((p) => {
      p.delete(CONVERT_PARAM)
      return p
    }, { replace: true })
  }, [cameBack, setParams])

  if (isError) return <State kind="error" title="Could not open this quotation" description="It may have been deleted, or you may not have access to it." />
  if (!q || !options) return <PageSkeleton />

  const approved = approvedDesign(designs)
  const noPrice = noPriceWarning(q)
  const name = (key: string) => statusName(options, key)
  const step = STEPS.indexOf(q.status === 'PendingApproval' ? 'Draft' : (q.status as (typeof STEPS)[number]))

  const sayYes = canSayYes(q, canMakeOrder)
  const newest = q.versions.at(-1)
  const { state: nextState, main } = quotationNext(q, { edit: canEditQuotations, order: canMakeOrder }, options.doers)

  const done = async (saved: Quotation, message: string) => {
    queryClient.setQueryData(quotationKey(saved.id), saved)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: QUOTATIONS_KEY }),
      queryClient.invalidateQueries({ queryKey: recordKey('quotation', q.id) }),
      queryClient.invalidateQueries({ queryKey: LEADS_KEY }),
    ])
    toast({ tone: 'success', title: message })
    if (saved.id !== q.id || saved.notCarried || notCarried) {
      void navigate(`/quotations/${saved.id}`, { replace: saved.id === q.id, state: { notCarried: saved.notCarried } })
    }
  }

  const act = async (action: QuotationAction, message: (saved: Quotation) => string) => {
    setBusy(action)
    try {
      const saved = await actOnQuotation(q.id, action, q.version)
      await done(saved, message(saved))
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'quotation').message })
    } finally {
      setBusy(null)
    }
  }

  const askOwner = `Please approve a discount of ${q.totals.highestDiscountPercent}% on quotation ${docNo(q)} for ${q.partyName}, total ${formatINR(q.totals.grandTotal)}. ${window.location.origin}/quotations/${q.id}`

  const pdf = async () => {
    setBusy('pdf')
    try {
      await downloadQuotationPdf(q.id)
    } catch {
      toast({ tone: 'error', title: 'Could not make the PDF. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  const send = () => act('send', (s) => (s.status === 'PendingApproval' ? 'Sent to the Owner for approval' : 'Marked as sent'))
  const steps: Record<QuotationStep, { label: string; icon: ReactNode; busy?: QuotationAction; run?: () => void; to?: string; href?: string }> = {
    edit: { label: 'Edit', icon: <Pencil />, to: `/quotations/${q.id}/edit` },
    askOwner: { label: 'Ask the Owner', icon: <ShieldCheck />, busy: 'send', run: () => void send() },
    send: { label: 'Send on WhatsApp', icon: <MessageCircle />, run: () => setSending('whatsapp') },
    approveDiscount: { label: 'Approve discount', icon: <Check />, busy: 'approve-discount', run: () => void act('approve-discount', () => 'Discount approved') },
    tellOwner: { label: 'Tell the Owner on WhatsApp', icon: <MessageCircle size={16} aria-hidden="true" />, href: `https://wa.me/?text=${encodeURIComponent(askOwner)}` },
    yes: { label: 'Customer said yes', icon: <ThumbsUp />, run: () => setConverting(true) },
    approvedOnly: { label: 'Customer approved', icon: <ThumbsUp />, run: () => setApproving(true) },
    order: { label: 'Convert to order', icon: <ShoppingCart />, run: () => setConverting(true) },
    revise: { label: 'Revise', icon: <CopyPlus />, busy: 'revise', run: () => void act('revise', (s) => `Version ${s.versionNumber} made`) },
    openOrder: { label: 'Open the order', icon: <ShoppingCart />, to: `/orders/${q.orderId}` },
    openNewest: { label: `Open v${newest?.versionNumber}`, icon: <CopyPlus />, to: `/quotations/${newest?.id}` },
  }
  const button = (key: QuotationStep, variant: 'primary' | 'secondary' = 'secondary') => {
    const { label, icon, busy: action, run, to, href } = steps[key]
    if (href) return <Button key={key} asChild variant={variant}><a href={href} target="_blank" rel="noreferrer">{icon} {label}</a></Button>
    return <Button key={key} variant={variant} icon={icon} loading={action !== undefined && busy === action} onClick={run ?? (() => void navigate(to!))}>{label}</Button>
  }

  const rows: KeyValue[] = [
    {
      label: q.customerId ? 'Customer' : 'Lead',
      value: <Link className={styles.link} to={q.customerId ? `/customers/${q.customerId}` : `/leads/${q.leadId}`}>{q.partyCode} · {q.partyName}</Link>,
    },
    ...(q.contactName ? [{ label: 'Contact', value: q.contactName }] : []),
    ...(q.mobile ? [{ label: 'Mobile', value: <a className={styles.link} href={`tel:+91${q.mobile}`}>{q.mobile}</a>, mono: true }] : []),
    ...(q.gstin ? [{ label: 'GSTIN', value: q.gstin, mono: true }] : []),
    ...(q.showroom ? [{ label: 'Showroom', value: q.showroom }] : []),
    ...(q.shopDesign
      ? [{
          label: 'Shop design',
          value: canSeeDesigns
            ? <Link className={styles.link} to={`/site-designs/${q.shopDesign.id}`}>{q.shopDesign.number} · Rev {q.shopDesign.revision}</Link>
            : `${q.shopDesign.number} · Rev ${q.shopDesign.revision}`,
        }]
      : []),
    { label: 'Place of supply', value: `${stateName(q.placeOfSupply)} (${q.placeOfSupply})` },
    { label: 'Date', value: formatDate(q.quoteDate) },
    { label: 'Valid till', value: formatDate(q.validTill) },
    { label: 'Salesperson', value: q.assignedTo ?? '—' },
    ...(q.approvedDiscountPercent !== null
      ? [{ label: 'Discount approved', value: `Up to ${q.approvedDiscountPercent}%${q.discountApprovedBy ? ` by ${q.discountApprovedBy}` : ''}` }]
      : []),
    { label: 'Made on', value: `${formatDate(q.createdAtUtc)}${q.createdBy ? ` by ${q.createdBy}` : ''}` },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Quotations', to: '/quotations' }, { label: docNo(q) }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{docNo(q)}</span>
            <Badge variant={STATUS_BADGE[q.status]}>{name(q.status)}</Badge>
          </span>
        }
        description={q.partyName}
        actions={
          <>
            {q.canShare && main !== 'send' && button('send')}
            {q.canShare && <Button variant="secondary" icon={<Mail />} onClick={() => setSending('email')}>Email</Button>}
            {sayYes && main !== 'yes' && button('yes')}
            {q.canSend && q.needsApproval && main !== 'askOwner' && button('askOwner')}
            {q.canSend && !q.needsApproval && <Button variant="secondary" icon={<Send />} loading={busy === 'send'} onClick={() => void send()}>Mark as sent</Button>}
            {q.canApprove && <Button variant="secondary" icon={<X />} onClick={() => setAsking('turn-down')}>Turn down</Button>}
            {q.canRecordAnswer && <Button variant="secondary" icon={<ThumbsDown />} onClick={() => setAsking('customer-rejected')}>Customer rejected</Button>}
            {q.canRevise && main !== 'revise' && button('revise')}
            {q.canEdit && main !== 'edit' && button('edit')}
            <Button variant="secondary" icon={<FileDown />} loading={busy === 'pdf'} onClick={() => void pdf()}>PDF</Button>
            {q.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDeleting(true)}>Delete</Button>}
          </>
        }
      />
      <NextStep state={nextState} action={main && button(main, nextState.kind === 'done' ? 'secondary' : 'primary')} />
      {step >= 0 && <StatusSteps label="Quotation progress" steps={STEPS.map(name)} current={step} />}
      <div className={styles.stack}>
        {readQuotationDraft(quotationDraftKey(me.id, q.id, q)) && (
          <Notice tone="warn" title="You have unsaved changes on this device"
            action={<Button size="sm" onClick={() => void navigate(`/quotations/${q.id}/edit`)}>Show them</Button>}>
            {q.canEdit ? 'They are not in this quotation yet: save them before you send it or make the order.' : 'They were made while this quotation was still a Draft.'}
          </Notice>
        )}
        {noPrice && <Notice tone="warn" {...noPrice} />}
        {q.turnedDownReason && <Notice tone="warn">Discount turned down: {q.turnedDownReason}. Change the discount and send again.</Notice>}
        {notCarried && notCarried.length > 0 && (
          <Notice tone="warn" title="Check these lines">
            Not everything typed on the design lines fits the new design. Check the price and discount of:
            <ul>{notCarried.map((line, i) => <li key={i}>{line}</li>)}</ul>
          </Notice>
        )}
        {q.shopDesign?.changed && (
          <Notice
            tone="warn"
            title="Design changed after this quotation"
            action={q.shopDesign.canUpdate && (
              <Button variant="secondary" icon={<RefreshCw />} loading={busy === 'update-from-design'}
                onClick={() => void act('update-from-design', (s) => (s.id === q.id ? 'Quotation updated from the design' : `Version ${s.versionNumber} made from the design`))}>
                Update quotation
              </Button>
            )}
          >
            Shop design {q.shopDesign.number} Rev {q.shopDesign.newestRevision} now counts other props, bases or backdrops.
            {q.shopDesign.canUpdate && (q.status === 'Draft'
              ? ' Update quotation counts the design lines again; your typed lines and charges stay.'
              : ' Update quotation makes the next version with the new counts; your typed lines and charges stay.')}
          </Notice>
        )}
        {q.rejectedReason && q.status === 'Rejected' && <Notice tone="bad">Customer said no: {q.rejectedReason}</Notice>}
        {q.shopDesign && (q.status === 'Approved' || q.status === 'Converted') && (
          <Notice tone="ok">3D design {q.shopDesign.number} Rev {q.shopDesign.revision} was approved with this quotation.</Notice>
        )}
        {approved && (
          <Notice tone="ok">
            Design Rev {approved.revision} is approved{approved.approvedBy ? ` by ${approved.approvedBy}` : ''}{approved.approvedOn ? ` on ${formatDate(approved.approvedOn)}` : ''}.
          </Notice>
        )}
        <Card>
          <CardHeader title="Lines" />
          <CardBody>
            <LinesView lines={q.lines} charges={q.charges} totals={q.totals} />
          </CardBody>
        </Card>
        <DetailLayout
          main={
            <div className={styles.stack}>
              {/* The older design list is for quotations without a 3D design, or that already use it (task F.47). */}
              {(!q.shopDesign || designsFailed || (designs?.items.length ?? 0) > 0) && <DesignPanel quotationId={q.id} />}
              <Card>
                <CardBody>
                  <Tabs remember="quotation" defaultValue="activity">
                    <TabsList aria-label="Quotation">
                      <TabsTrigger value="activity">Activity</TabsTrigger>
                      <TabsTrigger value="files">Attachments</TabsTrigger>
                    </TabsList>
                    <TabsContent value="activity">
                      <RecordActivity type="quotation" id={q.id} />
                    </TabsContent>
                    <TabsContent value="files">
                      <RecordAttachments type="quotation" id={q.id} />
                    </TabsContent>
                  </Tabs>
                </CardBody>
              </Card>
            </div>
          }
          aside={
            <div className={styles.stack}>
              <Card>
                <CardHeader title="Summary" />
                <CardBody>
                  <KeyValueList rows={rows} />
                </CardBody>
              </Card>
              {q.versions.length > 1 && (
                <Card>
                  <CardHeader title="Versions" />
                  <CardBody>
                    <KeyValueList
                      rows={q.versions.map((v) => ({
                        label: v.id === q.id ? `v${v.versionNumber} (this one)` : `v${v.versionNumber}`,
                        value:
                          v.id === q.id ? name(v.status) : <Link className={styles.link} to={`/quotations/${v.id}`}>{name(v.status)} · {formatINR(v.grandTotal)}</Link>,
                      }))}
                    />
                  </CardBody>
                </Card>
              )}
              {q.terms && (
                <Card>
                  <CardHeader title="Terms" />
                  <CardBody>
                    <p className={styles.notes}>{q.terms}</p>
                  </CardBody>
                </Card>
              )}
              {q.notes && (
                <Card>
                  <CardHeader title="Notes" />
                  <CardBody>
                    <p className={styles.notes}>{q.notes}</p>
                  </CardBody>
                </Card>
              )}
            </div>
          }
        />
      </div>
      {approving && (
        <CustomerApprovedDialog
          q={q}
          onClose={() => setApproving(false)}
          onSave={async () => {
            await done(await actOnQuotation(q.id, 'customer-approved', q.version), 'Marked as approved by the customer')
          }}
        />
      )}
      {asking && (
        <ReasonDialog
          title={asking === 'turn-down' ? 'Turn down the discount' : 'Customer rejected'}
          label={asking === 'turn-down' ? 'Why? The salesperson sees this.' : 'Why did the customer say no?'}
          action={asking === 'turn-down' ? 'Turn down' : 'Save'}
          onClose={() => setAsking(null)}
          onSave={async (reason) => {
            const saved = await actOnQuotation(q.id, asking, q.version, reason)
            await done(saved, asking === 'turn-down' ? 'Sent back to the salesperson' : 'Marked as rejected')
          }}
        />
      )}
      {converting && <ConvertToOrderDialog q={q} onClose={() => setConverting(false)} />}
      {sending && (
        <SendDialog
          q={q}
          channel={sending}
          onClose={() => setSending(null)}
          onSent={(saved) => done(saved, saved.status === 'PendingApproval' ? 'Sent to the Owner for approval' : 'Marked as sent')}
        />
      )}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${q.number}?`}
          description="Only for a quotation made by mistake. It disappears from the lists; the audit log keeps it. The number is not used again."
          action="Delete quotation"
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deleteQuotation(q.id)
            await queryClient.invalidateQueries({ queryKey: QUOTATIONS_KEY })
            toast({ tone: 'success', title: `${q.number} deleted` })
            void navigate('/quotations')
          }}
        />
      )}
    </>
  )
}

/** The lines, charges and totals as they print (read-only). Also used under the editor for its live totals. */
export function LinesView({ lines, charges, totals }: { lines: QuotationLine[]; charges: QuotationLine[]; totals: QuotationTotals }) {
  const unit = useLengthUnit()
  return (
    <div className={styles.stack}>
      <div className={styles.tableWrap}>
      <table className={styles.lines}>
        <thead>
          <tr>
            <th>Item</th>
            <th className={styles.num}>Qty</th>
            <th className={styles.num}>Rate</th>
            <th className={styles.num}>Disc</th>
            <th className={styles.num}>GST</th>
            <th className={styles.num}>Taxable</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td className={styles.wide}>
                <span className={styles.itemCell}>
                  {l.productVariantId !== null && (
                    <span className={styles.thumb}>{l.photoId ? <img src={attachmentUrl(l.photoId)} alt="" loading="lazy" /> : <Image size={18} aria-hidden="true" />}</span>
                  )}
                  <span className={styles.itemText}>
                    <span>{l.description}</span>
                    <span className={styles.meta}>
                      {[l.productCode, sizeText({ lengthMm: l.lengthMm ?? null, widthMm: l.widthMm ?? null, heightMm: l.heightMm ?? null }, unit), l.finish, l.colour,
                        l.hsnCode && `HSN ${l.hsnCode}`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </span>
              </td>
              <td className={styles.num}><span className={styles.cellLabel}>Qty</span>{l.quantity} {l.unit}</td>
              <td className={styles.num}><span className={styles.cellLabel}>Rate</span>{formatINR(l.rate)}</td>
              <td className={styles.num}><span className={styles.cellLabel}>Disc</span>{l.discountPercent ? `${l.discountPercent}%` : '—'}</td>
              <td className={styles.num}><span className={styles.cellLabel}>GST</span>{l.gstPercent}%</td>
              <td className={styles.num}><span className={styles.cellLabel}>Taxable</span>{formatINR(l.taxable)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className={styles.bottom}>
        <div>
          {charges.length > 0 && (
            <KeyValueList rows={charges.map((c) => ({ label: `${c.description} (GST ${c.gstPercent}%)`, value: formatINR(c.taxable) }))} />
          )}
        </div>
        <Totals totals={totals} />
      </div>
    </div>
  )
}

/** Gross, discount, taxable, CGST + SGST or IGST, round off, total and the amount in words. */
export function Totals({ totals: t }: { totals: QuotationTotals }) {
  return (
    <dl className={styles.totals} aria-label="Totals">
      <dt>Gross</dt>
      <dd>{formatINR(t.gross)}</dd>
      {t.discount > 0 && (
        <>
          <dt>Discount</dt>
          <dd>− {formatINR(t.discount)}</dd>
        </>
      )}
      <dt>Taxable value</dt>
      <dd>{formatINR(t.taxable)}</dd>
      {t.isInterState ? (
        <>
          <dt>IGST</dt>
          <dd>{formatINR(t.igst)}</dd>
        </>
      ) : (
        <>
          <dt>CGST</dt>
          <dd>{formatINR(t.cgst)}</dd>
          <dt>SGST</dt>
          <dd>{formatINR(t.sgst)}</dd>
        </>
      )}
      {t.roundOff !== 0 && (
        <>
          <dt>Round off</dt>
          <dd>{formatINR(t.roundOff)}</dd>
        </>
      )}
      <dt className={styles.grand}>Total</dt>
      <dd className={styles.grand}>{formatINR(t.grandTotal)}</dd>
      <p className={styles.words}>{t.amountInWords}</p>
    </dl>
  )
}

/** Asked first because there is no way back: an approved quotation can only be revised or made an order. */
function CustomerApprovedDialog({ q, onClose, onSave }: { q: Quotation; onClose: () => void; onSave: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await onSave()
      onClose()
    } catch (err) {
      setError(saveProblem(err, 'quotation').message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !busy && onClose()} // stays while saving, so a failure is seen
      title="Did the customer approve?"
      description="This cannot be undone. To change it later, you make a new version."
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={<ThumbsUp />} loading={busy} onClick={() => void save()}>Yes, customer approved</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {error && <Notice tone="bad">{error}</Notice>}
        {q.status === 'Expired' && <Notice tone="warn">This quotation expired on {formatDate(q.validTill)}. Yes keeps the old price.</Notice>}
        <KeyValueList
          rows={[
            { label: 'Quotation', value: docNo(q), mono: true },
            { label: q.customerId ? 'Customer' : 'Lead', value: q.partyName },
            { label: 'Total', value: formatINR(q.totals.grandTotal) },
          ]}
        />
      </div>
    </Dialog>
  )
}

function ReasonDialog({ title, label, action, onClose, onSave }: {
  title: string
  label: string
  action: string
  onClose: () => void
  onSave: (reason: string) => Promise<void>
}) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!reason.trim()) return setError('Write a short reason.')
    setBusy(true)
    try {
      await onSave(reason.trim())
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'quotation')
      setError(problem.fields.reason ?? problem.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>{action}</Button>
        </>
      }
    >
      <Field label={label} required error={error ?? undefined}>
        <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  )
}
