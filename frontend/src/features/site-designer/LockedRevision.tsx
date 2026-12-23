import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Button, State, useToast } from '../../shared/ui'
import { formatDateTime } from '../../shared/lib/format'
import { useSession } from '../auth/useSession'
import { saveProblem } from '../settings/saveProblem'
import { draftKey, dropDraft, keepDraft, readDraft } from './designDraft'
import { LOCKED_REASON, newSiteDesignRevision, siteDesignKey, SITE_DESIGNS_KEY, type ShopDesign } from './siteDesignsApi'

/**
 * The edit page of a locked revision. Task F.32: unsaved changes kept on this device (someone locked it while they were being
 * made) can go on to a new revision, or to the newer one when there is one; the editor there offers to bring them back.
 */
export function LockedRevision({ design }: { design: ShopDesign }) {
  const me = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const key = draftKey(me.id, design.id, design)
  const [draft, setDraft] = useState(() => readDraft(key))
  const newest = design.revisions[design.revisions.length - 1]
  const next = newest && newest.id !== design.id ? newest : null
  // Never over other unsaved changes kept for that revision.
  const canTake = design.canRevise || (next !== null && !readDraft(draftKey(me.id, next.id, design)))

  const take = async () => {
    setBusy(true)
    try {
      const saved = design.canRevise ? await newSiteDesignRevision(design.id, design.version) : null
      if (saved) queryClient.setQueryData(siteDesignKey(saved.id), saved)
      const id = saved?.id ?? next!.id
      // Locking is a change too, so one version on is only the lock. More = someone saved as well: without a version the editor
      // there warns that bringing these back replaces what was saved since.
      const onlyLocked = draft!.version !== null && design.version - draft!.version <= 1
      const { key: from, ...copy } = draft!
      if (!keepDraft(draftKey(me.id, id, design), { ...copy, version: saved && onlyLocked ? saved.version : null })) {
        toast({ tone: 'error', title: 'This device has no room to move the changes. They are still kept here.' })
        return
      }
      dropDraft(from)
      void queryClient.invalidateQueries({ queryKey: SITE_DESIGNS_KEY })
      void navigate(`/site-designs/${id}/edit`)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'shop design').message ?? 'Could not do that. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <State
      title="This revision can no longer be changed"
      description={draft ? `${LOCKED_REASON[design.status]} Your changes of ${formatDateTime(draft.at)} are not saved, but they are kept on this device.` : LOCKED_REASON[design.status]}
      action={draft && (
        <>
          {canTake && <Button variant="primary" loading={busy} onClick={() => void take()}>{design.canRevise ? 'New revision with my changes' : `Take my changes to Rev ${next!.revision}`}</Button>}
          <Button variant="ghost" disabled={busy} onClick={() => { dropDraft(draft.key); setDraft(readDraft(key)) }}>Throw my changes away</Button>
        </>
      )}
    />
  )
}
