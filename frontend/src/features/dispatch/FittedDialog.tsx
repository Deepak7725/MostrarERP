import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AttachmentList, Button, Dialog, Field, Input, Notice, useToast } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { attachmentUrl, deleteAttachment, getAttachments, recordKey, uploadAttachment } from '../../shared/records/recordsApi'
import { todayIst } from '../crm/leadsApi'
import { ORDERS_KEY } from '../orders/ordersApi'
import styles from '../quotations/Quotations.module.css'
import { saveProblem } from '../settings/saveProblem'
import {
  CHALLANS_KEY, dispatchOptionsKey, getDispatchOptions, getInstallation, getInstallations, installationKey, INSTALLATIONS_KEY, markInstallationDone, saveInstallation,
  type Installation,
} from './dispatchApi'

/**
 * Fitted (task G.5): photo, who fitted it and who signed, in one box. The visit is made with the first photo (or taken, when there is
 * one), so closing the box half-way leaves a planned visit with its photos, and the next time goes on from there.
 */
export function FittedDialog({ orderId, installationId, onClose }: { orderId: number; installationId: number | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [visitId, setVisitId] = useState(installationId)
  const known = useRef(installationId) // the same, for several photos sent one after the other from one tap
  const [doneOn, setDoneOn] = useState(todayIst())
  // null = not typed yet: the planned fitter and the site contact show as soon as they are here.
  const [doneBy, setDoneBy] = useState<string | null>(null)
  const [signedBy, setSignedBy] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState<'photo' | 'save' | null>(null)

  const { data: visit } = useQuery({ queryKey: installationKey(visitId ?? 0), queryFn: ({ signal }) => getInstallation(visitId ?? 0, signal), enabled: visitId !== null })
  const { data: options } = useQuery({ queryKey: dispatchOptionsKey(orderId), queryFn: ({ signal }) => getDispatchOptions(orderId, undefined, signal) })
  const files = (type: string, id: number, enabled: boolean) => ({
    queryKey: [...recordKey(type, id), 'attachments'], queryFn: ({ signal }: { signal: AbortSignal }) => getAttachments(type, id, signal), enabled,
  })
  const photos = useQuery(files('installation', visitId ?? 0, visitId !== null))
  const orderFiles = useQuery(files('sales-order', orderId, visitId === null)) // before there is a visit: only for the size and types allowed
  const list = visitId === null ? orderFiles : photos
  const limits = photos.data ?? orderFiles.data
  const fitter = doneBy ?? visit?.doneBy ?? ''
  const signer = signedBy ?? options?.siteContactName ?? ''

  /** The order's visit as it is now, made when there is none. Looks first: an answer may have been lost, or someone else planned it. */
  const theVisit = async (): Promise<Installation> => {
    const isNew = known.current === null
    const id = known.current ?? (await getInstallations({ orderId: String(orderId), status: 'all', search: '', sort: 'plannedDate', page: 1, pageSize: 1 })).items[0]?.id
    const found = id ? await getInstallation(id).catch(forgetDeleted) : await saveInstallation(null, { orderId, plannedDate: todayIst(), doneBy: fitter.trim() || null, notes: null, version: null })
    known.current = found.id
    queryClient.setQueryData(installationKey(found.id), found)
    setVisitId(found.id)
    if (isNew) void refresh(found.id) // the order page then opens this visit; the photo does not wait for it
    return found
  }

  /** The visit was deleted meanwhile: the next try makes one again. */
  const forgetDeleted = (err: unknown): never => {
    if (err instanceof ApiError && err.status === 404) {
      known.current = null
      setVisitId(null)
      void queryClient.invalidateQueries({ queryKey: ORDERS_KEY })
      throw new ApiError(404, { detail: 'The planned visit was deleted. Try again to make a new one.' })
    }
    throw err
  }

  const refresh = (id: number) => Promise.all([
    queryClient.invalidateQueries({ queryKey: INSTALLATIONS_KEY }),
    queryClient.invalidateQueries({ queryKey: CHALLANS_KEY }),
    queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
    queryClient.invalidateQueries({ queryKey: recordKey('installation', id) }),
    queryClient.invalidateQueries({ queryKey: recordKey('sales-order', orderId) }),
  ])

  const addPhoto = async (file: File) => {
    setBusy('photo')
    setProblem(null)
    try {
      const { id } = await theVisit()
      try {
        await uploadAttachment('installation', id, file)
      } finally {
        await queryClient.invalidateQueries({ queryKey: recordKey('installation', id) }) // a lost answer may still have saved it
      }
    } finally {
      setBusy(null)
    }
  }

  const finish = async (saved: Installation) => {
    queryClient.setQueryData(installationKey(saved.id), saved)
    await refresh(saved.id)
    const mine = saved.doneOn === doneOn && saved.doneBy === fitter.trim() && saved.signOffName === signer.trim()
    toast(mine ? { tone: 'success', title: 'Fitted. The installation is done.' } : { tone: 'info', title: 'This was already saved as fitted', description: `Signed by ${saved.signOffName}.` })
    onClose()
  }

  const save = async () => {
    if (busy) return
    setErrors({})
    setProblem(null)
    if (visitId === null) { // with a visit the server counts its photos: this list may be behind
      setProblem('Add at least one photo first: the finished work or the signed sheet.')
      return
    }
    setBusy('save')
    try {
      const now = await theVisit()
      await finish(now.status === 'Done' ? now
        : await markInstallationDone(now.id, { doneOn, doneBy: fitter.trim(), signOffName: signer.trim(), notes: now.notes, version: now.version }))
    } catch (err) {
      // The answer may have been lost after the save, or someone else was first.
      const now = await getInstallation(visitId).catch(() => null)
      if (now?.status === 'Done') return await finish(now)
      const { fields, message } = saveProblem(err, 'box')
      setErrors(fields)
      setProblem(message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && !busy && onClose()} // stays while sending, so a failure is seen
      title="Fitted"
      description="Photos are kept as soon as you add them, so you can close this and finish later. Save as fitted cannot be undone."
      footer={
        <>
          <Button variant="ghost" disabled={busy !== null} onClick={onClose}>{visitId === null ? 'Cancel' : 'Finish later'}</Button>
          <Button type="submit" variant="primary" loading={busy === 'save'} disabled={busy === 'photo'}>Save as fitted</Button>
        </>
      }
    >
      <div className={styles.stack}>
        <AttachmentList
          items={photos.data?.items ?? []}
          canUpload={limits !== undefined}
          maxSizeMb={limits?.maxSizeMb ?? 0}
          allowedTypes={limits?.allowedTypes ?? []}
          loading={list.isPending}
          error={list.isLoadingError ? list.error.message : undefined}
          emptyTitle="Add a photo"
          emptyHint="The finished work, or the sheet the customer signed."
          hrefOf={(f) => attachmentUrl(f.id)}
          onUpload={addPhoto}
          onDelete={async (f) => {
            await deleteAttachment(f.id)
            await queryClient.invalidateQueries({ queryKey: recordKey('installation', visitId ?? 0) })
          }}
        />
        <Field label="Fitted on" required error={errors.doneOn}>
          <Input type="date" value={doneOn} max={todayIst()} onChange={(e) => setDoneOn(e.target.value)} />
        </Field>
        <Field label="Fitted by" required error={errors.doneBy}>
          <Input maxLength={100} value={fitter} onChange={(e) => setDoneBy(e.target.value)} />
        </Field>
        <Field label="Signed by" required hint="The customer’s person who checked the work." error={errors.signOffName}>
          <Input maxLength={100} value={signer} onChange={(e) => setSignedBy(e.target.value)} />
        </Field>
        {problem && <Notice tone="bad">{problem}</Notice>}
      </div>
    </Dialog>
  )
}
