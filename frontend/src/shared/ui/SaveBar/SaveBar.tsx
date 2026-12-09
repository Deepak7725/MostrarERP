import { useEffect, type ReactNode } from 'react'
import { useBlocker } from 'react-router'
import { Button } from '../Button/Button'
import { Dialog } from '../Dialog/Dialog'
import { cx } from '../../lib/cx'
import styles from './SaveBar.module.css'

/**
 * Design §5.3 long forms: a bar stuck to the bottom of the page with Save (primary) and Cancel (ghost).
 * Put it as the last child of the form; Save submits the form. "Unsaved changes" shows while the form is dirty.
 */
export function SaveBar({
  dirty,
  saving = false,
  onCancel,
  saveLabel = 'Save',
  cancelLabel = 'Cancel',
  note,
  summary,
  compact = false,
}: {
  dirty: boolean
  saving?: boolean
  onCancel?: () => void
  saveLabel?: string
  cancelLabel?: string
  /** Replaces the "Unsaved changes" text (for example an error summary). */
  note?: ReactNode
  /** Stays in view beside the buttons while the form scrolls (for example the grand total). */
  summary?: ReactNode
  /** Full-screen editors: a slimmer bar from 900 px. */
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
        <Button type="submit" variant="primary" loading={saving} disabled={!dirty}>
          {saveLabel}
        </Button>
      </div>
    </div>
  )
}

/**
 * Design §5.3 "Unsaved changes warn before leaving the page": asks before moving to another page in the app, and
 * lets the browser ask before closing the tab or reloading. Render it once inside a form page.
 */
export function LeaveGuard({ when }: { when: boolean }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => when && currentLocation.pathname !== nextLocation.pathname)

  useEffect(() => {
    if (!when) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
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
          <Button variant="danger" onClick={() => blocker.proceed()}>
            Leave without saving
          </Button>
        </>
      }
    />
  )
}
