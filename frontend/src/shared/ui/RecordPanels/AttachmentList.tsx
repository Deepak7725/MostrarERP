import { useRef, useState, type DragEvent } from 'react'
import { Download, FileText, Image, Paperclip, Trash2, Upload } from 'lucide-react'
import { Button } from '../Button/Button'
import { Dialog } from '../Dialog/Dialog'
import { Skeleton, State } from '../State/State'
import { cx } from '../../lib/cx'
import { formatDateTime, formatFileSize } from '../../lib/format'
import styles from './RecordPanels.module.css'

export interface AttachmentItem {
  id: number
  fileName: string
  contentType: string
  sizeBytes: number
  uploadedAtUtc: string
  uploadedBy: string
  canDelete: boolean
}

/**
 * Spec §0 "Detail pages": Attachments. Photos (JPG, PNG, WebP) and PDF, up to the size set in Settings → Workflow
 * (decided 19 Nov 2026: 10 MB). Files are checked here for a quick answer; the server checks again.
 * Remove = uploader or anyone who can edit the record; the file is hidden, never erased.
 */
export function AttachmentList({
  items,
  canUpload,
  maxSizeMb,
  allowedTypes,
  hrefOf,
  onUpload,
  onDownload,
  onDelete,
  loading = false,
  error,
  emptyTitle = 'No files yet',
  emptyHint = 'Add drawings, photos or the customer’s PDFs.',
}: {
  items: AttachmentItem[]
  canUpload: boolean
  maxSizeMb: number
  /** Extensions, for example [".jpg", ".pdf"]. */
  allowedTypes: string[]
  /** Address that opens the file in a new tab. */
  hrefOf: (item: AttachmentItem) => string
  onUpload?: (file: File) => Promise<void>
  onDownload?: (item: AttachmentItem) => Promise<void>
  onDelete?: (item: AttachmentItem) => Promise<void>
  loading?: boolean
  error?: string
  emptyTitle?: string
  emptyHint?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [removing, setRemoving] = useState<AttachmentItem | null>(null)
  const [busy, setBusy] = useState(false)

  const upload = async (files: File[]) => {
    if (!onUpload) return
    const errors: string[] = []
    for (const file of files) {
      const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : ''
      if (!allowedTypes.includes(ext)) {
        errors.push(`${file.name}: only photos (JPG, PNG, WebP) and PDF files can be attached.`)
        continue
      }
      // A photo is made smaller on its way (recordsApi), so only the server can say it is still too big.
      if (ext === '.pdf' && file.size > maxSizeMb * 1024 * 1024) {
        errors.push(`${file.name} is ${formatFileSize(file.size)}. The largest allowed is ${maxSizeMb} MB.`)
        continue
      }
      setUploading(file.name)
      try {
        await onUpload(file)
      } catch (e) {
        errors.push(`${file.name}: ${e instanceof Error ? e.message : 'could not be uploaded.'}`)
      }
    }
    setUploading(null)
    setProblems(errors)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (canUpload) void upload([...e.dataTransfer.files])
  }

  const remove = async () => {
    if (!removing || !onDelete) return
    setBusy(true)
    try {
      await onDelete(removing)
    } catch (e) {
      setProblems([e instanceof Error ? e.message : 'Could not remove the file.'])
    } finally {
      setBusy(false)
      setRemoving(null)
    }
  }

  return (
    <div className={styles.panel}>
      {canUpload && onUpload && (
        <div
          className={cx(styles.drop, dragging && styles.dropActive)}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <Upload size={20} aria-hidden="true" className={styles.dropIcon} />
          <div className={styles.dropText}>
            <p className={styles.dropTitle}>{uploading ? `Uploading ${uploading}…` : 'Drop files here'}</p>
            <p className={styles.hint}>Photos (JPG, PNG, WebP) or PDF, up to {maxSizeMb} MB each.</p>
          </div>
          <Button size="sm" variant="secondary" loading={uploading !== null} onClick={() => input.current?.click()}>
            Choose files
          </Button>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept={allowedTypes.join(',')}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              void upload(files)
            }}
          />
        </div>
      )}
      {problems.length > 0 && (
        <ul className={styles.problems} role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {loading ? (
        <div className={styles.skeletons}>
          <Skeleton height="2.5rem" />
          <Skeleton height="2.5rem" />
        </div>
      ) : error ? (
        <State kind="error" title="Could not load the files" description={error} />
      ) : items.length === 0 ? (
        <State icon={<Paperclip />} title={emptyTitle} description={canUpload ? emptyHint : undefined} />
      ) : (
        <ul className={styles.files}>
          {items.map((f) => (
            <li key={f.id} className={styles.file}>
              <span className={styles.fileIcon} aria-hidden="true">
                {f.contentType.startsWith('image/') ? <Image size={18} /> : <FileText size={18} />}
              </span>
              <div className={styles.fileBody}>
                <a href={hrefOf(f)} target="_blank" rel="noopener noreferrer" className={styles.fileName}>
                  {f.fileName}
                </a>
                <p className={styles.eventMeta}>
                  {formatFileSize(f.sizeBytes)} · {f.uploadedBy} · {formatDateTime(f.uploadedAtUtc)}
                </p>
              </div>
              <span className={styles.fileActions}>
                {onDownload && (
                  <Button size="sm" variant="ghost" iconOnly icon={<Download />} aria-label={`Download ${f.fileName}`} onClick={() => void onDownload(f)} />
                )}
                {f.canDelete && onDelete && (
                  <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Remove ${f.fileName}`} onClick={() => setRemoving(f)} />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {removing && onDelete && (
        <Dialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          title="Remove this file?"
          description={`${removing.fileName} will no longer show here. The audit log keeps a record.`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>
                Keep it
              </Button>
              <Button variant="danger" loading={busy} onClick={() => void remove()}>
                Remove file
              </Button>
            </>
          }
        />
      )}
    </div>
  )
}
