import { useEffect, type ReactNode } from 'react'
import { useBlocker } from 'react-router'
import { Button } from '../Button/Button'
import { Dialog } from '../Dialog/Dialog'
import { cx } from '../../lib/cx'
import { hasUnsavedWork, holdUnsavedWork } from '../../lib/unsavedWork'
import styles from './SaveBar.module.css'

/**
 * Design §5.3 long forms: a bar stuck to the bottom of the page with Save (primary) and Cancel (ghost).
 * Put it as the last child of the form; Save submits the form. "Unsaved changes" shows while the form is dirty.
 */
export function SaveBar({
  dirty,
  canSave = dirty,
  saving = false,
  onCancel,
  saveLabel = 'Save',
  cancelLabel = 'Cancel',
  note,
  summary,
  compact = false,
}: {
  dirty: boolean
  /** Save works before anything is typed: a new record, already filled in as far as the app knows. */
  canSave?: boolean
  saving?: boolean
  onCancel?: () => void
  saveLabel?: string
  cancelLabel?: string
  /** Replaces the "Unsaved changes" text (for example an error summary). */
  note?: ReactNode
  /** Stays in view beside the buttons while the form scrolls (for example the grand total). */
  summary?: ReactNode
  /** Full-screen editors: a slimmer bar from 900 px, and one row on phones. */
  compact?: boolean
}) {
  return (
    <div className={cx(styles.bar, compact && styles.compact)} role="region" aria-label="Save">
      <p className={styles.note} aria-live="polite">
        {note ?? (dirty ? 'Unsaved changes' : 'No changes yet')}
      </p>
      {summary && <div className={styles.summary}>{summary}</div>}
      <div className={styles.actions}>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
            {cancelLabel}
          </Button>
        )}
        <Button type="submit" variant="primary" loading={saving} disabled={!canSave}>
          {saveLabel}
        </Button>
      </div>
    </div>
  )
}

/**
 * Design §5.3 "Unsaved changes warn before leaving the page": asks before moving to another page in the app, and
 * lets the browser ask before closing the tab or reloading. Render it once inside a form page. `onLeave` runs when the person
 * chooses to leave without saving.
 */
export function LeaveGuard({ when, onLeave }: { when: boolean; onLeave?: () => void }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => when && hasUnsavedWork() && currentLocation.pathname !== nextLocation.pathname
    && !(nextLocation.state as { samePage?: boolean } | null)?.samePage) // the same editor stays on screen, only its address changes (task F.32)

  useEffect(() => {
    if (!when) return
    const release = holdUnsavedWork()
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => {
      release()
      window.removeEventListener('beforeunload', warn)
    }
  }, [when])

  if (blocker.state !== 'blocked') return null
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && blocker.reset()}
      title="Leave without saving?"
      description="Your changes on this page will be lost."
      footer={
        <>
          <Button variant="ghost" onClick={() => blocker.reset()}>
            Stay on this page
          </Button>
          <Button variant="danger" onClick={() => { onLeave?.(); blocker.proceed() }}>
            Leave without saving
          </Button>
        </>
      }
    />
  )
}
