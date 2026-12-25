import { useState } from 'react'
import { Controller, useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Plus, Trash2 } from 'lucide-react'
import {
  Breadcrumbs, Button, Card, CardBody, CardHeader, Checkbox, Field, Input, LeaveGuard, Notice, PageHeader, SaveBar, Select, State, useToast,
} from '../../shared/ui'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { todayIst } from '../crm/leadsApi'
import { ORDERS_KEY } from '../orders/ordersApi'
import { formField } from '../quotations/quotationSchema'
import { saveProblem } from '../settings/saveProblem'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'
import {
  CHALLANS_KEY, challanKey, createChallan, getChallan, getDispatchOptions, dispatchOptionsKey, updateChallan, type Challan, type ChallanInput, type DispatchOptions,
} from './dispatchApi'

const schema = z.object({
  challanDate: z.string().min(1, 'Enter the challan date.'),
  showroomId: z.string(),
  jobCardIds: z.array(z.number()).min(1, 'Tick at least one packed job card.'),
  packages: z.array(z.object({ contents: z.string().trim().min(1, 'Say what is in the box.').max(300, 'Keep it under 300 characters.') })).max(100),
  transporter: z.string().max(100, 'Keep it under 100 characters.'),
  vehicleNumber: z.string().max(20, 'Keep it under 20 characters.'),
  lrNumber: z.string().max(30, 'Keep it under 30 characters.'),
  driverPhone: z.string().refine((v) => v.trim() === '' || /^(\+?91)?0?\d{10}$/.test(v.replace(/[\s-]/g, '')), 'Enter a 10-digit mobile number.'),
})
type Values = z.infer<typeof schema>

const blank = (v: string) => (v.trim() === '' ? null : v.trim())

/** New challan (/dispatch/challans/new?orderId=) or edit one (/dispatch/challans/:id/edit; a dispatched one: transport details only). */
export function ChallanFormPage() {
  const { id } = useParams()
  const [search] = useSearchParams()
  const challanId = id ? Number(id) : null
  const { data: latest, isLoadingError: challanFailed, error: challanError } = useQuery({ queryKey: challanKey(challanId ?? 0), queryFn: ({ signal }) => getChallan(challanId!, signal), enabled: challanId !== null })
  const challan = useFormBase(latest, challanId)
  const orderId = challan?.orderId ?? (Number(search.get('orderId')) || null)
  const { data: options, isLoadingError: optionsFailed, error: optionsError } = useQuery({
    queryKey: dispatchOptionsKey(orderId ?? 0, challanId ?? undefined),
    queryFn: ({ signal }) => getDispatchOptions(orderId!, challanId ?? undefined, signal),
    enabled: orderId !== null,
  })

  if (orderId === null) return <State title="Choose an order first" description="Open an order and use New challan on its Dispatch tab." />
  if (challanFailed || optionsFailed) return <RecordError title="Could not open this challan" error={challanError ?? optionsError} />
  if (!options || (challanId !== null && !challan)) return <PageSkeleton />
  if (challan && !challan.canEditTransport) return <State title="This challan can no longer be changed" description="A delivered challan stays as it is." />
  return <ChallanForm key={challan?.version ?? 'new'} challan={challan ?? null} options={options} />
}

function ChallanForm({ challan, options }: { challan: Challan | null; options: DispatchOptions }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const transportOnly = challan !== null && !challan.canEdit
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      challanDate: challan?.challanDate ?? todayIst(),
      showroomId: String(challan ? (challan.showroomId ?? '') : (options.defaultShowroomId ?? options.showrooms[0]?.id ?? '')),
      jobCardIds: challan ? challan.jobs.map((j) => j.jobCardId) : options.packedJobs.map((j) => j.jobCardId),
      packages: challan ? challan.packages.map((p) => ({ contents: p.contents })) : options.packedJobs.map((j) => ({ contents: j.title })),
      transporter: challan?.transporter ?? '',
      vehicleNumber: challan?.vehicleNumber ?? '',
      lrNumber: challan?.lrNumber ?? '',
      driverPhone: challan?.driverPhone ?? '',
    },
  })
  const boxes = useFieldArray({ control: form.control, name: 'packages' })
  const e = form.formState.errors
  const dirty = form.formState.isDirty

  async function save(v: Values) {
    setProblem(null)
    const input: ChallanInput = {
      orderId: options.orderId,
      challanDate: v.challanDate,
      showroomId: v.showroomId ? Number(v.showroomId) : null,
      jobCardIds: v.jobCardIds,
      packages: v.packages.map((p) => p.contents.trim()),
      transporter: blank(v.transporter),
      vehicleNumber: blank(v.vehicleNumber),
      lrNumber: blank(v.lrNumber),
      driverPhone: blank(v.driverPhone),
      version: challan?.version ?? null,
    }
    try {
      const saved = challan ? await updateChallan(challan.id, input) : await createChallan(input)
      form.reset(v)
      queryClient.setQueryData(challanKey(saved.id), saved)
      await Promise.all([queryClient.invalidateQueries({ queryKey: CHALLANS_KEY }), queryClient.invalidateQueries({ queryKey: ORDERS_KEY })])
      toast({ tone: 'success', title: challan ? 'Challan saved' : `Challan ${saved.number} made` })
      void navigate(`/dispatch/challans/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'challan')
      form.setError('root.save', { message }) // not saved: leaving still asks (LeaveGuard)
      for (const [key, text] of Object.entries(fields)) {
        const field = formField(key)
        if (field in form.getValues() || /^packages\.\d+$/.test(field)) form.setError((/^packages\.\d+$/.test(field) ? `${field}.contents` : field) as keyof Values, { message: text })
      }
      setProblem(message)
    }
  }

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'Dispatch', to: '/dispatch' },
          ...(challan ? [{ label: challan.number, to: `/dispatch/challans/${challan.id}` }] : []),
          { label: challan ? 'Edit' : 'New challan' },
        ]}
      />
      <PageHeader title={challan ? `Edit ${challan.number}` : 'New delivery challan'} description={`${options.orderNumber} · ${options.customerName}`} />
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          {transportOnly && <Notice tone="info">This challan is dispatched: only the transport details can change.</Notice>}
          <Card>
            <CardHeader title="Challan" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Challan date" required error={e.challanDate?.message}>
                  <Input type="date" disabled={transportOnly} {...form.register('challanDate')} />
                </Field>
                <Field label="Deliver to" required hint="The customer’s showroom, or their own address." error={e.showroomId?.message}>
                  <Select disabled={transportOnly} {...form.register('showroomId')}>
                    {options.showrooms.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    <option value="">Customer’s own address</option>
                  </Select>
                </Field>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Job cards sent" />
            <CardBody>
              {e.jobCardIds?.message && <Notice tone="bad">{e.jobCardIds.message}</Notice>}
              {options.packedJobs.length === 0 ? (
                <State title="No packed job cards" description="Pack a job card on the production board first." />
              ) : (
                <Controller
                  control={form.control}
                  name="jobCardIds"
                  render={({ field }) => (
                    <div className={styles.stack}>
                      {options.packedJobs.map((j) => (
                        <Checkbox
                          key={j.jobCardId}
                          label={`${j.number} · ${j.title}`}
                          disabled={transportOnly}
                          checked={field.value.includes(j.jobCardId)}
                          onChange={(ev) => {
                            field.onChange(ev.target.checked ? [...field.value, j.jobCardId] : field.value.filter((x) => x !== j.jobCardId))
                            // Its own box goes and comes with it; a box the person wrote themselves stays.
                            if (ev.target.checked) return boxes.append({ contents: j.title }, { shouldFocus: false })
                            const own = form.getValues('packages').findIndex((p) => p.contents === j.title)
                            if (own >= 0) boxes.remove(own)
                          }}
                        />
                      ))}
                    </div>
                  )}
                />
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Boxes" />
            <CardBody>
              <div className={styles.stack}>
                {boxes.fields.map((row, i) => (
                  <div key={row.id} className={styles.lineActions}>
                    <Field label={`Box ${i + 1}`} className={styles.full} error={e.packages?.[i]?.contents?.message}>
                      <Input maxLength={300} placeholder="What is in it" disabled={transportOnly} {...form.register(`packages.${i}.contents`)} />
                    </Field>
                    {!transportOnly && (
                      <Button variant="ghost" size="sm" iconOnly icon={<Trash2 />} aria-label={`Remove box ${i + 1}`} onClick={() => boxes.remove(i)} />
                    )}
                  </div>
                ))}
              </div>
              {!transportOnly && (
                <div className={styles.addRow}>
                  <Button variant="secondary" icon={<Plus />} onClick={() => boxes.append({ contents: '' })}>Add box</Button>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Transport" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Transporter" error={e.transporter?.message}>
                  <Input maxLength={100} {...form.register('transporter')} />
                </Field>
                <Field label="Vehicle no." error={e.vehicleNumber?.message}>
                  <Input maxLength={20} placeholder="TN 38 AB 1234" {...form.register('vehicleNumber')} />
                </Field>
                <Field label="LR no." hint="Lorry receipt number from the transporter." error={e.lrNumber?.message}>
                  <Input maxLength={30} {...form.register('lrNumber')} />
                </Field>
                <Field label="Driver’s phone" error={e.driverPhone?.message}>
                  <Input type="tel" inputMode="tel" maxLength={15} {...form.register('driverPhone')} />
                </Field>
              </div>
            </CardBody>
          </Card>
        </div>
        <SaveBar
          dirty={dirty}
          canSave={dirty || !challan}
          saving={form.formState.isSubmitting}
          saveLabel={challan ? 'Save' : 'Make challan'}
          onCancel={() => void navigate(challan ? `/dispatch/challans/${challan.id}` : `/orders/${options.orderId}`)}
        />
      </form>
    </>
  )
}
