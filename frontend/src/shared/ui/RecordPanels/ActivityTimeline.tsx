import { useState, type ReactNode } from 'react'
import { ArrowRightLeft, MessageSquare, Paperclip, Phone, Trash2 } from 'lucide-react'
import { Button } from '../Button/Button'
import { Select, Textarea } from '../Field/inputs'
import { Skeleton, State } from '../State/State'
import { formatDateTime } from '../../lib/format'
import styles from './RecordPanels.module.css'

export type ActivityKind = 'Note' | 'Call' | 'StatusChange' | 'FileAdded' | 'FileRemoved'

export interface ActivityItem {
  id: number
  kind: ActivityKind
  text: string
  atUtc: string
  by: string
}

const KINDS: Record<ActivityKind, { icon: ReactNode; label: string }> = {
  Note: { icon: <MessageSquare size={14} />, label: 'Note' },
  Call: { icon: <Phone size={14} />, label: 'Call' },
  StatusChange: { icon: <ArrowRightLeft size={14} />, label: 'Status' },
  FileAdded: { icon: <Paperclip size={14} />, label: 'File added' },
  FileRemoved: { icon: <Trash2 size={14} />, label: 'File removed' },
}

const MAX_TEXT = 2000

/**
 * Spec §0 "Detail pages": the Activity timeline (notes, calls, status changes, files), newest first.
 * Notes are fixed once saved (decided 19 Nov 2026): a mistake is corrected with a new note.
 */
export function ActivityTimeline({
  items,
  total,
  canAdd,
  onAdd,
  onMore,
  loading = false,
  error,
}: {
  items: ActivityItem[]
  total: number
  canAdd: boolean
  onAdd?: (kind: 'Note' | 'Call', text: string) => Promise<void>
  onMore?: () => void
  loading?: boolean
  error?: ReactNode
}) {
  const [kind, setKind] = useState<'Note' | 'Call'>('Note')
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const add = async () => {
    if (!onAdd || !text.trim()) return
    setSaving(true)
    setProblem(null)
    try {
      await onAdd(kind, text.trim())
      setText('')
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not save the note.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.panel}>
      {canAdd && onAdd && (
        <form
          className={styles.addNote}
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <div className={styles.addRow}>
            <div className={styles.kindSelect}>
              <Select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as 'Note' | 'Call')}>
                <option value="Note">Note</option>
                <option value="Call">Call</option>
              </Select>
            </div>
            <Textarea
              aria-label={kind === 'Call' ? 'What was said on the call' : 'Note'}
              placeholder={kind === 'Call' ? 'Who you spoke to and what was agreed' : 'Write a note'}
              rows={2}
              maxLength={MAX_TEXT}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className={styles.noteText}
            />
          </div>
          <div className={styles.addFoot}>
            <span className={styles.hint}>
              {problem ? <span className={styles.error}>{problem}</span> : 'Saved notes cannot be changed. Add a new note to correct one.'}
            </span>
            <Button type="submit" size="sm" variant="primary" loading={saving} disabled={!text.trim()}>
              Add {kind === 'Call' ? 'call' : 'note'}
            </Button>
          </div>
        </form>
      )}
      {loading ? (
        <div className={styles.skeletons}>
          <Skeleton height="2.5rem" />
          <Skeleton height="2.5rem" />
        </div>
      ) : error ? (
        <State kind="error" title="Could not load the activity" description={error} />
      ) : items.length === 0 ? (
        <State icon={<MessageSquare />} title="No activity yet" description={canAdd ? 'Notes, calls, status changes and files appear here.' : undefined} />
      ) : (
        <ol className={styles.timeline}>
          {items.map((a) => (
            <li key={a.id} className={styles.event}>
              <span className={styles.eventIcon} aria-hidden="true">
                {KINDS[a.kind].icon}
              </span>
              <div className={styles.eventBody}>
                <p className={styles.eventMeta}>
                  <span className={styles.eventKind}>{KINDS[a.kind].label}</span> · {a.by} · <time dateTime={a.atUtc}>{formatDateTime(a.atUtc)}</time>
                </p>
                <p className={styles.eventText}>{a.text}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {!loading && items.length < total && onMore && (
        <Button size="sm" variant="ghost" onClick={onMore} className={styles.more}>
          Show more ({total - items.length})
        </Button>
      )}
    </div>
  )
}
