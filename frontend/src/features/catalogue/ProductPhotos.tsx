import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Image, Star, Trash2, Upload } from 'lucide-react'
import { Badge, Button, Dialog, Skeleton, State } from '../../shared/ui'
import { formatFileSize } from '../../shared/lib/format'
import { attachmentUrl, deleteAttachment, getAttachments, recordKey, uploadAttachment } from '../../shared/records/recordsApi'
import { fitWithin } from './productSchema'
import { PRODUCTS_KEY, setMainPhoto } from './productsApi'
import styles from './Catalogue.module.css'

const PHOTO_TYPES = ['.jpg', '.jpeg', '.png', '.webp']
const MAX_SIDE = 1600

/**
 * The photos of a product (decided 26 Nov 2026): the product's attachments that are pictures, shown as a gallery.
 * One is the main photo (shown on the grid); until another is chosen it is the oldest. Big photos are shrunk in the
 * browser before they are sent, so the grid stays quick.
 */
export function ProductPhotos({ productId, mainPhotoId, canEdit }: { productId: number; mainPhotoId: number | null; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [removing, setRemoving] = useState<{ id: number; fileName: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const { data, isPending, isError, error } = useQuery({
    queryKey: [...recordKey('product', productId), 'attachments'],
    queryFn: ({ signal }) => getAttachments('product', productId, signal),
  })
  const photos = (data?.items ?? []).filter((f) => f.contentType.startsWith('image/')).sort((a, b) => a.id - b.id)
  const main = photos.find((p) => p.id === mainPhotoId)?.id ?? photos[0]?.id

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: recordKey('product', productId) }),
      queryClient.invalidateQueries({ queryKey: PRODUCTS_KEY }),
    ])
  }

  async function upload(files: File[]) {
    const errors: string[] = []
    const maxMb = data?.maxSizeMb ?? 10
    for (const original of files) {
      const ext = original.name.includes('.') ? original.name.slice(original.name.lastIndexOf('.')).toLowerCase() : ''
      if (!PHOTO_TYPES.includes(ext)) {
        errors.push(`${original.name}: only photos (JPG, PNG, WebP) can be added here.`)
        continue
      }
      setUploading(original.name)
      try {
        const file = await shrink(original)
        if (file.size > maxMb * 1024 * 1024) {
          errors.push(`${original.name} is ${formatFileSize(file.size)}. The largest allowed is ${maxMb} MB.`)
          continue
        }
        await uploadAttachment('product', productId, file)
      } catch (e) {
        errors.push(`${original.name}: ${e instanceof Error ? e.message : 'could not be uploaded.'}`)
      }
    }
    setUploading(null)
    setProblems(errors)
    await refresh()
  }

  async function makeMain(id: number) {
    setProblems([])
    try {
      await setMainPhoto(productId, id)
      await refresh()
    } catch (e) {
      setProblems([e instanceof Error ? e.message : 'Could not change the main photo.'])
    }
  }

  async function remove() {
    if (!removing) return
    setBusy(true)
    try {
      await deleteAttachment(removing.id)
      await refresh()
    } catch (e) {
      setProblems([e instanceof Error ? e.message : 'Could not remove the photo.'])
    } finally {
      setBusy(false)
      setRemoving(null)
    }
  }

  return (
    <div className={styles.photos}>
      {data?.canUpload && canEdit && (
        <div className={styles.drop}>
          <Upload size={20} aria-hidden="true" />
          <div className={styles.dropText}>
            <p>{uploading ? `Adding ${uploading}…` : 'Add photos'}</p>
            <span className={styles.meta}>JPG, PNG or WebP. Big photos are made smaller for you.</span>
          </div>
          <Button size="sm" variant="secondary" loading={uploading !== null} onClick={() => input.current?.click()}>Choose photos</Button>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept={PHOTO_TYPES.join(',')}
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
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      {isPending ? (
        <Skeleton height="8rem" />
      ) : isError ? (
        <State kind="error" title="Could not load the photos" description={error.message} />
      ) : photos.length === 0 ? (
        <State icon={<Image />} title="No photos yet" description={canEdit ? 'Add a photo so the product shows on the list and on quotations.' : undefined} />
      ) : (
        <ul className={styles.photoGrid}>
          {photos.map((f) => (
            <li key={f.id} className={styles.photo}>
              <a className={styles.thumb} href={attachmentUrl(f.id)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.fileName}`}>
                <img src={attachmentUrl(f.id)} alt={f.fileName} loading="lazy" />
              </a>
              <span className={styles.photoName}>{f.fileName}</span>
              <span className={styles.photoActions}>
                {f.id === main ? (
                  <Badge variant="gold">Main photo</Badge>
                ) : (
                  canEdit && <Button size="sm" variant="ghost" icon={<Star />} onClick={() => void makeMain(f.id)}>Make main</Button>
                )}
                {f.canDelete && (
                  <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Remove ${f.fileName}`} onClick={() => setRemoving(f)} />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <Dialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          title="Remove this photo?"
          description={`${removing.fileName} will no longer show here. The audit log keeps a record.`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>Keep it</Button>
              <Button variant="danger" loading={busy} onClick={() => void remove()}>Remove photo</Button>
            </>
          }
        />
      )}
    </div>
  )
}

/**
 * Shrinks a photo whose longest side is over 1600 px to a JPEG (quality 85, white background). Smaller photos and anything the browser
 * cannot draw are sent as they are. shortcut: done in the browser, no server thumbnails; revisit with website publish (1.13).
 */
async function shrink(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_SIDE)
    if (width === bitmap.width) {
      bitmap.close()
      return file
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return file
    // PNGs with a see-through background would turn black as JPEG, so paint white first.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  }
}
