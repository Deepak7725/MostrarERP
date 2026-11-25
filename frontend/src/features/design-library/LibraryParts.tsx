import type { ReactNode } from 'react'
import { Badge, Button, Card, CardBody, CardHeader, Dialog, Notice } from '../../shared/ui'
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
