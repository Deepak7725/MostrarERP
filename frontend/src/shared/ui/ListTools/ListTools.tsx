import { useState, type ReactNode, type Ref } from 'react'
import { DropdownMenu } from 'radix-ui'
import { Check, Columns3, Download, Ellipsis } from 'lucide-react'
import { cx } from '../../lib/cx'
import { Button } from '../Button/Button'
import { useToast } from '../Toast/toastContext'
import type { Column } from '../Table/DataTable'
import { phoneRole } from '../Table/phoneRole'
import styles from './ListTools.module.css'

/**
 * Design §4 Table "column visibility": a "Columns" button with a tick list. Columns marked `hideable: false`
 * (the name, actions) are always shown and not listed. At least one listed column stays on.
 */
export function ColumnChooser<T>({
  columns,
  hidden,
  onChange,
}: {
  columns: readonly Column<T>[]
  hidden: readonly string[]
  onChange: (hidden: string[]) => void
}) {
  const choosable = columns.filter((c) => c.hideable !== false)
  const shown = choosable.filter((c) => !hidden.includes(c.id))
  const toggle = (id: string) =>
    onChange(hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden.filter((h) => choosable.some((c) => c.id === h)), id])

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button size="sm" variant="secondary" icon={<Columns3 />}>
          Columns{hidden.length > 0 && <span className={styles.count}> ({shown.length}/{choosable.length})</span>}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.menu} align="end" sideOffset={6} collisionPadding={16}>
          <DropdownMenu.Label className={styles.label}>Show columns</DropdownMenu.Label>
          {choosable.map((c) => {
            const on = !hidden.includes(c.id)
            return (
              <DropdownMenu.CheckboxItem
                key={c.id}
                className={cx(styles.item, phoneRole(c) === 'hidden' && styles.notOnPhone)}
                checked={on}
                disabled={on && shown.length === 1}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={() => toggle(c.id)}
              >
                <span className={styles.box} aria-hidden="true">
                  <DropdownMenu.ItemIndicator>
                    <Check size={12} />
                  </DropdownMenu.ItemIndicator>
                </span>
                {c.header}
              </DropdownMenu.CheckboxItem>
            )
          })}
          {hidden.length > 0 && (
            <>
              <DropdownMenu.Separator className={styles.separator} />
              <DropdownMenu.Item className={styles.item} onSelect={() => onChange([])}>
                Show all
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/**
 * "Export" button (spec §0 "Lists"): runs the download and shows a toast if the server refuses (for example more
 * than 10,000 rows). The file holds every row that matches the search and filters, with the columns on screen.
 */
export function ExportButton({ onExport, label = 'Export' }: { onExport: () => Promise<void>; label?: string }) {
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={<Download />}
      loading={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await onExport()
        } catch (e) {
          toast({ tone: 'error', title: 'Could not export', description: e instanceof Error ? e.message : undefined })
        } finally {
          setBusy(false)
        }
      }}
    >
      {label}
    </Button>
  )
}

export interface MoreItem {
  label: string
  icon?: ReactNode
  onSelect: () => void
  disabled?: boolean
}

/**
 * "More" menu of a page header (design §5.2): the rarely used actions (Hold, Cancel, Delete). Items the person may not use are `false`; no items, no button.
 * `row`: the name of a list row; the button is then only the three dots, so the row's actions always fit.
 */
export function MoreMenu({ items, loading, row, ref }: { row?: string; items: (MoreItem | false | null | undefined)[]; /** An item's work is under way (the menu itself has closed). */ loading?: boolean; ref?: Ref<HTMLButtonElement> }) {
  const shown = items.filter((i) => !!i)
  if (shown.length === 0) return null
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        {row
          ? <Button ref={ref} variant="ghost" size="sm" iconOnly icon={<Ellipsis />} loading={loading} aria-label={`More for ${row}`} />
          : <Button ref={ref} variant="secondary" icon={<Ellipsis />} loading={loading}>More</Button>}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.menu} align="end" sideOffset={6} collisionPadding={16}>
          {shown.map((i) => (
            <DropdownMenu.Item key={i.label} className={`${styles.item} ${styles.action}`} disabled={i.disabled} onSelect={i.onSelect}>
              {i.icon}
              {i.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
