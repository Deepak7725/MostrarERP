import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ActivityTimeline, AttachmentList } from '../ui'
import {
  addActivity, attachmentUrl, deleteAttachment, downloadAttachment, getActivity, getAttachments, recordKey, uploadAttachment,
} from './recordsApi'

const PAGE = 20

/**
 * The Activity tab of a detail page, wired to the API. Use inside the record's Tabs:
 * `<RecordActivity type="lead" id={lead.id} />`. Adding a note needs Edit on the record's screen.
 */
export function RecordActivity({ type, id }: { type: string; id: number }) {
  const [take, setTake] = useState(PAGE)
  const queryClient = useQueryClient()
  const { data, isPending, isLoadingError: isError, error } = useQuery({
    queryKey: [...recordKey(type, id), 'activity', take],
    queryFn: ({ signal }) => getActivity(type, id, take, signal),
    placeholderData: (previous) => previous,
  })
  return (
    <ActivityTimeline
      items={data?.items ?? []}
      total={data?.total ?? 0}
      canAdd={data?.canAdd ?? false}
      loading={isPending}
      error={isError ? error.message : undefined}
      onMore={() => setTake((t) => t + PAGE)}
      onAdd={async (kind, text) => {
        await addActivity(type, id, kind, text)
        await queryClient.invalidateQueries({ queryKey: [...recordKey(type, id), 'activity'] })
      }}
    />
  )
}

/**
 * The Attachments tab of a detail page, wired to the API: `<RecordAttachments type="lead" id={lead.id} />`.
 * Uploading also adds a line to the record's Activity.
 */
export function RecordAttachments({ type, id }: { type: string; id: number }) {
  const queryClient = useQueryClient()
  const { data, isPending, isLoadingError: isError, error } = useQuery({
    queryKey: [...recordKey(type, id), 'attachments'],
    queryFn: ({ signal }) => getAttachments(type, id, signal),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: recordKey(type, id) })
  return (
    <AttachmentList
      items={data?.items ?? []}
      canUpload={data?.canUpload ?? false}
      maxSizeMb={data?.maxSizeMb ?? 10}
      allowedTypes={data?.allowedTypes ?? []}
      loading={isPending}
      error={isError ? error.message : undefined}
      hrefOf={(f) => attachmentUrl(f.id)}
      onUpload={async (file) => {
        await uploadAttachment(type, id, file)
        await refresh()
      }}
      onDownload={(f) => downloadAttachment(f.id)}
      onDelete={async (f) => {
        await deleteAttachment(f.id)
        await refresh()
      }}
    />
  )
}
