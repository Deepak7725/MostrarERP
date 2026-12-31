import { useState, type RefObject } from 'react'
import { Button, Dialog, useToast } from '../../shared/ui'
import { useLengthUnit } from '../../shared/length/lengthUnit'
import { downloadDesignSheet, type DesignSheet } from './siteDesignsApi'
import styles from './SiteDesigns.module.css'

const SHEETS: { sheet: DesignSheet; label: string; text: string }[] = [
  { sheet: 'WallElevation', label: 'Wall elevation', text: 'A3. Each wall with unit widths, pillars, heights, section names and the entrance.' },
  { sheet: 'PropLayout', label: 'Prop layout', text: 'A3. Floor plan, each unit with its props and counts, and the product key.' },
  { sheet: 'DesignSheet', label: 'Design sheet', text: "A4, for the customer. Snapshots, floor plan and prop totals. No prices." },
]
/** Task K.2: a counter stands alone, so there is no wall and no floor plan. */
const COUNTER_SHEETS: typeof SHEETS = [
  { sheet: 'WallElevation', label: 'Front view', text: 'A3. The counter from the front with its sizes.' },
  { sheet: 'PropLayout', label: 'Prop layout', text: 'A3. The counter with its props and counts, and the product key.' },
  { sheet: 'DesignSheet', label: 'Design sheet', text: 'A4, for the customer. Snapshots and prop totals. No prices.' },
]

/** The Print box of a shop design (task D.8): each sheet downloads as a PDF of this revision. */
export function PrintSheets({ id, isCounter = false, onClose, returnTo }: { id: number; isCounter?: boolean; onClose: () => void; returnTo: RefObject<HTMLElement | null> }) {
  const [busy, setBusy] = useState<DesignSheet | null>(null)
  const toast = useToast()
  const unit = useLengthUnit()

  const print = async (sheet: DesignSheet) => {
    setBusy(sheet)
    try {
      await downloadDesignSheet(id, sheet, unit)
    } catch {
      toast({ tone: 'error', title: 'Could not make the PDF. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog
      open
      returnTo={returnTo}
      onOpenChange={(open) => !open && onClose()}
      title="Print"
      description={`Sheets of this revision, made from the design as it is now. Sizes print in ${unit} (change it on the design page).`}
    >
      <ul className={styles.sheetList}>
        {(isCounter ? COUNTER_SHEETS : SHEETS).map((s) => (
          <li key={s.sheet} className={styles.sheetRow}>
            <Button variant="secondary" loading={busy === s.sheet} disabled={busy !== null && busy !== s.sheet} onClick={() => void print(s.sheet)}>
              {s.label}
            </Button>
            <span className={styles.sheetText}>{s.text}</span>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
