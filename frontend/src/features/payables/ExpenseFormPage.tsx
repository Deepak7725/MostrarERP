import { useState } from 'react'
import { flushSync } from 'react-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { z } from 'zod'
import { Breadcrumbs, Card, CardBody, Field, Input, LeaveGuard, MoneyInput, Notice, PageHeader, SaveBar, Select, Textarea, useToast } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { todayIst } from '../crm/leadsApi'
import { formField } from '../quotations/quotationSchema'
import { NoAnswerDialog } from '../receipts/NoAnswerDialog'
import { onceText, useSafeSave } from '../receipts/useSafeSave'
import { saveProblem } from '../settings/saveProblem'
import { SCREENS, usePermission } from '../auth/permissions'
import { createExpense, EXPENSE_OPTIONS_KEY, EXPENSES_KEY, expenseKey, getExpense, getExpenseOptions, updateExpense, type Expense, type ExpenseInput, type ExpenseOptions } from './payablesApi'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

const money = /^\d{1,9}(\.\d{1,2})?$/

// Same rules as the API's validator (Application/Purchase/PayablesContracts.cs).
const schema = z.object({
  expenseDate: z.string().min(1, 'Choose the date.'),
  expenseHeadId: z.string().min(1, 'Choose the expense head.'),
  amount: z.string().trim().refine((v) => money.test(v) && Number(v) > 0, 'Enter the amount, like 1250 or 12.50.'),
  gstAmount: z.string().trim().refine((v) => v === '' || money.test(v), 'Enter the GST part, like 190.50, or leave it blank.'),
  paymentModeId: z.string(),
  paidTo: z.string().max(150, 'Use at most 150 characters.'),
  note: z.string().max(1000, 'Use at most 1,000 characters.'),
}).refine((v) => v.gstAmount === '' || !money.test(v.gstAmount) || !money.test(v.amount) || Number(v.gstAmount) <= Number(v.amount), {
  path: ['gstAmount'],
  message: 'The GST part cannot be more than the amount.',
})
type Values = z.infer<typeof schema>

const toValues = (x: Expense | ExpenseInput | null): Values => ({
  expenseDate: x?.expenseDate ?? todayIst(),
  expenseHeadId: x ? String(x.expenseHeadId) : '',
  amount: x ? String(x.amount) : '',
  gstAmount: x?.gstAmount != null ? String(x.gstAmount) : '',
  paymentModeId: x?.paymentModeId ? String(x.paymentModeId) : '',
  paidTo: x?.paidTo ?? '',
  note: x?.note ?? '',
})

/** Add an expense (/expenses/new) or edit one (/expenses/:id/edit). */
export function ExpenseFormPage() {
  const { id } = useParams()
  const expenseId = id ? Number(id) : null
  const { data: options, isLoadingError: optionsFailed, error: optionsError } = useQuery({ queryKey: EXPENSE_OPTIONS_KEY, queryFn: ({ signal }) => getExpenseOptions(signal) })
  const { data: latest, isLoadingError: isError, error } = useQuery({ queryKey: expenseKey(expenseId ?? 0), queryFn: ({ signal }) => getExpense(expenseId!, signal), enabled: expenseId !== null })
  const expense = useFormBase(latest, expenseId)
  if (optionsFailed || isError) return <RecordError title="Could not load this expense" error={optionsError ?? error} />
  if (!options || (expenseId !== null && !expense)) return <PageSkeleton />
  return <ExpenseForm key={expense?.version ?? 'new'} expense={expense ?? null} options={options} />
}

function ExpenseForm({ expense, options }: { expense: Expense | null; options: ExpenseOptions }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canAddHeads = usePermission(SCREENS.settingsMasters, 'edit') // Accounts cannot open Settings (role test, 30 Nov 2026)
  const [problem, setProblem] = useState<string | null>(null)
  const saved = (x: Expense, again = false) => {
    flushSync(() => form.reset(form.getValues())) // the leave guard must see a clean form before we navigate
    queryClient.setQueryData(expenseKey(x.id), x)
    toast({ tone: 'success', title: 'Expense saved', description: onceText(again) })
    void navigate(`/expenses/${x.id}`)
  }
  const refresh = () => queryClient.invalidateQueries({ queryKey: EXPENSES_KEY })
  // Only a new expense: an edit carries its version, so a repeat of it changes nothing twice.
  const safe = useSafeSave({ slot: 'expense', post: createExpense, refresh, onSaved: saved, onProblem: refused })
  const kept = expense ? null : safe.kept
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(expense ?? kept) })
  const e = form.formState.errors
  const dirty = form.formState.isDirty
  // The head or mode already on the expense stays selectable even if it was switched off since.
  const heads = options.heads.some((h) => h.id === expense?.expenseHeadId) || !expense ? options.heads : [...options.heads, { id: expense.expenseHeadId, name: expense.head }]

  async function save(v: Values) {
    setProblem(null)
    const input = {
      expenseDate: v.expenseDate,
      expenseHeadId: Number(v.expenseHeadId),
      amount: Number(v.amount),
      gstAmount: v.gstAmount === '' ? null : Number(v.gstAmount),
      paymentModeId: v.paymentModeId === '' ? null : Number(v.paymentModeId),
      paidTo: v.paidTo.trim() === '' ? null : v.paidTo.trim(),
      note: v.note.trim() === '' ? null : v.note.trim(),
      version: expense?.version ?? null,
    }
    if (!expense) {
      if (!(await safe.save(input))) form.setError('root.save', { message: '' }) // not saved: leaving still asks (LeaveGuard)
      return
    }
    try {
      const changed = await updateExpense(expense.id, input)
      await refresh()
      saved(changed)
    } catch (err) {
      refused(err)
    }
  }

  function refused(err: unknown) {
    const { fields, message } = saveProblem(err, 'expense')
    form.setError('root.save', { message }) // not saved: leaving still asks (LeaveGuard)
    for (const [key, text] of Object.entries(fields)) {
      const field = formField(key)
      if (field in toValues(null)) form.setError(field as keyof Values, { message: text })
    }
    setProblem(message)
  }

  return (
    <>
      <Breadcrumbs items={[{ label: 'Expenses', to: '/expenses' }, { label: expense ? 'Edit' : 'New expense' }]} />
      <PageHeader title={expense ? 'Edit expense' : 'New expense'} description="Add a photo of the bill on the expense page after saving." />
      {safe.asking && kept && (
        <NoAnswerDialog about={`${formatINR(kept.amount)} on ${formatDate(kept.expenseDate)}`} list="expenses list" safe={safe} onClose={safe.change} />
      )}
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Card>
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Date" required error={e.expenseDate?.message}>
                  <Input type="date" max={todayIst()} {...form.register('expenseDate')} />
                </Field>
                <Field label="Head" required error={e.expenseHeadId?.message}>
                  <Select {...form.register('expenseHeadId')}>
                    <option value="">Choose…</option>
                    {heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                  </Select>
                </Field>
                {heads.length === 0 && (
                  <Notice tone="info">There are no expense heads yet. {canAddHeads ? <><Link className={styles.link} to="/settings/lists">Add heads in Settings → Lists</Link>.</> : 'Ask your Owner to add them in Settings → Lists.'}</Notice>
                )}
                <Field label="Amount (₹)" required hint="The total paid, GST included." error={e.amount?.message}>
                  <MoneyInput {...form.register('amount')} />
                </Field>
                <Field label="GST included (₹)" hint="Optional. The GST part of the amount." error={e.gstAmount?.message}>
                  <MoneyInput {...form.register('gstAmount')} />
                </Field>
                <Field label="Paid by" error={e.paymentModeId?.message}>
                  <Select {...form.register('paymentModeId')}>
                    <option value="">Not noted</option>
                    {options.modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </Select>
                </Field>
                <Field label="Paid to" error={e.paidTo?.message}>
                  <Input {...form.register('paidTo')} />
                </Field>
                <Field label="Note" error={e.note?.message}>
                  <Textarea rows={2} {...form.register('note')} />
                </Field>
              </div>
            </CardBody>
          </Card>
        </div>
        <SaveBar
          dirty={dirty}
          canSave={dirty || !expense}
          saving={form.formState.isSubmitting}
          saveLabel={expense ? 'Save' : 'Save expense'}
          onCancel={() => void navigate(expense ? `/expenses/${expense.id}` : '/expenses')}
        />
      </form>
    </>
  )
}
