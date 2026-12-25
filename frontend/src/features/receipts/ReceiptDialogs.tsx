import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Dialog, Field, Input, Notice, Select, Textarea, useToast } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { todayIst } from '../crm/leadsApi'
import { refreshMoney } from '../collections/collectionsApi'
import { saveProblem } from '../settings/saveProblem'
import { SettingsText } from '../settings/SettingsText'
import styles from '../../shared/ui/page.module.css'
import { FullBalanceButton } from './FullBalanceButton'
import { NoAnswerDialog } from './NoAnswerDialog'
import { bankChoice, keepMode, lastMode, paiseText } from './receiptRules'
import { cancelReceipt, createReceipt, getReceiptOptions, markReceiptRefunded, RECEIPT_OPTIONS_KEY, type Receipt } from './receiptsApi'
import { onceText, useSafeSave } from './useSafeSave'

// F.9: an order receipt can now pay a raised invoice, so invoices and Outstanding are fetched again too.
const refresh = refreshMoney

/**
 * Receive payment (task 2.1): an advance against one order. The server stops a total above the order total.
 * It starts with the advance still due, else the balance, and the last payment mode used here; a kept, unanswered payment wins (task G.1).
 */
export function ReceiveDialog({ orderId, orderNumber, maxAmount, advanceDue = 0, credit = 0, onClose }: {
  orderId: number
  orderNumber: string
  maxAmount: number
  advanceDue?: number
  /** The customer's free credit: said here, so nobody asks them for money twice (task H.3). */
  credit?: number
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const safe = useSafeSave({
    slot: `order-${orderId}`,
    post: createReceipt,
    refresh: () => refresh(queryClient),
    onSaved: (receipt, again) => {
      keepMode(modeId)
      toast({ tone: 'success', title: `Receipt ${receipt.number} saved`, description: onceText(again) })
      onClose()
    },
    onProblem: (err) => {
      const problem = saveProblem(err, 'receipt')
      setErrors({ ...problem.fields, form: problem.message })
    },
  })
  const kept = safe.kept
  const { data: options } = useQuery({ queryKey: RECEIPT_OPTIONS_KEY, queryFn: ({ signal }) => getReceiptOptions(signal), refetchOnWindowFocus: true }) // a bank account may just have been added in another tab
  const [date, setDate] = useState(kept?.receiptDate ?? todayIst())
  const [amount, setAmount] = useState(kept ? String(kept.amount) : maxAmount > 0 ? paiseText(advanceDue || maxAmount) : '')
  const [pickedMode, setPickedMode] = useState(kept ? String(kept.paymentModeId) : null)
  const modeId = pickedMode ?? lastMode(options)
  const [bankId, setBankId] = useState(kept?.bankAccountId ? String(kept.bankAccountId) : '')
  const [reference, setReference] = useState(kept?.reference ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const needsBank = modeId !== '' && !options?.cashModeIds.includes(Number(modeId))
  const bank = bankChoice(options, bankId)

  const changeAmount = (text: string) => {
    setAmount(text)
    setErrors((e) => ({ ...e, amount: '' }))
  }

  const save = async () => {
    const next: Record<string, string> = {}
    const value = Number(amount)
    if (!(value > 0)) next.amount = 'Enter the amount.'
    if (!modeId) next.paymentModeId = 'Choose how it was paid.'
    if (needsBank && !bank) next.bankAccountId = 'Choose the bank account the money went to.'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    await safe.save({
      orderId, receiptDate: date, paymentModeId: Number(modeId), reference: reference.trim() || null, bankAccountId: needsBank ? Number(bank) : null, amount: value,
    })
  }

  if (safe.asking && kept) return <NoAnswerDialog about={`${formatINR(kept.amount)} on ${formatDate(kept.receiptDate)}`} list="receipts list" safe={safe} onClose={onClose} />

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title="Receive payment"
      description={`Against order ${orderNumber}. You can receive up to ${formatINR(maxAmount)} more. If its invoice is raised, the money goes against the invoice.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={safe.busy}>Save receipt</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {credit > 0 && <Notice tone="warn">This customer still has {formatINR(credit)} credit. Use credit on the order first.</Notice>}
        {errors.form && <Notice tone="bad">{errors.form}</Notice>}
        <Field label="Amount (₹)" required error={errors.amount}>
          <Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => changeAmount(e.target.value)} />
          <FullBalanceButton amount={maxAmount} onFill={changeAmount} />
        </Field>
        <Field label="Date" required error={errors.receiptDate}>
          <Input type="date" max={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Paid by" required error={errors.paymentModeId}>
          <Select value={modeId} onChange={(e) => setPickedMode(e.target.value)}>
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
    </Dialog>
  )
}

/** Cancel a wrong receipt: it stays in the list as Cancelled and stops counting. */
export function CancelReceiptDialog({ receipt, onClose }: { receipt: Receipt; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!reason.trim()) return setError('Write a short reason.')
    setBusy(true)
    try {
      await cancelReceipt(receipt.id, reason.trim(), receipt.version)
      await refresh(queryClient)
      toast({ tone: 'success', title: `Receipt ${receipt.number} cancelled` })
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'receipt')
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
      title={`Cancel receipt ${receipt.number}`}
      description={`${formatINR(receipt.amount)} will stop counting as received.${receipt.creditOnOrders ? ` Its credit also comes off ${receipt.creditOnOrders}.` : ''} To correct the amount, save a new receipt.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Keep receipt</Button>
          <Button type="submit" variant="danger" loading={busy}>Cancel receipt</Button>
        </>
      }
    >
      <Field label="Why is it cancelled?" required error={error ?? undefined}>
        <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  )
}

/** Mark refunded (live walk-through, 1 Dec 2026): the money of a cancelled order was paid back to the customer. */
export function RefundedDialog({ receipt, onClose }: { receipt: Receipt; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { data: options } = useQuery({ queryKey: RECEIPT_OPTIONS_KEY, queryFn: ({ signal }) => getReceiptOptions(signal) })
  const [date, setDate] = useState(todayIst())
  const [modeId, setModeId] = useState('')
  const [reference, setReference] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!modeId) return setErrors({ paymentModeId: 'Choose how it was paid back.' })
    setBusy(true)
    try {
      await markReceiptRefunded(receipt.id, { refundedOn: date, paymentModeId: Number(modeId), reference: reference.trim() || null, version: receipt.version })
      await refresh(queryClient)
      toast({ tone: 'success', title: `Receipt ${receipt.number} marked refunded` })
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'receipt')
      setErrors({ ...problem.fields, form: problem.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Mark receipt ${receipt.number} refunded`}
      description={`${formatINR(receipt.amount)} of cancelled order ${receipt.orderNumber ?? ''} paid back to ${receipt.customerName}.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>Mark refunded</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {errors.form && <Notice tone="bad">{errors.form}</Notice>}
        <Field label="Refund date" required error={errors.refundedOn}>
          <Input type="date" min={receipt.receiptDate} max={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Paid back by" required error={errors.paymentModeId}>
          <Select value={modeId} onChange={(e) => setModeId(e.target.value)}>
            <option value="">Choose…</option>
            {options?.modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        <Field label="Reference" hint="UTR or cheque number" error={errors.reference}>
          <Input maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  )
}
