import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { UserCheck } from 'lucide-react'
import { Button, Checkbox, Dialog, Field, Input, KeyValueList, Notice, Textarea, useToast } from '../../shared/ui'
import { addDays } from '../quotations/quotationSchema'
import { DateChips } from '../crm/FollowUpChips'
import { todayIst } from '../crm/leadsApi'
import { formatDate, formatINR } from '../../shared/lib/format'
import { saveProblem } from '../settings/saveProblem'
import { convertLeadPath, docNo, QUOTATIONS_KEY, quotationKey, type Quotation } from '../quotations/quotationsApi'
import styles from '../../shared/ui/page.module.css'
import { convertToOrder, ORDERS_KEY } from './ordersApi'

const DELIVERY = [15, 30, 45, 60].map((days) => ({ label: `${days} days`, days }))
const isFittingCharge = (c: { description: string }) => /install|\bfitting/i.test(c.description)

/**
 * Customer said yes (task G.3): one save records the quotation as sent and approved and makes the order. On a quotation that is
 * Approved already it is Convert to order (task 2.2). Asks only for what the quotation does not have: the
 * promised delivery date, installation yes/no and a note. The lines, totals and advance are copied and worked out by the server.
 * A quotation still on a lead needs the lead turned into a customer first: the dialog offers that step (live walk-through, 1 Dec 2026)
 * and the customer form comes back here.
 */
export function ConvertToOrderDialog({ q: live, onClose }: { q: Quotation; onClose: () => void }) {
  const [q] = useState(live) // as it was when the box opened (task F.48)
  const leadId = q.customerId === null ? q.leadId : null
  const approved = q.status === 'Approved'
  const free = [...new Set(q.lines.filter((l) => l.rate === 0).map((l) => l.description))] // charges are not in lines
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [promisedDate, setPromisedDate] = useState(addDays(todayIst(), 30))
  const fittingCharged = q.charges.some(isFittingCharge)
  const [installation, setInstallation] = useState(fittingCharged)
  const [notes, setNotes] = useState('')
  const [giveFree, setGiveFree] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (free.length > 0 && !giveFree) return setErrors({ giveFree: 'Tick Give these free, or cancel and add the price first.' })
    setBusy(true)
    try {
      const order = await convertToOrder(q.id, { promisedDate, installationRequired: installation, notes: notes.trim() || null, version: q.version, giveFree })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
        queryClient.invalidateQueries({ queryKey: QUOTATIONS_KEY }),
        queryClient.invalidateQueries({ queryKey: quotationKey(q.id) }),
      ])
      // A repeat gives back the order already made: another person's, or this one after a lost answer.
      const same = order.promisedDate === promisedDate && order.installationRequired === installation
      toast(same ? { tone: 'success', title: `Order ${order.number} made` }
        : { tone: 'info', title: `Order ${order.number} was already made`, description: 'Check its delivery date and installation.' })
      void navigate(`/orders/${order.id}`)
    } catch (err) {
      const problem = saveProblem(err, 'quotation')
      setErrors({ ...problem.fields, form: problem.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={approved ? 'Convert to order' : 'Customer said yes'}
      description={leadId !== null ? undefined : approved ? 'The items and prices are copied from this quotation.' : 'This makes the order with the items and prices of this quotation. It cannot be undone; the order can be cancelled.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {leadId !== null
            ? <Button variant="primary" icon={<UserCheck />} onClick={() => void navigate(convertLeadPath(leadId, q.id))}>Add customer details</Button>
            : <Button variant="primary" loading={busy} onClick={() => void save()}>Make order</Button>}
        </>
      }
    >
      <div className={styles.stack}>
        {leadId !== null && <Notice tone="warn">This quotation is still on a lead. Save the lead as a customer first; you then come straight back here to make the order.</Notice>}
        <KeyValueList
          rows={[
            { label: 'Quotation', value: docNo(q), mono: true },
            { label: q.customerId ? 'Customer' : 'Lead', value: q.partyName },
            { label: 'Total', value: formatINR(q.totals.grandTotal) },
          ]}
        />
        {leadId === null && q.status === 'Draft' && <Notice tone="info">The quotation was not sent from here. It is also recorded as sent.</Notice>}
        {q.status === 'Expired' && <Notice tone="warn">This quotation expired on {formatDate(q.validTill)}. The order keeps the old price.</Notice>}
        {q.shopDesign?.changed && (
          <Notice tone="warn">
            The design changed after this quotation.{' '}
            {q.shopDesign.revision === q.shopDesign.newestRevision
              ? 'The order uses the quotation as it was made. To use the change, cancel here and choose Update quotation.'
              : `The order uses Rev ${q.shopDesign.revision}, not Rev ${q.shopDesign.newestRevision}. To use Rev ${q.shopDesign.newestRevision}, cancel here and choose Update quotation.`}
          </Notice>
        )}
        {errors.form && !errors.giveFree && <Notice tone="bad">{errors.form}</Notice>}
        {leadId === null && (
          <>
            {free.length > 0 && (
              <Checkbox
                label={<>Give these free? <strong>{free.join(', ')}</strong></>}
                hint="No price was entered. To charge for them, cancel here and add the price to the quotation first."
                required
                aria-invalid={Boolean(errors.giveFree)}
                checked={giveFree}
                onChange={(e) => {
                  setGiveFree(e.target.checked)
                  setErrors({})
                }}
              />
            )}
            {errors.giveFree && <Notice tone="bad">{errors.giveFree}</Notice>}
            <Field label="Promised delivery date" required error={errors.promisedDate}>
              <Input type="date" min={todayIst()} value={promisedDate} onChange={(e) => setPromisedDate(e.target.value)} />
              <DateChips label="Quick delivery dates" choices={DELIVERY} onPick={setPromisedDate} />
            </Field>
            <Checkbox label="We fit it at the shop (installation)" hint={fittingCharged ? 'Ticked because the quotation has an installation charge.' : undefined} checked={installation} onChange={(e) => setInstallation(e.target.checked)} />
            <Field label="Notes" error={errors.notes}>
              <Textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </>
        )}
      </div>
    </Dialog>
  )
}
