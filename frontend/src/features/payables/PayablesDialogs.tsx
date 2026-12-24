import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Dialog, Field, Input, Notice, Select, State, Textarea, useToast } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { todayIst } from '../crm/leadsApi'
import { NoAnswerDialog } from '../receipts/NoAnswerDialog'
import { onceText, useSafeSave } from '../receipts/useSafeSave'
import { rowErrors, saveProblem } from '../settings/saveProblem'
import { SettingsText } from '../settings/SettingsText'
import styles from '../quotations/Quotations.module.css'
import {
  getPaymentOptions, getSupplierAccount, PAYMENT_OPTIONS_KEY, paySupplier, refreshPayables, splitOldestFirst, supplierAccountKey,
} from './payablesApi'

const money = (text: string) => Math.round(Number(text) * 100) / 100

/**
 * Pay supplier (task 4.3): one payment to a supplier, split over their open bills. The split fills oldest due first (the bill it
 * was opened from first) and can be changed. The whole amount must be set against bills: there is no supplier credit.
 */
export function PaySupplierDialog({ supplierId, billId, onClose }: { supplierId: number; billId?: number; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const safe = useSafeSave({
    slot: `supplier-${supplierId}`,
    post: paySupplier,
    refresh: () => refreshPayables(queryClient),
    onSaved: (payment, again) => {
      toast({ tone: 'success', title: `Payment ${payment.number} saved`, description: onceText(again) })
      onClose()
    },
    onProblem: (err, sent) => {
      const problem = saveProblem(err, 'payment')
      setErrors({ ...rowErrors(problem.fields, 'allocations', sent.allocations.map((a) => a.billId)), form: problem.message })
    },
  })
  const kept = safe.kept
  const { data: options } = useQuery({ queryKey: PAYMENT_OPTIONS_KEY, queryFn: ({ signal }) => getPaymentOptions(signal), refetchOnWindowFocus: true }) // a bank account may just have been added in another tab
  const { data: account, isLoadingError: isError } = useQuery({ queryKey: supplierAccountKey(supplierId), queryFn: ({ signal }) => getSupplierAccount(supplierId, signal) })
  const [date, setDate] = useState(kept?.paymentDate ?? todayIst())
  const [amount, setAmount] = useState(kept ? String(kept.amount) : '')
  const [modeId, setModeId] = useState(kept ? String(kept.paymentModeId) : '')
  const [bankId, setBankId] = useState(kept?.bankAccountId ? String(kept.bankAccountId) : '')
  const [reference, setReference] = useState(kept?.reference ?? '')
  const [split, setSplit] = useState<Record<number, string>>(() => Object.fromEntries((kept?.allocations ?? []).map((a) => [a.billId, String(a.amount)])))
  const [errors, setErrors] = useState<Record<string, string>>({})

  const bills = [...(account?.openBills ?? [])].sort((a, b) => Number(b.id === billId) - Number(a.id === billId))
  const needsBank = modeId !== '' && !options?.cashModeIds.includes(Number(modeId))
  const allocated = bills.reduce((sum, b) => sum + money(split[b.id] ?? '0'), 0)
  const left = Math.round((money(amount || '0') - allocated) * 100) / 100

  const changeAmount = (text: string) => {
    setAmount(text)
    const filled = splitOldestFirst(Number(text) || 0, account?.openBills ?? [], billId)
    setSplit(Object.fromEntries(Object.entries(filled).map(([k, v]) => [k, v > 0 ? String(v) : ''])))
  }

  // An amount typed while the bills were still loading is set against them once they are here.
  const [ready, setReady] = useState(!!account || !!kept)
  if (account && !ready) {
    setReady(true)
    if (amount) changeAmount(amount)
  }

  const save = async () => {
    const next: Record<string, string> = {}
    const value = money(amount)
    if (!(value > 0)) next.amount = 'Enter the amount.'
    if (!modeId) next.paymentModeId = 'Choose how it was paid.'
    if (needsBank && !bankId) next.bankAccountId = 'Choose the bank account the money came from.'
    bills.forEach((b) => {
      const part = money(split[b.id] || '0')
      if (!(part >= 0)) next[`allocations[${b.id}]`] = 'Enter 0 or more.'
      else if (part > b.balance) next[`allocations[${b.id}]`] = `Only ${formatINR(b.balance)} is owed.`
    })
    if (value > 0 && left !== 0) next.amount = `Set the whole amount against bills (${formatINR(Math.abs(left))} ${left > 0 ? 'left over' : 'too much'}).`
    setErrors(next)
    if (Object.keys(next).length > 0) return
    await safe.save({
      supplierId, paymentDate: date, paymentModeId: Number(modeId), reference: reference.trim() || null, bankAccountId: needsBank ? Number(bankId) : null, amount: value,
      allocations: bills.map((b) => ({ billId: b.id, amount: money(split[b.id] || '0') })).filter((a) => a.amount > 0),
    })
  }

  if (safe.asking && kept) return <NoAnswerDialog about={`${formatINR(kept.amount)} on ${formatDate(kept.paymentDate)}`} list="supplier payments list" safe={safe} onClose={onClose} />

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Pay supplier"
      description={account ? `We owe ${account.supplier} ${formatINR(account.owed)}.` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={safe.busy} disabled={!account || bills.length === 0}>Save payment</Button>
        </>
      }
    >
      {isError ? (
        <State kind="error" title="Could not load the supplier's bills" />
      ) : (
        <div className={styles.stack}>
          {errors.form && <Notice tone="bad">{errors.form}</Notice>}
          <div className={styles.formGrid}>
            <Field label="Amount (₹)" required error={errors.amount}>
              <Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => changeAmount(e.target.value)} />
            </Field>
            <Field label="Date" required error={errors.paymentDate}>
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
                <Select value={bankId} onChange={(e) => setBankId(e.target.value)}>
                  <option value="">Choose…</option>
                  {options?.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>
            )}
            <Field label="Reference" hint="UTR or cheque number" error={errors.reference}>
              <Input maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
          </div>
          {bills.length === 0 ? (
            <Notice tone="info">No bill is open for this supplier, so there is nothing to pay.</Notice>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.lines}>
                <caption className="sr-only">Set against bills</caption>
                <thead>
                  <tr>
                    <th>Bill</th>
                    <th>Due</th>
                    <th className={styles.num}>Balance</th>
                    <th>Pay now (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((b) => (
                    <tr key={b.id}>
                      <td className={styles.wide}>{b.billNo}</td>
                      <td>
                        <span className={styles.cellLabel} aria-hidden="true">Due</span>
                        <span className={styles.nowrap}>{formatDate(b.dueDate)}</span>
                        {b.daysOverdue > 0 && <span className={styles.meta}> · {b.daysOverdue} days late</span>}
                      </td>
                      <td className={styles.num}><span className={styles.cellLabel} aria-hidden="true">Balance</span>{formatINR(b.balance)}</td>
                      <td>
                        <span className={styles.cellLabel} aria-hidden="true">Pay now</span>
                        <Field label={`Pay now on ${b.billNo}`} hideLabel error={errors[`allocations[${b.id}]`]}>
                          <Input type="number" inputMode="decimal" min="0" step="0.01" value={split[b.id] ?? ''} onChange={(e) => setSplit({ ...split, [b.id]: e.target.value })} />
                        </Field>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {money(amount || '0') > 0 && left !== 0 && (
            <Notice tone="warn">{formatINR(Math.abs(left))} {left > 0 ? 'is left to set against bills' : 'too much is set against bills'}. They must match the amount.</Notice>
          )}
        </div>
      )}
    </Dialog>
  )
}

/** A short "why?" box: cancelling a bill or a payment always needs a reason. */
export function ReasonDialog({ title, description, label, action, onClose, onSave }: {
  title: string
  description?: string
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
      const problem = saveProblem(err, 'record')
      setError(problem.fields.reason ?? problem.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog onSubmit={() => void save()} open onOpenChange={(open) => !open && onClose()} title={title} description={description}
      footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button type="submit" variant="primary" loading={busy}>{action}</Button></>}>
      <Field label={label} required error={error ?? undefined}>
        <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  )
}
