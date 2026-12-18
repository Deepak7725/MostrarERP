import type { ComponentProps, ReactNode } from 'react'
import { Badge, Button, Card, CardBody, CardHeader, Dialog, Field, Notice, Select } from '../../shared/ui'
import type { HsnOption } from '../catalogue/productsApi'
import styles from './DesignLibrary.module.css'

// Small pieces shared by the Design library tabs (task D.1).

export function Swatch({ hex, large = false, label }: { hex: string | undefined; large?: boolean; label?: string }) {
  return (
    <span
      className={`${styles.swatch} ${large ? styles.swatchLarge : ''}`}
      // The colour is data from the palette, so it is set inline.
      style={hex ? { background: hex } : undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  )
}

export function StatusBadge({ active }: { active: boolean }) {
  return <Badge variant={active ? 'ok' : 'neutral'}>{active ? 'Active' : 'Off'}</Badge>
}

/** Card + header + table, shared by the list tabs. */
export function LibraryCard({ title, description, action, toolbar, children }: {
  title: string
  description: string
  action?: ReactNode
  toolbar?: ReactNode
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader title={title} description={description} actions={action} />
      <CardBody>
        <div className={styles.stack}>
          {toolbar}
          {children}
        </div>
      </CardBody>
    </Card>
  )
}

/** A save dialog with Cancel / Save and a problem line; the form inside handles its own fields. */
export function SaveDialog({ title, description, busy, problem, onSave, onClose, wide, children }: {
  title: string
  description?: string
  busy: boolean
  problem: string | null
  onSave: () => void
  onClose: () => void
  wide?: boolean
  children: ReactNode
}) {
  return (
    <Dialog
      open
      wide={wide}
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={onSave}>Save</Button>
        </>
      }
    >
      <form
        noValidate
        className={styles.stack}
        onSubmit={(ev) => {
          ev.preventDefault()
          onSave()
        }}
      >
        {problem && <Notice tone="bad">{problem}</Notice>}
        {children}
      </form>
    </Dialog>
  )
}

/** Task F.9: the HSN/SAC code that quotation lines made from a design bring, so the invoice needs none typed. */
export function HsnField({ codes, current, error, ...select }: { codes: HsnOption[]; current: number | null; error?: string } & ComponentProps<typeof Select>) {
  return (
    <Field label="HSN/SAC" hint="Optional; design quotations and invoices take it from here." error={error}>
      <Select {...select}>
        <option value="">None</option>
        {codes.filter((h) => h.isActive || h.id === current).map((h) => <option key={h.id} value={h.id}>{`${h.code} ${h.description}`}</option>)}
      </Select>
    </Field>
  )
}
