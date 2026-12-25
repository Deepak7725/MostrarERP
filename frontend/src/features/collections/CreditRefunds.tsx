import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { Badge, Button, Dialog, Field, Input, Notice, Select, State, Textarea, useToast } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { todayIst } from '../crm/leadsApi'
import { NoAnswerDialog } from '../receipts/NoAnswerDialog'
import { bankChoice, paiseText } from '../receipts/receiptRules'
import { getReceiptOptions, RECEIPT_OPTIONS_KEY } from '../receipts/receiptsApi'
import { onceText, useSafeSave } from '../receipts/useSafeSave'
import { saveProblem } from '../settings/saveProblem'
import { SettingsText } from '../settings/SettingsText'
import { cancelCreditRefund, CREDIT_REFUNDS_KEY, getCreditRefunds, payBackCredit, refreshMoney, type CreditRefund, type CustomerAccount } from './collectionsApi'
import styles from '../../shared/ui/page.module.css'

/** Pay back credit (task H.3): records free customer credit given back, so it can never be used again. Money of an order cancelled with Refund goes by Mark refunded. */
export function PayBackDialog({ account: live, onClose }: { account: CustomerAccount; onClose: () => void }) {
  const [account] = useState(live) // as it was when the box opened (task F.48)
  const queryClient = useQueryClient()
  const toast = useToast()
  const safe = useSafeSave({
    slot: `payback-${account.customerId}`,
    post: payBackCredit,
    refresh: () => refreshMoney(queryClient),
    onSaved: (refund, again) => {
      toast({ tone: 'success', title: `${formatINR(refund.amount)} credit paid back`, description: onceText(again) })
      onClose()
    },
    onProblem: (err) => {
      const problem = saveProblem(err, 'customer')
      setErrors({ ...problem.fields, form: problem.message })
    },
  })
  const kept = safe.kept
  const { data: options } = useQuery({ queryKey: RECEIPT_OPTIONS_KEY, queryFn: ({ signal }) => getReceiptOptions(signal), refetchOnWindowFocus: true })
  const [amount, setAmount] = useState(paiseText(kept?.amount ?? account.credit))
  const [date, setDate] = useState(kept?.refundDate ?? todayIst())
  const [modeId, setModeId] = useState(kept ? String(kept.paymentModeId) : '')
  const [bankId, setBankId] = useState(kept?.bankAccountId ? String(kept.bankAccountId) : '')
  const [reference, setReference] = useState(kept?.reference ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const needsBank = modeId !== '' && !options?.cashModeIds.includes(Number(modeId))
  const bank = bankChoice(options, bankId)

  const save = async () => {
    const next: Record<string, string> = {}
    const value = Number(amount)
    if (!(value > 0)) next.amount = 'Enter the amount.'
    if (!date) next.refundDate = 'Enter the date.'
    if (!modeId) next.paymentModeId = 'Choose how it was paid back.'
    if (needsBank && !bank) next.bankAccountId = 'Choose the bank account the money came from.'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    await safe.save({
      customerId: account.customerId, refundDate: date, paymentModeId: Number(modeId), reference: reference.trim() || null, bankAccountId: needsBank ? Number(bank) : null, amount: value,
    })
  }

  if (safe.asking && kept) return <NoAnswerDialog about={`${formatINR(kept.amount)} paid back on ${formatDate(kept.refundDate)}`} list="Credit paid back list on the customer" safe={safe} onClose={onClose} />

  return (
    <Dialog onSubmit={() => void save()} open onOpenChange={(open) => !open && onClose()} title="Pay back credit"
      description={`${account.customerName} has ${formatINR(account.credit)} free credit. Record here what you gave back; it can then not be used on an order or invoice.`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={safe.busy}>Save pay-back</Button></>}>
      <div className={styles.stack}>
        {account.owed > 0 && <Notice tone="warn">This customer still owes {formatINR(account.owed)}. You can use the credit on that invoice instead.</Notice>}
        {errors.form && <Notice tone="bad">{errors.form}</Notice>}
        <Field label="Amount (₹)" required error={errors.amount}>
          <Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Date" required error={errors.refundDate}>
          <Input type="date" max={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Paid back by" required error={errors.paymentModeId}>
          <Select value={modeId} onChange={(e) => setModeId(e.target.value)}>
            <option value="">Choose…</option>
            {options?.modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        {needsBank && (
          <Field label="From bank account" required error={errors.bankAccountId}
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
        <p className={styles.meta}>Cancelled an order and chose Refund? Do not record it here: use Mark refunded on its receipt.</p>
      </div>
    </Dialog>
  )
}

/** The customer's pay-backs, newest first, wrong ones too. Nothing shows until there is one. */
export function CreditRefundList({ customerId }: { customerId: number }) {
  const [cancelling, setCancelling] = useState<CreditRefund | null>(null)
  const { data, isLoadingError: isError } = useQuery({ queryKey: [...CREDIT_REFUNDS_KEY, customerId], queryFn: ({ signal }) => getCreditRefunds(customerId, signal) })
  if (isError) return <State kind="error" title="Could not load the credit paid back" />
  if (!data?.length) return null
  return (
    <div className={styles.stack}>
      <strong>Credit paid back</strong>
      <ul className={styles.plainList} aria-label="Credit paid back">
        {data.map((r) => (
          <li key={r.id} className={styles.sentItem}>
            <span className={styles.person}>
              <span>{formatINR(r.amount)} · <span className={styles.nowrap}>{formatDate(r.refundDate)}</span></span>
              <span className={styles.meta}>{[r.mode, r.reference, r.bankAccount].filter(Boolean).join(' · ')}</span>
              <span className={styles.meta}>From {r.sources}{r.paidBy ? ` · by ${r.paidBy}` : ''}</span>
              {r.status === 'Cancelled' && <><Badge variant="bad">Cancelled</Badge>{r.cancelReason && <span className={styles.meta}>{r.cancelReason}</span>}</>}
            </span>
            {r.canCancel && <Button variant="ghost" size="sm" icon={<X />} aria-label={`Cancel entry of ${formatINR(r.amount)} paid back on ${formatDate(r.refundDate)}`} onClick={() => setCancelling(r)}>Cancel entry</Button>}
          </li>
        ))}
      </ul>
      {cancelling && <CancelRefundDialog refund={cancelling} onClose={() => setCancelling(null)} />}
    </div>
  )
}

function CancelRefundDialog({ refund, onClose }: { refund: CreditRefund; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!reason.trim()) return setError('Write a short reason.')
    setBusy(true)
    try {
      await cancelCreditRefund(refund.id, reason.trim(), refund.version)
      await refreshMoney(queryClient)
      toast({ tone: 'success', title: 'Entry cancelled', description: `${formatINR(refund.amount)} is customer credit again.` })
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'customer')
      setError(problem.fields.reason ?? problem.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog onSubmit={() => void save()} open onOpenChange={(open) => !open && onClose()} title="Cancel this pay-back entry?"
      description={`Only for a wrong entry. The ${formatINR(refund.amount)} of ${formatDate(refund.refundDate)} becomes free customer credit again.`}
      footer={<><Button variant="ghost" onClick={onClose}>Keep entry</Button><Button type="submit" variant="danger" loading={busy}>Cancel entry</Button></>}>
      <Field label="Why is it cancelled?" required error={error ?? undefined}>
        <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  )
}
