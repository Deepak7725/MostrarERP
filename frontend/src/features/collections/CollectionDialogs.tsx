import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Checkbox, Dialog, Field, Input, LineCell, LinesTable, Notice, Select, State, Textarea, useToast } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { todayIst } from '../crm/leadsApi'
import type { Invoice } from '../invoices/invoicesApi'
import { FullBalanceButton } from '../receipts/FullBalanceButton'
import { NoAnswerDialog } from '../receipts/NoAnswerDialog'
import { bankChoice, fullBalance, paiseText } from '../receipts/receiptRules'
import { getReceiptOptions, RECEIPT_OPTIONS_KEY } from '../receipts/receiptsApi'
import { onceText, useSafeSave } from '../receipts/useSafeSave'
import { rowErrors, saveProblem } from '../settings/saveProblem'
import { SettingsText } from '../settings/SettingsText'
import { QUANTITY_TEXT } from '../orders/closeShortRules'
import styles from '../../shared/ui/page.module.css'
import {
  accountKey, cancelCreditNote, createCreditNote, CREDIT_NOTES_KEY, getAccount, getCreditable, receivePayment, refreshMoney, splitOldestFirst, type CreditNote,
} from './collectionsApi'

const money = (text: string) => Math.round(Number(text) * 100) / 100

/**
 * Receive payment (task 4.2): one receipt from a customer, split over their open invoices. The split fills oldest first
 * (the invoice it was opened from first) and can be changed; what is not set against an invoice is customer credit.
 */
export function ReceivePaymentDialog({ customerId, invoiceId, onClose }: { customerId: number; invoiceId?: number; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const safe = useSafeSave({
    slot: `customer-${customerId}`,
    post: receivePayment,
    refresh: () => refreshMoney(queryClient),
    onSaved: (receipt, again) => {
      toast({ tone: 'success', title: `Receipt ${receipt.number} saved`, description: onceText(again, receipt.credit > 0 && `${formatINR(receipt.credit)} kept as customer credit.`) })
      onClose()
    },
    onProblem: (err, sent) => {
      const problem = saveProblem(err, 'receipt')
      setErrors({ ...rowErrors(problem.fields, 'allocations', sent.allocations.map((a) => a.invoiceId)), form: problem.message })
    },
  })
  const kept = safe.kept
  const { data: options } = useQuery({ queryKey: RECEIPT_OPTIONS_KEY, queryFn: ({ signal }) => getReceiptOptions(signal), refetchOnWindowFocus: true }) // a bank account may just have been added in another tab
  const { data: account, isLoadingError: isError } = useQuery({ queryKey: accountKey(customerId), queryFn: ({ signal }) => getAccount(customerId, signal) })
  const [date, setDate] = useState(kept?.receiptDate ?? todayIst())
  const [amount, setAmount] = useState(kept ? String(kept.amount) : '')
  const [modeId, setModeId] = useState(kept ? String(kept.paymentModeId) : '')
  const [bankId, setBankId] = useState(kept?.bankAccountId ? String(kept.bankAccountId) : '')
  const [reference, setReference] = useState(kept?.reference ?? '')
  const [split, setSplit] = useState<Record<number, string>>(() => Object.fromEntries((kept?.allocations ?? []).map((a) => [a.invoiceId, String(a.amount)])))
  const [errors, setErrors] = useState<Record<string, string>>({})

  const invoices = account?.openInvoices ?? []
  const needsBank = modeId !== '' && !options?.cashModeIds.includes(Number(modeId))
  const bank = bankChoice(options, bankId)
  const allocated = invoices.reduce((sum, i) => sum + money(split[i.id] ?? '0'), 0)
  const credit = Math.round((money(amount || '0') - allocated) * 100) / 100

  const changeAmount = (text: string) => {
    setAmount(text)
    setErrors((e) => ({ ...e, amount: '' }))
    const filled = splitOldestFirst(Number(text) || 0, invoices, invoiceId)
    setSplit(Object.fromEntries(Object.entries(filled).map(([k, v]) => [k, v > 0 ? String(v) : ''])))
  }

  // An amount typed while the invoices were still loading is set against them once they are here.
  const [ready, setReady] = useState(!!account || !!kept)
  if (account && !ready) {
    setReady(true)
    if (amount) changeAmount(amount)
  }

  const save = async () => {
    const next: Record<string, string> = {}
    const value = money(amount)
    if (!(value > 0)) next.amount = 'Enter the amount.'
    else if (account && value > account.owed) next.amount = account.owed > 0 ? `${account.customerName} owes ${formatINR(account.owed)}. Receive up to that amount.` : 'Nothing is owed, so there is nothing to receive.'
    if (!modeId) next.paymentModeId = 'Choose how it was paid.'
    if (needsBank && !bank) next.bankAccountId = 'Choose the bank account the money went to.'
    invoices.forEach((inv) => {
      const part = money(split[inv.id] || '0')
      if (!(part >= 0)) next[`allocations[${inv.id}]`] = 'Enter 0 or more.'
      else if (part > inv.balance) next[`allocations[${inv.id}]`] = `Only ${formatINR(inv.balance)} is owed.`
    })
    if (allocated > value) next.amount = `The amount must cover what is set against the invoices (${formatINR(allocated)}).`
    setErrors(next)
    if (Object.keys(next).length > 0) return
    await safe.save({
      customerId, receiptDate: date, paymentModeId: Number(modeId), reference: reference.trim() || null, bankAccountId: needsBank ? Number(bank) : null, amount: value,
      allocations: invoices.map((inv) => ({ invoiceId: inv.id, amount: money(split[inv.id] || '0') })).filter((a) => a.amount > 0),
    })
  }

  if (safe.asking && kept) return <NoAnswerDialog about={`${formatINR(kept.amount)} on ${formatDate(kept.receiptDate)}`} list="receipts list" safe={safe} onClose={onClose} />

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Receive payment"
      description={account ? `${account.customerName} owes ${formatINR(account.owed)}${account.credit > 0 ? ` and has ${formatINR(account.credit)} credit` : ''}.` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={safe.busy} disabled={!account}>Save receipt</Button>
        </>
      }
    >
      {isError ? (
        <State kind="error" title="Could not load the customer's invoices" />
      ) : (
        <div className={styles.stack}>
          {errors.form && <Notice tone="bad">{errors.form}</Notice>}
          <div className={styles.formGrid}>
            <Field label="Amount (₹)" required error={errors.amount}>
              <Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => changeAmount(e.target.value)} />
              <FullBalanceButton amount={fullBalance(account, invoiceId)} onFill={changeAmount} />
            </Field>
            <Field label="Date" required error={errors.receiptDate}>
              <Input type="date" max={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Paid by" required error={errors.paymentModeId}>
              <Select value={modeId} onChange={(e) => setModeId(e.target.value)}>
                <option value="">Choose…</option>
                {options?.modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
            {needsBank && (
              <Field label="Bank account" required error={errors.bankAccountId}
                hint={options?.bankAccounts.length === 0 && <SettingsText text="No bank account yet. Add one in Settings → Company." />}>
                <Select value={bank} onChange={(e) => setBankId(e.target.value)}>
                  <option value="">Choose…</option>
                  {options?.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>
            )}
            <Field label="Reference" hint="UTR or cheque number" error={errors.reference}>
              <Input maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
          </div>
          {invoices.length === 0 ? (
            <Notice tone="info">No invoice is open, so there is nothing to receive. For an advance, use Receive payment on the order.</Notice>
          ) : (
            <LinesTable caption="Set against invoices" columns={['Invoice', 'Due', { header: 'Balance', num: true }, 'Pay now (₹)']}>
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <LineCell wide>{inv.number}</LineCell>
                  <LineCell label="Due">
                    <span className={styles.nowrap}>{formatDate(inv.dueDate)}</span>
                    {inv.daysOverdue > 0 && <span className={styles.meta}> · {inv.daysOverdue} days late</span>}
                  </LineCell>
                  <LineCell num label="Balance">{formatINR(inv.balance)}</LineCell>
                  <LineCell label="Pay now">
                    <Field label={`Pay now on ${inv.number}`} hideLabel error={errors[`allocations[${inv.id}]`]}>
                      <Input type="number" inputMode="decimal" min="0" step="0.01" value={split[inv.id] ?? ''}
                        onChange={(e) => setSplit({ ...split, [inv.id]: e.target.value })} />
                    </Field>
                  </LineCell>
                </tr>
              ))}
            </LinesTable>
          )}
          {credit > 0 && !errors.amount && <Notice tone="info">{formatINR(credit)} is not set against an invoice and is kept as customer credit.</Notice>}
        </div>
      )}
    </Dialog>
  )
}

/**
 * Use credit, on an order (task H.3) and on an invoice (task 4.2): sets the customer's free credit against it, up to what is left there.
 * `on.start`: what the amount starts with when less is enough (the advance still due). `onUse` sends it; the record's version makes a second tap or a repeat after a lost answer safe.
 */
export function UseCreditDialog({ on: live, onUse, onClose }: {
  on: { what: 'order' | 'invoice'; version: number; number: string; customerName: string; creditAvailable: number; left: number; start?: number }
  onUse: (amount: number, version: number) => Promise<void>
  onClose: () => void
}) {
  const [on] = useState(live) // as it was when the box opened (task F.48)
  const queryClient = useQueryClient()
  const toast = useToast()
  const most = Math.min(on.creditAvailable, on.left)
  const [amount, setAmount] = useState(paiseText(Math.min(most, on.start ?? most)))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const value = money(amount)
    if (!(value > 0)) return setError('Enter the amount.')
    if (value > most) return setError(`You can use up to ${formatINR(most)}.`)
    setBusy(true)
    try {
      await onUse(value, on.version)
      await refreshMoney(queryClient)
      toast({ tone: 'success', title: `${formatINR(value)} credit used` })
      onClose()
    } catch (err) {
      const problem = saveProblem(err, on.what)
      setError(problem.fields.amount ?? problem.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog onSubmit={() => void save()} open onOpenChange={(open) => !open && onClose()} title="Use customer credit"
      description={`${on.customerName} has ${formatINR(on.creditAvailable)} credit. ${formatINR(on.left)} is ${on.what === 'order' ? 'left to receive' : 'owed'} on ${on.number}.`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={busy}>Use credit</Button></>}>
      <Field label="Amount (₹)" required error={error ?? undefined}>
        <Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
    </Dialog>
  )
}

/** Make credit note (task 4.2): credit back invoice lines by quantity; GST is worked out like the invoice. Issued at once. */
export function CreditNoteDialog({ inv, onClose, onDone }: { inv: Invoice; onClose: () => void; onDone: (note: CreditNote) => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const safe = useSafeSave({
    slot: `credit-${inv.id}`,
    post: createCreditNote,
    refresh: () => refreshMoney(queryClient),
    onSaved: (note, again) => {
      const credit = note.totals.grandTotal - note.applied
      toast({ tone: 'success', title: `Credit note ${note.number} made`, description: onceText(again, credit > 0 && `${formatINR(credit)} kept as customer credit.`) })
      onDone(note)
    },
    onProblem: (err, sent) => {
      const problem = saveProblem(err, 'credit note')
      setErrors({ ...rowErrors(problem.fields, 'lines', sent.lines.map((l) => l.invoiceLineId)), form: problem.message })
    },
  })
  const kept = safe.kept
  const { data: lines, isLoadingError: isError } = useQuery({ queryKey: [...CREDIT_NOTES_KEY, 'creditable', inv.id], queryFn: ({ signal }) => getCreditable(inv.id, signal) })
  const [date, setDate] = useState(kept?.noteDate ?? todayIst())
  const [reason, setReason] = useState(kept?.reason ?? '')
  const [billAgain, setBillAgain] = useState(kept?.billAgain ?? false)
  const [qty, setQty] = useState<Record<number, string>>(() => Object.fromEntries((kept?.lines ?? []).map((l) => [l.invoiceLineId, String(l.quantity)])))
  const [errors, setErrors] = useState<Record<string, string>>({})

  const save = async () => {
    const next: Record<string, string> = {}
    if (!reason.trim()) next.reason = 'Say why the amount is credited back.'
    const chosen = (lines ?? []).map((l) => ({ l, q: Number(qty[l.invoiceLineId] || 0) }))
    chosen.forEach(({ l, q }) => {
      if (!QUANTITY_TEXT.test((qty[l.invoiceLineId] || '0').trim())) next[`lines[${l.invoiceLineId}]`] = 'Enter 0 or more (up to 3 decimals).'
      else if (q > l.left) next[`lines[${l.invoiceLineId}]`] = `Only ${l.left} is left to credit back.`
    })
    if (!chosen.some((c) => c.q > 0)) next.form = 'Credit back at least one line (quantity above 0).'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    await safe.save({
      invoiceId: inv.id, noteDate: date, reason: reason.trim(), lines: chosen.filter((c) => c.q > 0).map((c) => ({ invoiceLineId: c.l.invoiceLineId, quantity: c.q })),
      billAgain,
    })
  }

  const nothingLeft = !!lines && lines.every((l) => l.left <= 0)

  if (safe.asking && kept) return <NoAnswerDialog about={`The credit note of ${formatDate(kept.noteDate)} against ${inv.number}`} list="credit notes list" safe={safe} onClose={onClose} />

  return (
    <Dialog onSubmit={() => void save()} open wide onOpenChange={(open) => !open && onClose()} title={`Credit note against ${inv.number}`}
      description="Type the quantity to credit back on each line. GST is reversed the same way as the invoice. It gets its number when you save."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={safe.busy} disabled={!lines || nothingLeft}>Make credit note</Button></>}>
      {isError ? (
        <State kind="error" title="Could not load the invoice lines" />
      ) : (
        <div className={styles.stack}>
          {errors.form && <Notice tone="bad">{errors.form}</Notice>}
          {nothingLeft && <Notice tone="info">Everything on this invoice is credited back already.</Notice>}
          <div className={styles.formGrid}>
            <Field label="Date" required error={errors.noteDate}>
              <Input type="date" min={inv.invoiceDate} max={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Reason" required error={errors.reason}>
              <Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
          <LinesTable caption="Lines to credit back" columns={['Item', { header: 'Rate', num: true }, 'Credit back']}>
            {(lines ?? []).map((l) => (
              <tr key={l.invoiceLineId}>
                <LineCell wide>
                  <span className={styles.itemText}>
                    <span>{l.description}</span>
                    <span className={styles.meta}>{l.left} of {l.billed} {l.unit ?? ''} can be credited · GST {l.gstPercent}%</span>
                  </span>
                </LineCell>
                <LineCell num label="Rate">{formatINR(l.rate)}</LineCell>
                <LineCell label="Credit back">
                  <Field label={`Credit back on ${l.description}`} hideLabel error={errors[`lines[${l.invoiceLineId}]`]}>
                    <Input className={styles.narrow} inputMode="decimal" disabled={l.left <= 0} placeholder="0" value={qty[l.invoiceLineId] ?? ''}
                      onChange={(e) => setQty({ ...qty, [l.invoiceLineId]: e.target.value })} />
                  </Field>
                </LineCell>
              </tr>
            ))}
          </LinesTable>
          <Checkbox
            label="Bill these goods again"
            hint="Tick when the invoice was wrong and you will make a new one. Leave empty when goods came back or the price was reduced."
            checked={billAgain}
            onChange={(e) => setBillAgain(e.target.checked)}
          />
        </div>
      )}
    </Dialog>
  )
}

/** Cancel a credit note (Owner): the invoice's balance goes back up and its credit stops counting. */
export function CancelCreditNoteDialog({ note, onClose }: { note: CreditNote; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!reason.trim()) return setError('Write a short reason.')
    setBusy(true)
    try {
      await cancelCreditNote(note.id, reason.trim(), note.version)
      await refreshMoney(queryClient)
      toast({ tone: 'success', title: `Credit note ${note.number} cancelled` })
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'credit note')
      setError(problem.fields.reason ?? problem.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog onSubmit={() => void save()} open onOpenChange={(open) => !open && onClose()} title={`Cancel credit note ${note.number}?`}
      description={`The number stays used. ${formatINR(note.totals.grandTotal)} stops counting: invoice ${note.invoiceNumber} owes that part again, and any of its credit used elsewhere is taken back.`}
      footer={<><Button variant="ghost" onClick={onClose}>Keep credit note</Button><Button type="submit" variant="danger" loading={busy}>Cancel credit note</Button></>}>
      <Field label="Why is it cancelled?" required error={error ?? undefined}>
        <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  )
}
