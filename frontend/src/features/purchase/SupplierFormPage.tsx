import { useState } from 'react'
import { flushSync } from 'react-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import {
  Breadcrumbs, Card, CardBody, CardHeader, Checkbox, Field, Input, LeaveGuard, Notice, PageHeader, SaveBar, Select, Textarea, useToast,
} from '../../shared/ui'
import { INDIAN_STATES } from '../../shared/lib/india'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { saveProblem } from '../settings/saveProblem'
import { createSupplier, getSupplier, supplierKey, SUPPLIERS_KEY, updateSupplier, type Supplier } from './purchaseApi'
import { supplierSchema, toInput, toValues, type SupplierValues } from './supplierSchema'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

/** Add a supplier (/suppliers/new) or edit one (/suppliers/:id/edit). */
export function SupplierFormPage() {
  const { id } = useParams()
  const supplierId = id ? Number(id) : null
  const { data: latest, isLoadingError: isError, error } = useQuery({
    queryKey: supplierKey(supplierId ?? 0),
    queryFn: ({ signal }) => getSupplier(supplierId!, signal),
    enabled: supplierId !== null,
  })
  const supplier = useFormBase(latest, supplierId)
  if (isError) return <RecordError title="Could not load this supplier" error={error} />
  if (supplierId !== null && !supplier) return <PageSkeleton />
  return <SupplierForm key={supplier?.version ?? 'new'} supplier={supplier ?? null} />
}

function SupplierForm({ supplier }: { supplier: Supplier | null }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<SupplierValues>({ resolver: zodResolver(supplierSchema), defaultValues: toValues(supplier) })
  const e = form.formState.errors
  const dirty = form.formState.isDirty

  async function save(v: SupplierValues) {
    setProblem(null)
    try {
      const input = toInput(v, supplier?.version ?? null)
      const saved = supplier ? await updateSupplier(supplier.id, input) : await createSupplier(input)
      flushSync(() => form.reset(v)) // the leave guard must see a clean form before we navigate
      queryClient.setQueryData(supplierKey(saved.id), saved)
      await queryClient.invalidateQueries({ queryKey: SUPPLIERS_KEY })
      toast({ tone: 'success', title: supplier ? 'Supplier saved' : `${saved.name} added` })
      void navigate(`/suppliers/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'supplier')
      form.setError('root.save', { message }) // not saved: leaving still asks (LeaveGuard)
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof SupplierValues, { message: text })
      setProblem(message)
    }
  }

  return (
    <>
      <Breadcrumbs
        items={[{ label: 'Suppliers', to: '/suppliers' }, ...(supplier ? [{ label: supplier.name, to: `/suppliers/${supplier.id}` }] : []), { label: supplier ? 'Edit' : 'Add supplier' }]}
      />
      <PageHeader title={supplier ? `Edit ${supplier.name}` : 'Add supplier'} description="Who you buy from. The state decides CGST + SGST or IGST on a purchase order." />
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Card>
            <CardHeader title="Supplier" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Name" required error={e.name?.message}>
                  <Input autoFocus autoComplete="off" {...form.register('name')} />
                </Field>
                <Field label="State" required error={e.stateCode?.message}>
                  <Select {...form.register('stateCode')}>
                    <option value="">Choose…</option>
                    {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
                  </Select>
                </Field>
                <Field label="GSTIN" hint="Optional. The first two digits must match the state." error={e.gstin?.message}>
                  <Input autoComplete="off" spellCheck={false} {...form.register('gstin')} />
                </Field>
                <Field label="Payment terms (days)" hint="Blank = not set. 0 = pay at once." error={e.paymentTermsDays?.message}>
                  <Input inputMode="numeric" {...form.register('paymentTermsDays')} />
                </Field>
                <Field label="Contact person" error={e.contactPerson?.message}>
                  <Input autoComplete="off" {...form.register('contactPerson')} />
                </Field>
                <Field label="Mobile" hint="Used for Send on WhatsApp." error={e.mobile?.message}>
                  <Input type="tel" inputMode="tel" autoComplete="off" {...form.register('mobile')} />
                </Field>
                <Field label="Email" error={e.email?.message}>
                  <Input type="email" autoComplete="off" {...form.register('email')} />
                </Field>
                <Field label="City" error={e.city?.message}>
                  <Input autoComplete="off" {...form.register('city')} />
                </Field>
                <Field label="Address line 1" error={e.addressLine1?.message}>
                  <Input autoComplete="off" {...form.register('addressLine1')} />
                </Field>
                <Field label="Address line 2" error={e.addressLine2?.message}>
                  <Input autoComplete="off" {...form.register('addressLine2')} />
                </Field>
                <Field label="PIN code" error={e.pinCode?.message}>
                  <Input inputMode="numeric" autoComplete="off" {...form.register('pinCode')} />
                </Field>
                <Field label="Materials supplied" hint="A note, like “MDF, plywood, laminates”." className={styles.full} error={e.materialsSupplied?.message}>
                  <Textarea rows={2} {...form.register('materialsSupplied')} />
                </Field>
                {supplier && (
                  <div className={styles.full}>
                    <Checkbox label="Active" hint="Switch off a supplier you no longer use. It is hidden from new purchase orders, never deleted." {...form.register('isActive')} />
                  </div>
                )}
              </div>
            </CardBody>
          </Card>
        </div>
        <SaveBar
          dirty={dirty}
          canSave={dirty || !supplier}
          saving={form.formState.isSubmitting}
          saveLabel={supplier ? 'Save' : 'Add supplier'}
          onCancel={() => void navigate(supplier ? `/suppliers/${supplier.id}` : '/suppliers')}
        />
      </form>
    </>
  )
}
