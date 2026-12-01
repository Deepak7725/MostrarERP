import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { UserCheck } from 'lucide-react'
import { Button, Checkbox, Dialog, Field, Input, Notice, Textarea, useToast } from '../../shared/ui'
import { addDays } from '../quotations/quotationSchema'
import { todayIst } from '../crm/leadsApi'
import { saveProblem } from '../settings/saveProblem'
import { QUOTATIONS_KEY, quotationKey } from '../quotations/quotationsApi'
import styles from '../quotations/Quotations.module.css'
import { convertToOrder, ORDERS_KEY } from './ordersApi'

/**
 * Convert to order (task 2.2), opened from an Approved quotation. Asks only for what the quotation does not have: the
 * promised delivery date, installation yes/no and a note. The lines, totals and advance are copied and worked out by the server.
 * A quotation still on a lead needs the lead turned into a customer first: the dialog offers that step (live walk-through, 1 Dec 2026).
 */
export function ConvertToOrderDialog({ quotationId, quotationVersion, leadId = null, onClose }: {
  quotationId: number
  quotationVersion: number
  leadId?: number | null
  onClose: () => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [promisedDate, setPromisedDate] = useState(addDays(todayIst(), 30))
  const [installation, setInstallation] = useState(false)
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      const order = await convertToOrder(quotationId, { promisedDate, installationRequired: installation, notes: notes.trim() || null, version: quotationVersion })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
        queryClient.invalidateQueries({ queryKey: QUOTATIONS_KEY }),
        queryClient.invalidateQueries({ queryKey: quotationKey(quotationId) }),
      ])
      toast({ tone: 'success', title: `Order ${order.number} made` })
      void navigate(`/orders/${order.id}`)
    } catch (err) {
      const problem = saveProblem(err, 'quotation')
      setErrors({ ...problem.fields, ...(problem.message ? { form: problem.message } : {}) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Convert to order"
      description="The lines and totals are copied from this quotation. The advance is worked out from Settings."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {leadId !== null
            ? <Button variant="primary" icon={<UserCheck />} onClick={() => void navigate(`/leads/${leadId}/convert`)}>Convert lead to customer</Button>
            : <Button variant="primary" loading={busy} onClick={() => void save()}>Make order</Button>}
        </>
      }
    >
      <div className={styles.stack}>
        {leadId !== null && <Notice tone="warn">This quotation is still on a lead. Turn the lead into a customer first, then come back to make the order.</Notice>}
        {errors.form && <Notice tone="bad">{errors.form}</Notice>}
        {leadId === null && (
          <>
            <Field label="Promised delivery date" required error={errors.promisedDate}>
              <Input type="date" min={todayIst()} value={promisedDate} onChange={(e) => setPromisedDate(e.target.value)} />
            </Field>
            <Checkbox label="Installation required" checked={installation} onChange={(e) => setInstallation(e.target.checked)} />
            <Field label="Notes" error={errors.notes}>
              <Textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </>
        )}
      </div>
    </Dialog>
  )
}
