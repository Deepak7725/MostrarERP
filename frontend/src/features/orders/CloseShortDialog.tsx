import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Dialog, Field, Input, LineCell, LinesTable, Notice, Skeleton, Textarea } from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import { rowErrors, saveProblem } from '../settings/saveProblem'
import styles from '../../shared/ui/page.module.css'
import { quantityErrors, startQuantities } from './closeShortRules'
import { closeShort, closeShortKey, getCloseShort, type CloseShortOptions, type Order } from './ordersApi'

const TITLE = 'Close with what was sent'

interface Props {
  order: Order
  onClose: () => void
  onSaved: (saved: Order) => Promise<void>
}

/** Close with what was sent (task H.3, Owner): the customer drops the rest, so the order keeps only the quantities typed here. */
export function CloseShortDialog(props: Props) {
  const { order, onClose } = props
  // Read anew at every opening: an old answer would carry an old version.
  const { data, error } = useQuery({ queryKey: closeShortKey(order.id), queryFn: ({ signal }) => getCloseShort(order.id, signal), gcTime: 0 })
  if (data) return <CloseShortForm {...props} options={data} />
  return (
    <Dialog open wide onOpenChange={(open) => !open && onClose()} title={TITLE} footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      {error ? <Notice tone="bad">{saveProblem(error, 'order').message}</Notice> : <Skeleton />}
    </Dialog>
  )
}

function CloseShortForm({ order, options: live, onClose, onSaved }: Props & { options: CloseShortOptions }) {
  const [options] = useState(live) // as it was when the box opened: a newer copy must not lend its version to these values (task F.48)
  const [typed, setTyped] = useState(() => startQuantities(options.lines))
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const unknown = options.lines.some((l) => !l.isCharge && l.suggested === null)

  const save = async () => {
    const next: Record<string, string> = Object.fromEntries(Object.entries(quantityErrors(options.lines, typed)).map(([id, text]) => [`lines[${id}]`, text]))
    if (Object.keys(next).length > 0) next.form = 'Check the quantities marked in red.'
    if (!reason.trim()) next.reason = 'Say why the rest is dropped.'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setBusy(true)
    try {
      await onSaved(await closeShort(order.id, {
        reason: reason.trim(), version: options.version, lines: options.lines.map((l) => ({ orderLineId: l.orderLineId, quantity: Number(typed[l.orderLineId]) })),
      }))
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'order')
      setErrors({ ...rowErrors(problem.fields, 'lines', options.lines.map((l) => l.orderLineId)), form: problem.message })
    } finally {
      setBusy(false)
    }
  }

  // No `onSubmit`: Enter in a quantity box must not close the order.
  return (
    <Dialog open wide onOpenChange={(open) => !open && onClose()} title={TITLE}
      description={`${order.number}, ${formatINR(options.grandTotal)}. For when the customer does not want the rest.`}
      footer={<><Button variant="ghost" onClick={onClose}>Keep the order open</Button><Button variant="danger" loading={busy} onClick={() => void save()}>{TITLE}</Button></>}>
      <div className={styles.stack}>
        {unknown && <Notice tone="warn">The job cards do not say how many of some items were sent. Count them and type the number in the empty boxes.</Notice>}
        <LinesTable caption="Final quantities" columns={['Item', { header: 'Ordered', num: true }, { header: 'Billed', num: true }, { header: 'Sent', num: true }, 'Keep on the order']}>
          {options.lines.map((l) => (
            <tr key={l.orderLineId}>
              <LineCell wide>{l.description}</LineCell>
              <LineCell num label="Ordered">{l.ordered} {l.unit}</LineCell>
              <LineCell num label="Billed">{l.billed}</LineCell>
              <LineCell num label="Sent">{l.sent ?? (l.isCharge ? '—' : 'Not known')}</LineCell>
              <LineCell label="Keep on the order">
                <Field label={`Keep on the order of ${l.description}`} hideLabel error={errors[`lines[${l.orderLineId}]`]}>
                  <Input className={styles.mid} inputMode="decimal" value={typed[l.orderLineId]} onChange={(e) => setTyped({ ...typed, [l.orderLineId]: e.target.value })} />
                </Field>
              </LineCell>
            </tr>
          ))}
        </LinesTable>
        <Notice tone="warn" title="What happens">
          <ul className={styles.plainList}>
            <li>The order keeps only these quantities, and its total goes down.</li>
            {options.jobs.length > 0 && (
              <li>
                {options.jobs.length === 1 ? 'This job card is' : 'These job cards are'} cancelled: {options.jobs.map((j) => `${j.number} ${j.title} (${j.status})`).join(', ')}. Return unused material on its Materials tab.
              </li>
            )}
            <li>Money received above the new total becomes customer credit.</li>
            <li><strong>This cannot be undone.</strong></li>
          </ul>
        </Notice>
        <Field label="Why is the rest dropped?" required error={errors.reason}>
          <Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {errors.form && <Notice tone="bad">{errors.form}</Notice>}
      </div>
    </Dialog>
  )
}
