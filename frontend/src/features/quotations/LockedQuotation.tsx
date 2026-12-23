import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Button, State, useToast } from '../../shared/ui'
import { formatDateTime } from '../../shared/lib/format'
import { useSession } from '../auth/useSession'
import { saveProblem } from '../settings/saveProblem'
import { dropDraft, keepDraft } from '../site-designer/designDraft'
import { quotationDraftKey, readQuotationDraft } from './quotationDraft'
import { actOnQuotation, docNo, quotationKey, QUOTATIONS_KEY, type Quotation } from './quotationsApi'

/**
 * The edit page of a quotation that is no longer a Draft. Unsaved changes kept on this device can go on to a new version, or to
 * the newest one; the editor there offers to bring them back (like the Site designer's LockedRevision).
 */
export function LockedQuotation({ quotation }: { quotation: Quotation }) {
  const me = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const key = quotationDraftKey(me.id, quotation.id, quotation)
  const [draft, setDraft] = useState(() => readQuotationDraft(key))
  const newest = quotation.versions[quotation.versions.length - 1]
  const next = newest && newest.id !== quotation.id ? newest : null
  // Never over other unsaved changes kept for that version.
  const canTake = quotation.canRevise || (next !== null && !readQuotationDraft(quotationDraftKey(me.id, next.id, quotation)))

  const take = async () => {
    setBusy(true)
    try {
      const saved = quotation.canRevise ? await actOnQuotation(quotation.id, 'revise', quotation.version) : null
      if (saved) queryClient.setQueryData(quotationKey(saved.id), saved)
      const id = saved?.id ?? next!.id
      const { key: from, ...copy } = draft!
      // One version on is only the status change. More = perhaps someone saved as well: without a version the editor there warns.
      const onlyLocked = copy.version !== null && quotation.version - copy.version <= 1
      // The new version is dated today: an older Valid till would be refused.
      const values = saved && copy.values.validTill < saved.quoteDate ? { ...copy.values, validTill: saved.validTill } : copy.values
      if (!keepDraft(quotationDraftKey(me.id, id, quotation), { ...copy, values, version: saved && onlyLocked ? saved.version : null })) {
        toast({ tone: 'error', title: 'This device has no room to move the changes. They are still kept here.' })
        void queryClient.invalidateQueries({ queryKey: QUOTATIONS_KEY })
        return
      }
      dropDraft(from)
      void queryClient.invalidateQueries({ queryKey: QUOTATIONS_KEY })
      void navigate(`/quotations/${id}/edit`)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'quotation').message ?? 'Could not do that. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <State
      title="This quotation can no longer be changed"
      description={[
        'Only a Draft can be edited.',
        quotation.canRevise && !draft && 'Open it and use Revise to make a new version.',
        draft && `Your changes of ${formatDateTime(draft.at)} are not saved, but they are kept on this device.`,
      ].filter(Boolean).join(' ')}
      action={
        <>
          {draft && canTake && (
            <Button variant="primary" loading={busy} onClick={() => void take()}>
              {quotation.canRevise ? 'New version with my changes' : `Take my changes to v${next!.versionNumber}`}
            </Button>
          )}
          <Button variant="secondary" disabled={busy} onClick={() => void navigate(`/quotations/${quotation.id}`)}>Open {docNo(quotation)}</Button>
          {draft && <Button variant="ghost" disabled={busy} onClick={() => { dropDraft(draft.key); setDraft(readQuotationDraft(key)) }}>Throw my changes away</Button>}
        </>
      }
    />
  )
}
