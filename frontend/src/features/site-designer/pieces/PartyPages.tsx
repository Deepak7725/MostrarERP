import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { Breadcrumbs, Notice, PageHeader, PictureButton, useToast } from '../../../shared/ui'
import { recordKey } from '../../../shared/records/recordsApi'
import { RecordError } from '../../../shared/records/RecordError'
import { NoAccessPage } from '../../auth/ScreenGate'
import { SCREENS, usePermission } from '../../auth/permissions'
import { PageSkeleton } from '../../coming-soon/PageSkeleton'
import { PartyPicker } from '../../quotations/QuotationFormPage'
import { saveProblem } from '../../settings/saveProblem'
import { newKey } from '../designDraft'
import { copySiteDesign, designNo, getSiteDesign, getSiteDesigns, siteDesignKey, SITE_DESIGNS_KEY, updateSiteDesign } from '../siteDesignsApi'
import { DesignPicture } from './PiecePicture'
import { copyName, movedTo, partyOf, sameParty } from './pieces'
import styles from './Pieces.module.css'

interface Party { customerId: number | null; leadId: number | null }
const LIST = { label: 'Site designs', to: '/site-designs' }
const useDesign = (id: number) => useQuery({ queryKey: siteDesignKey(id), queryFn: ({ signal }) => getSiteDesign(id, signal) })

/** Task K.4 (/site-designs/:id/copy): whose copy is it? Then the copy opens in the counter's editor; the first one stays as it is. */
export function CopyCounterPage() {
  const id = Number(useParams().id)
  const canCreate = usePermission(SCREENS.siteDesigns, 'create')
  const { data: d, isLoadingError, error } = useDesign(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [other, setOther] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const keys = useRef<Record<string, string>>({}) // the same copy asked for again (its answer was lost) is not made twice
  if (!canCreate) return <NoAccessPage />
  if (isLoadingError) return <RecordError title="Could not open this counter" error={error} />
  if (!d) return <PageSkeleton />
  if (!d.isCounter) return <RecordError title="Only a counter can be copied" error={null} />

  const copy = async (to: Party) => {
    if (busy) return
    setBusy(true)
    setProblem(null)
    try {
      const others = await getSiteDesigns({ sort: '-updatedAtUtc', search: '', status: 'current', assignedToId: '', kind: 'counters', customerId: String(to.customerId ?? ''), leadId: String(to.leadId ?? ''), page: 1, pageSize: 100 })
      const clientKey = (keys.current[`${to.customerId}/${to.leadId}`] ??= newKey())
      const saved = await copySiteDesign(d.id, { ...to, showroomId: to.customerId && to.customerId === d.customerId ? d.showroomId : null, floorName: copyName(d.floorName, others.items.map((o) => o.floorName)), clientKey })
      queryClient.setQueryData(siteDesignKey(saved.id), saved)
      await queryClient.invalidateQueries({ queryKey: [...SITE_DESIGNS_KEY, 'list'] })
      toast({ tone: 'success', title: `Copied for ${saved.partyName}`, description: 'Change this one now. The first one stays as it is.' })
      void navigate(`/site-designs/${saved.id}${saved.canEdit ? '/edit' : ''}`, { replace: true })
    } catch (err) {
      setProblem(saveProblem(err, 'counter').message)
      setBusy(false)
    }
  }
  const mine = d.customerId || d.leadId ? partyOf(d) : null
  const back = () => (mine ? setOther(false) : void navigate(-1))
  return (
    <div inert={busy} aria-busy={busy}>
      {problem && <Notice tone="bad" title="Not copied">{problem}</Notice>}
      {mine && !other ? (
        <>
          <Breadcrumbs items={[LIST, { label: designNo(d), to: `/site-designs/${d.id}` }, { label: 'Copy as new' }]} />
          <PageHeader title={`Copy ${d.floorName}`} description="Who is the new one for? This one stays as it is." />
          <div className={styles.choices}>
            <PictureButton className={styles.choice} label={`For ${d.partyName} again`} picture={<DesignPicture id={d.id} />} onClick={() => void copy(mine)} />
            <PictureButton className={styles.choice} label="For another customer" picture={<DesignPicture id={d.id} />} onClick={() => setOther(true)} />
          </div>
        </>
      ) : (
        <PartyPicker list={LIST} title={`Copy ${d.floorName}`} description="Who is the new one for? Tap the customer or lead. The first one stays as it is."
          confirm={{ label: (name) => `Save for ${name}`, back: 'Back', onBack: back }} onPick={(to) => void copy(to)} />
      )}
    </div>
  )
}

/** /site-designs/:id/customer: a Draft made for the wrong customer or lead goes to the right one. */
export function ChangePartyPage() {
  const id = Number(useParams().id)
  const canEdit = usePermission(SCREENS.siteDesigns, 'edit')
  const { data: d, isLoadingError, error } = useDesign(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  if (!canEdit) return <NoAccessPage />
  if (isLoadingError) return <RecordError title="Could not open this design" error={error} />
  if (!d) return <PageSkeleton />
  const home = `/site-designs/${d.id}`
  const move = async (to: Party) => {
    if (sameParty(to, d)) return void navigate(home, { replace: true })
    if (busy) return
    setBusy(true)
    setProblem(null)
    try {
      const saved = await updateSiteDesign(d.id, movedTo(d, to))
      queryClient.setQueryData(siteDesignKey(saved.id), saved)
      await Promise.all([queryClient.invalidateQueries({ queryKey: [...SITE_DESIGNS_KEY, 'list'] }), queryClient.invalidateQueries({ queryKey: recordKey('shop-design', d.id) })])
      toast({ tone: 'success', title: `${designNo(d)} is now for ${saved.partyName}` })
      void navigate(home, { replace: true })
    } catch (err) {
      setProblem(saveProblem(err, 'design').message)
      setBusy(false)
    }
  }
  return (
    <div inert={busy} aria-busy={busy}>
      {problem && <Notice tone="bad" title="Not changed">{problem}</Notice>}
      <PartyPicker list={LIST} title="Change customer" description={`${designNo(d)} is for ${d.partyName} now. Who is it for? Notes and files move with it.`}
        confirm={{ label: (name) => `Use ${name}`, back: 'Back', onBack: () => void navigate(home) }} onPick={(to) => void move(to)} />
    </div>
  )
}
