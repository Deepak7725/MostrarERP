import { useEffect, useRef, useState } from 'react'
import { useQueries, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router'
import { Minus, Plus } from 'lucide-react'
import { ApiError } from '../../../shared/api/http'
import { RecordError } from '../../../shared/records/RecordError'
import { count } from '../../../shared/lib/count'
import { Breadcrumbs, Button, ChoiceChips, Notice, PageHeader, PictureButton, SaveBar, State, useToast } from '../../../shared/ui'
import { NoAccessPage } from '../../auth/ScreenGate'
import { SCREENS, usePermission } from '../../auth/permissions'
import { PartyPicker } from '../../quotations/QuotationFormPage'
import { saveProblem } from '../../settings/saveProblem'
import { newKey } from '../designDraft'
import { easyRoom } from '../easy/easyShop'
import { CountersPicture, RoomPicture } from '../easy/pictures'
import { designNo, getSiteDesign, joinIntoSiteDesign, joinSiteDesigns, siteDesignKey, SITE_DESIGNS_KEY, type ShopDesign } from '../siteDesignsApi'
import { CounterSize, DesignPicture } from './PiecePicture'
import { PieceGrid } from './PieceGrid'
import { addPiece, countOf, mayAdd, partyOf, piecesFrom, piecesTotal, sameParty } from './pieces'
import styles from './Pieces.module.css'

interface Party { customerId: number | null; leadId: number | null }
type Step = 'pieces' | 'where' | 'party' | 'shops'

/**
 * Task K.6 (/site-designs/join): choose counters and how many of each, then a new shop or a Draft one. The server copies and places them;
 * the shop designer opens after it. `?pieces=12` starts with one, `?shop=9` adds to that shop, `?customerId=` or `?leadId=` makes it theirs.
 */
export function JoinPage() {
  const canCreate = usePermission(SCREENS.siteDesigns, 'create')
  const canEdit = usePermission(SCREENS.siteDesigns, 'edit')
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const given = Number(search.get('shop')) || null
  const [pieces, setPieces] = useState(() => piecesFrom(search.get('pieces')))
  const [kind, setKind] = useState<'counters' | 'shared'>('counters')
  const [step, setStep] = useState<Step>('pieces')
  const [into, setInto] = useState<number | null>(given)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ text: string; look?: number } | null>(null)
  const keys = useRef<Record<string, string>>({}) // the same shop asked for again (its answer was lost) is not made twice
  const reads = useQueries({
    queries: [...pieces.map((p) => p.designId), ...(into ? [into] : [])].map((id) => ({ queryKey: siteDesignKey(id), queryFn: ({ signal }: { signal: AbortSignal }) => getSiteDesign(id, signal), staleTime: 60_000 })),
  })
  const designs = reads.flatMap((q) => q.data ?? [])
  if (given ? !canEdit : !canCreate && !canEdit) return <NoAccessPage />
  const shopRead = into ? reads.at(-1) : undefined
  if (given && shopRead?.isLoadingError) return <RecordError title="Could not open this shop" error={shopRead.error} />

  const total = piecesTotal(pieces)
  const one = (id: number) => designs.find((d) => d.id === id)
  const shop = into ? one(into) : undefined
  const change = (id: number, by: 1 | -1) => { setProblem(null); setPieces((now) => addPiece(now, id, by)) }
  const go = (to: Step) => { setStep(to); window.scrollTo?.(0, 0) }

  // Whose shop it is, when that is already clear: from the address, or every chosen counter is one customer's.
  const asked: Party = { customerId: Number(search.get('customerId')) || null, leadId: Number(search.get('leadId')) || null }
  const owners = pieces.map((p) => one(p.designId)).filter((d): d is ShopDesign => !!d && !d.isShared)
  const same = owners[0] && owners.every((d) => sameParty(d, owners[0]!)) ? owners[0] : null
  const known = asked.customerId || asked.leadId ? { ...asked, name: owners.find((d) => sameParty(d, asked))?.partyName ?? (asked.customerId ? 'this customer' : 'this lead') }
    : same && { ...partyOf(same), name: same.partyName }

  const join = async (send: () => Promise<ShopDesign>) => {
    if (busy) return
    setBusy(true)
    setProblem(null)
    try {
      const saved = await send()
      queryClient.setQueryData(siteDesignKey(saved.id), saved)
      await queryClient.invalidateQueries({ queryKey: [...SITE_DESIGNS_KEY, 'list'] })
      toast({ tone: 'success', title: `${count(total, 'piece')} put in ${saved.partyName}, ${saved.floorName}` })
      void navigate(`/site-designs/${saved.id}${saved.canEdit ? '/edit' : ''}`, { replace: true, state: { joinedVersion: saved.version } })
    } catch (err) {
      const stale = err instanceof ApiError && err.status === 409 && into
      if (stale) void queryClient.invalidateQueries({ queryKey: siteDesignKey(into) })
      setProblem(stale ? { text: 'This shop was changed a moment ago. Look at it first: the pieces may be in it already.', look: into } : { text: saveProblem(err, 'shop').message })
      setBusy(false)
      window.scrollTo?.(0, 0)
    }
  }
  const makeShop = (to: Party) => join(() => {
    const input = { customerId: to.customerId, leadId: to.leadId, showroomId: null, floorName: 'Ground floor', pieces }
    return joinSiteDesigns({ ...input, clientKey: (keys.current[JSON.stringify(input)] ??= newKey()) })
  })
  const putInto = (d: ShopDesign) => join(() => joinIntoSiteDesign(d.id, { version: d.version, pieces }))

  const stepper = (id: number, name: string) => <Stepper name={name} n={countOf(pieces, id)} more={mayAdd(pieces, id)} onChange={(by) => change(id, by)} />
  const crumbs = <Breadcrumbs items={[{ label: 'Site designs', to: '/site-designs' }, ...(given && shop ? [{ label: designNo(shop), to: `/site-designs/${shop.id}` }] : []), { label: 'Put counters in a shop' }]} />
  const trouble = problem && (
    <Notice tone="bad" title="Not put in a shop" action={problem.look && <Button size="sm" onClick={() => void navigate(`/site-designs/${problem.look}`)}>Look at the shop</Button>}>{problem.text}</Notice>
  )
  const chosen = (
    <ul className={styles.chosen} aria-label="Chosen counters">
      {pieces.map((p) => {
        const name = one(p.designId)?.floorName ?? 'Counter'
        return (
          <li key={p.designId}>
            <span className={styles.small} aria-hidden="true"><DesignPicture id={p.designId} /></span>
            <span className={styles.name}>{name}</span>
            {stepper(p.designId, name)}
          </li>
        )
      })}
    </ul>
  )

  if (step === 'party') {
    return (
      <div inert={busy} aria-busy={busy}>
        {trouble}
        <PartyPicker list={{ label: 'Site designs', to: '/site-designs' }} title="Whose shop is it?" description="Tap the customer or lead."
          confirm={{ label: (name) => `Make the shop for ${name}`, back: 'Back', onBack: () => go('where') }} onPick={(to) => void makeShop(to)} />
      </div>
    )
  }
  if (step === 'shops') {
    return (
      <form inert={busy} onSubmit={(ev) => { ev.preventDefault(); if (shop) void putInto(shop) }}>
        {crumbs}
        <PageHeader title="Which shop?" description="Tap the shop. What is in it now stays where it is." />
        {trouble}
        {shopRead?.isLoadingError && <Notice tone="bad" title="Could not open that shop" action={<Button size="sm" onClick={() => void shopRead.refetch()}>Try again</Button>}>Tap another shop, or try again.</Notice>}
        <PieceGrid kind="shops" status="Draft" label="Shops" empty={<State title="No shop to add to" description="Only a shop that is still a Draft can take more counters." action={canCreate && <Button onClick={() => go('where')}>Make a new shop</Button>} />}
          picture={(d, drawing) => (
            <button type="button" className={styles.open} aria-pressed={into === d.id} onClick={() => { setProblem(null); setInto(d.id) }}>
              {drawing}<strong className={styles.name}>{d.partyName}</strong><span className={styles.meta}>{d.floorName} · {d.number}</span>
            </button>
          )}>
          {() => null}
        </PieceGrid>
        <div className={styles.wrapButtons}><SaveBar dirty={!!shop} saving={busy} note={shop ? count(total, 'piece') : 'Tap a shop'} saveLabel={shop ? `Put them in ${shop.partyName}, ${shop.floorName}` : 'Put them in'} cancelLabel="Back" onCancel={() => { setInto(null); go('where') }} /></div>
      </form>
    )
  }
  if (step === 'where') {
    return (
      <div inert={busy} aria-busy={busy}>
        {crumbs}
        <PageHeader title="Where do they go?" description={`${count(total, 'piece')} in one shop.`} actions={<Button onClick={() => go('pieces')}>Back to the counters</Button>} />
        {trouble}
        <div className={styles.stack}>
          {chosen}
          {total > 0 && (
            <div className={styles.choices}>
              {canCreate && known && <PictureButton className={styles.choice} label={`New shop for ${known.name}`} picture={NEW_SHOP} onClick={() => void makeShop(known)} />}
              {canCreate && <PictureButton className={styles.choice} label={known ? 'New shop for someone else' : 'New shop'} picture={NEW_SHOP} onClick={() => go('party')} />}
              {canEdit && <PictureButton className={styles.choice} label="A shop I started" picture={<CountersPicture count={3} />} onClick={() => go('shops')} />}
            </div>
          )}
        </div>
      </div>
    )
  }
  return (
    <form inert={busy} onSubmit={(ev) => {
      ev.preventDefault()
      if (!total) return
      if (given && shop) void putInto(shop)
      else go('where')
    }}>
      {crumbs}
      <PageHeader title="Put counters in a shop" description={given && shop ? `Tap Add on each one you want in ${shop.partyName}, ${shop.floorName}.` : 'Tap Add on each one you want. + gives more of the same.'} />
      {trouble}
      <div className={styles.stack}>
        <ChoiceChips aria-label="Which counters" value={kind} onChange={setKind} options={[{ value: 'counters', label: 'Customers’ counters' }, { value: 'shared', label: 'Ready-made counters' }]} />
        <PieceGrid key={kind} kind={kind} label={kind === 'shared' ? 'Ready-made counters' : 'Counters'}
          empty={<State title={kind === 'shared' ? 'No ready-made counters yet' : 'No counters yet'} description="Design a counter first, then put it in a shop."
            action={canCreate && <Button onClick={() => void navigate('/site-designs/counter/new')}>Design a counter</Button>} />}
          picture={(d, drawing) => (
            <div className={styles.open} data-on={countOf(pieces, d.id) > 0 || undefined}>
              {drawing}<strong className={styles.name}>{d.floorName}</strong><CounterSize id={d.id} />{d.partyName && <span className={styles.meta}>{d.partyName}</span>}
            </div>
          )}>
          {(d) => <div className={styles.cardActions}>{stepper(d.id, d.floorName)}</div>}
        </PieceGrid>
      </div>
      <div className={styles.wrapButtons}>
        <SaveBar compact dirty={total > 0 && (!given || !!shop)} saving={busy} note={total ? `${count(total, 'piece')} chosen` : 'Tap Add on a counter'} saveLabel={given ? 'Put them in this shop' : 'Put them in one shop'} />
      </div>
    </form>
  )
}

const NEW_SHOP = <RoomPicture walls={easyRoom('ShopFront', 5000, 4000, 'Middle')} />

/** Add, then − 2 +. The first tap swaps the button for the three, so the keyboard's place moves along with it. */
function Stepper({ name, n, more, onChange }: { name: string; n: number; more: boolean; onChange: (by: 1 | -1) => void }) {
  const plus = useRef<HTMLButtonElement>(null)
  const tapped = useRef(false)
  const none = n === 0
  useEffect(() => {
    if (tapped.current) plus.current?.focus()
    tapped.current = false
  }, [none])
  const change = (by: 1 | -1) => { tapped.current = true; onChange(by) }
  if (none) return <Button ref={plus} icon={<Plus />} disabled={!more} aria-label={`Add ${name}`} onClick={() => change(1)}>Add</Button>
  return (
    <div className={styles.stepper} role="group" aria-label={`How many ${name}`}>
      <Button iconOnly icon={<Minus />} aria-label={`One ${name} less`} onClick={() => change(-1)} />
      <output aria-live="polite">{n}</output>
      <Button ref={plus} iconOnly icon={<Plus />} aria-label={`One ${name} more`} disabled={!more} onClick={() => change(1)} />
    </div>
  )
}
