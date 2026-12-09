import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Scale } from 'lucide-react'
import { Button, ChoiceChips, Dialog, Field, Input, Notice, Textarea, useToast } from '../../shared/ui'
import { formatNumber } from '../../shared/lib/format'
import { saveProblem } from '../settings/saveProblem'
import moveStyles from '../job-cards/JobMoves.module.css'
import { adjustStock, MATERIALS_KEY, type Material } from './materialsApi'

/** Stock adjustment (task 3.4): Owner only, a reason is required. Added stock comes in at the average cost unless a rate is typed. */
export function AdjustStock({ material: m }: { material: Material }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" icon={<Scale />} onClick={() => setOpen(true)}>Adjust stock</Button>
      {open && <AdjustDialog material={m} onClose={() => setOpen(false)} />}
    </>
  )
}

function AdjustDialog({ material: m, onClose }: { material: Material; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [way, setWay] = useState<'add' | 'remove'>('remove')
  const [quantity, setQuantity] = useState('')
  const [rate, setRate] = useState('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    const found: Record<string, string> = {}
    const q = Number(quantity)
    if (!quantity.trim() || !Number.isFinite(q) || q <= 0) found.quantity = 'Enter a quantity above 0.'
    else if (Math.round(q * 1000) !== q * 1000) found.quantity = 'Use at most three decimals.'
    const r = Number(rate)
    if (way === 'add' && rate.trim() && (!Number.isFinite(r) || r < 0)) found.rate = 'Enter a rate of 0 or more.'
    if (!reason.trim()) found.reason = 'Enter the reason.'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    setProblem(null)
    try {
      await adjustStock(m.id, way === 'add' ? q : -q, way === 'add' && rate.trim() ? r : null, reason.trim())
      await queryClient.invalidateQueries({ queryKey: MATERIALS_KEY })
      toast({ tone: 'success', title: `Stock of ${m.code} adjusted` })
      onClose()
    } catch (err) {
      const p = saveProblem(err, 'material')
      setErrors(p.fields)
      setProblem(p.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Adjust stock of ${m.code}`}
      description={`Now ${formatNumber(m.stockOnHand)} ${m.unit} in stock.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>Save adjustment</Button>
        </>
      }
    >
      <div className={moveStyles.form}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <ChoiceChips aria-label="Add or remove" value={way} onChange={setWay} options={[{ value: 'remove', label: 'Remove stock' }, { value: 'add', label: 'Add stock' }]} />
        <Field label={`Quantity (${m.unit})`} required error={errors.quantity}>
          <Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </Field>
        {way === 'add' && m.averageCost !== undefined && (
          <Field label="Rate per unit" error={errors.rate} hint="Leave empty to use the average cost.">
            <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
          </Field>
        )}
        <Field label="Reason" required error={errors.reason}>
          <Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  )
}
