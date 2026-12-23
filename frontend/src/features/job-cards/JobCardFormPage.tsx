import { useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ListPlus, Plus, Trash2 } from 'lucide-react'
import {
  Breadcrumbs, Button, Card, CardBody, CardHeader, Field, Input, LeaveGuard, Notice, PageHeader, SaveBar, State, Textarea, useToast,
} from '../../shared/ui'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { getOrder, orderKey } from '../orders/ordersApi'
import quotationStyles from '../quotations/Quotations.module.css'
import { formField } from '../quotations/quotationSchema'
import { saveProblem } from '../settings/saveProblem'
import { createJobCard, getJobCard, getJobCardDefaults, JOB_CARDS_KEY, jobCardKey, updateJobCard, type JobCard } from './jobCardsApi'
import { componentsFromOrder, jobCardSchema, newComponent, toInput, toValues, type JobCardValues } from './jobCardSchema'

const styles = quotationStyles

/** New job card (/job-cards/new?orderId=) or edit an Open one (/job-cards/:id/edit). */
export function JobCardFormPage() {
  const { id } = useParams()
  const [search] = useSearchParams()
  const cardId = id ? Number(id) : null
  const { data: card, isError: cardFailed } = useQuery({
    queryKey: jobCardKey(cardId ?? 0),
    queryFn: ({ signal }) => getJobCard(cardId!, signal),
    enabled: cardId !== null,
  })
  const orderId = card?.orderId ?? (Number(search.get('orderId')) || null)
  const { data: order, isError: orderFailed } = useQuery({ queryKey: orderKey(orderId ?? 0), queryFn: ({ signal }) => getOrder(orderId!, signal), enabled: orderId !== null })
  const { data: defaults } = useQuery({
    queryKey: ['job-cards', 'defaults', orderId],
    queryFn: ({ signal }) => getJobCardDefaults(orderId!, signal),
    enabled: orderId !== null && cardId === null,
  })

  if (orderId === null) return <State title="Choose an order first" description="Open an order and choose Make job card." />
  if (cardFailed || orderFailed) return <State kind="error" title="Could not open this job card" description="It may not exist, or you may not have access to it." />
  if (!order || (cardId !== null && !card) || (cardId === null && !defaults)) return <PageSkeleton />
  if (card && !card.canEdit) return <State title="This job card can no longer be changed" description="Only an Open card can be edited." />
  return <JobCardForm key={card?.version ?? 'new'} card={card ?? null} orderId={orderId} orderNumber={order.number} customerName={order.customerName}
    copyLines={() => componentsFromOrder(order)} targetDate={defaults?.targetDate ?? card?.targetDate ?? order.promisedDate} />
}

function JobCardForm({ card, orderId, orderNumber, customerName, copyLines, targetDate }: {
  card: JobCard | null
  orderId: number
  orderNumber: string
  customerName: string
  copyLines: () => JobCardValues['components']
  targetDate: string
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<JobCardValues>({ resolver: zodResolver(jobCardSchema), defaultValues: toValues(card, { targetDate, components: card ? [] : copyLines() }) })
  const components = useFieldArray({ control: form.control, name: 'components' })
  const e = form.formState.errors
  const dirty = form.formState.isDirty

  async function save(v: JobCardValues) {
    setProblem(null)
    try {
      const saved = card ? await updateJobCard(card.id, toInput(v), card.version) : await createJobCard(orderId, toInput(v))
      form.reset(v)
      queryClient.setQueryData(jobCardKey(saved.id), saved)
      await queryClient.invalidateQueries({ queryKey: JOB_CARDS_KEY })
      toast({ tone: 'success', title: card ? 'Job card saved' : `Job card ${saved.number} made` })
      void navigate(`/job-cards/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'job card')
      form.setError('root.save', { message: message ?? '' }) // not saved: leaving still asks (LeaveGuard)
      const other: string[] = []
      for (const [key, text] of Object.entries(fields)) {
        const field = formField(key)
        if (['title', 'targetDate', 'notes'].includes(field) || /^components\.\d+\./.test(field)) form.setError(field as keyof JobCardValues, { message: text })
        else other.push(text)
      }
      setProblem(message ?? (other.length > 0 ? other.join(' ') : null))
    }
  }

  const label = (text: string) => <span className={styles.cellLabel} aria-hidden="true">{text}</span>
  // A row left blank by "Add component" is replaced by the copied lines instead of staying empty above them.
  const copyFromOrder = () => {
    const blank = form.getValues('components').every((c) => !c.name.trim())
    if (blank) components.replace(copyLines())
    else components.append(copyLines())
  }

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'Job cards', to: '/job-cards' },
          ...(card ? [{ label: card.number, to: `/job-cards/${card.id}` }] : []),
          { label: card ? 'Edit' : 'New job card' },
        ]}
      />
      <PageHeader title={card ? `Edit ${card.number}` : 'New job card'} description={`${orderNumber} · ${customerName}`} />
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Card>
            <CardHeader title="Job" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Title" required hint="For example Counter 1, main showcase." error={e.title?.message}>
                  <Input maxLength={150} {...form.register('title')} />
                </Field>
                <Field label="Target date" required hint="Starts at the promised delivery date minus the packing days." error={e.targetDate?.message}>
                  <Input type="date" {...form.register('targetDate')} />
                </Field>
                <Field label="Notes" hint="Printed on the workshop copy." className={styles.full} error={e.notes?.message}>
                  <Textarea rows={2} maxLength={2000} {...form.register('notes')} />
                </Field>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Components" />
            <CardBody>
              {typeof e.components?.message === 'string' && <Notice tone="bad">{e.components.message}</Notice>}
              <div className={styles.tableWrap}>
                <table className={styles.lines}>
                  <thead>
                    <tr>
                      <th>Component</th>
                      <th>Size</th>
                      <th>Pcs</th>
                      <th>Material</th>
                      <th>Finish</th>
                    </tr>
                  </thead>
                  <tbody>
                    {components.fields.map((row, i) => {
                      const err = e.components?.[i]
                      return (
                        <tr key={row.id}>
                          <td className={styles.wide}>
                            <span className={styles.itemText}>
                              <Field label={`Component ${i + 1} name`} hideLabel error={err?.name?.message}>
                                <Input placeholder="Main base" {...form.register(`components.${i}.name`)} />
                              </Field>
                              <Field label={`Component ${i + 1} notes`} hideLabel error={err?.notes?.message}>
                                <Input placeholder="Note (optional)" {...form.register(`components.${i}.notes`)} />
                              </Field>
                              <span className={styles.lineActions}>
                                <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove component ${i + 1}`} onClick={() => components.remove(i)}>Remove</Button>
                              </span>
                            </span>
                          </td>
                          <td>
                            {label('Size')}
                            <Field label={`Component ${i + 1} size`} hideLabel error={err?.size?.message}>
                              <Input className={styles.sizeInput} placeholder="86.4 × 40.4 × 1 cm" {...form.register(`components.${i}.size`)} />
                            </Field>
                          </td>
                          <td>
                            {label('Pcs')}
                            <Field label={`Component ${i + 1} quantity`} hideLabel error={err?.quantity?.message}>
                              <Input inputMode="numeric" className={styles.narrow} {...form.register(`components.${i}.quantity`)} />
                            </Field>
                          </td>
                          <td>
                            {label('Material')}
                            <Field label={`Component ${i + 1} material`} hideLabel error={err?.material?.message}>
                              <Input className={styles.mid} placeholder="MDF 18 mm" {...form.register(`components.${i}.material`)} />
                            </Field>
                          </td>
                          <td>
                            {label('Finish')}
                            <Field label={`Component ${i + 1} finish`} hideLabel error={err?.finish?.message}>
                              <Input className={styles.mid} placeholder="Navy velvet" {...form.register(`components.${i}.finish`)} />
                            </Field>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className={styles.addRow}>
                <Button variant="secondary" icon={<Plus />} onClick={() => components.append(newComponent())}>Add component</Button>
                <Button variant="secondary" icon={<ListPlus />} onClick={copyFromOrder}>Copy order lines</Button>
              </div>
            </CardBody>
          </Card>
        </div>
        <SaveBar
          dirty={dirty || !card}
          saving={form.formState.isSubmitting}
          saveLabel={card ? 'Save' : 'Make job card'}
          onCancel={() => void navigate(card ? `/job-cards/${card.id}` : `/orders/${orderId}`)}
        />
      </form>
    </>
  )
}
