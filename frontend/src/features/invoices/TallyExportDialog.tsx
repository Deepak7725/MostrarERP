import { useState } from 'react'
import { Button, Dialog, Field, Input, Notice } from '../../shared/ui'
import { downloadFile } from '../../shared/api/http'
import { SCREENS, usePermission } from '../auth/permissions'
import { todayIst } from '../crm/leadsApi'
import { saveProblem } from '../settings/saveProblem'
import styles from '../quotations/Quotations.module.css'
import { LABELS, monthStart, savedLedgers, STORE, tallyUrl, type Ledgers } from './tally'

/** Export for Tally (task 4.5): vouchers for invoices, receipts and credit notes of a date range, as a Tally XML file. */
export function TallyExportDialog({ onClose }: { onClose: () => void }) {
  const today = todayIst()
  const [from, setFrom] = useState(monthStart(today))
  const [to, setTo] = useState(today)
  const [ledgers, setLedgers] = useState(savedLedgers)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const receipts = usePermission(SCREENS.receipts)
  const creditNotes = usePermission(SCREENS.creditNotes)
  const missing = [!receipts && 'receipts', !creditNotes && 'credit notes'].filter(Boolean).join(' and ')

  const save = async () => {
    setBusy(true)
    setErrors({})
    try {
      await downloadFile(tallyUrl(from, to, ledgers))
      try {
        localStorage.setItem(STORE, JSON.stringify(ledgers))
      } catch {
        /* the names are just not remembered */
      }
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'file')
      setErrors({ ...problem.fields, ...(problem.message ? { form: problem.message } : {}) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Export for Tally"
      description="Sales vouchers for raised invoices, Receipt vouchers for receipts and Credit Note vouchers for credit notes."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>Download Tally file</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {errors.form && <Notice tone="bad">{errors.form}</Notice>}
        <Notice tone="info">
          Importing the same dates twice makes the vouchers twice in Tally. Import each period once. Ledger names must match your Tally.
          Refunds are never in the file, and anything cancelled after an export stays in Tally: tell your accountant.
        </Notice>
        {missing && <Notice tone="warn">{`${missing[0].toUpperCase()}${missing.slice(1)} are not in this file: you do not have access to them.`}</Notice>}
        <div className={styles.formGrid}>
          <Field label="From" required error={errors.from}>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To" required error={errors.to}>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          {(Object.keys(LABELS) as (keyof Ledgers)[]).map((key) => (
            <Field key={key} label={LABELS[key]} required error={errors[key]}>
              <Input maxLength={100} value={ledgers[key]} onChange={(e) => setLedgers({ ...ledgers, [key]: e.target.value })} />
            </Field>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
