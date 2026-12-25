import { apiFetch, apiUrl, downloadFile } from '../api/http'
import { shrink } from '../lib/shrinkPhoto'
import type { ActivityItem, AttachmentItem, TypedActivityKind } from '../ui'

/**
 * Attachments and Activity of any main record (spec §0 "Detail pages", task 1.1). `type` is the record type key
 * the module registered on the server ("lead", "quotation"…). Rights come from that record's screen.
 */
export interface AttachmentList {
  items: AttachmentItem[]
  canUpload: boolean
  maxSizeMb: number
  allowedTypes: string[]
}

export interface ActivityPage {
  items: ActivityItem[]
  total: number
  canAdd: boolean
}

export const recordKey = (type: string, id: number) => ['records', type, id] as const

const base = (type: string, id: number) => `/api/records/${encodeURIComponent(type)}/${id}`

export const getAttachments = (type: string, id: number, signal?: AbortSignal) =>
  apiFetch<AttachmentList>(`${base(type, id)}/attachments`, { signal })

/** The longest side of a photo as it is sent, in pixels (task H.6): phone photos of 3 to 8 MB become about 1 MB or less. */
const PHOTO_MAX_SIDE = 2000

/** Logos, drawings and design snapshots are PNGs: they keep their sharp lines and clear background unless the file is really big. */
const PNG_KEEP_BYTES = 5 * 1024 * 1024

export async function uploadAttachment(type: string, id: number, file: File) {
  const form = new FormData()
  const keep = file.type === 'image/png' && file.size <= PNG_KEEP_BYTES
  form.append('file', keep ? file : await shrink(file, PHOTO_MAX_SIDE))
  return apiFetch<AttachmentItem>(`${base(type, id)}/attachments`, { body: form })
}

/** Opens in a new tab (images and PDFs show in the browser). */
export const attachmentUrl = (attachmentId: number) => apiUrl(`/api/attachments/${attachmentId}/content`)

export const downloadAttachment = (attachmentId: number) => downloadFile(`${attachmentUrl(attachmentId)}?download=true`)

export const deleteAttachment = (attachmentId: number) => apiFetch<void>(`/api/attachments/${attachmentId}`, { method: 'DELETE' })

export const getActivity = (type: string, id: number, take: number, signal?: AbortSignal) =>
  apiFetch<ActivityPage>(`${base(type, id)}/activity?take=${take}`, { signal })

export const addActivity = (type: string, id: number, kind: TypedActivityKind, text: string) =>
  apiFetch<ActivityItem>(`${base(type, id)}/activity`, { body: { kind, text } })
