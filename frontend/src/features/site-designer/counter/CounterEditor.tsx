import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Pencil, Redo2, Undo2 } from 'lucide-react'
import { Breadcrumbs, Button, Dialog, Field, Input, NextStep, Notice, PageHeader, PictureButton, SaveBar, useToast, Workspace } from '../../../shared/ui'
import { ToastContext, type ShowToast, type ToastInput } from '../../../shared/ui/Toast/toastContext'
import { count } from '../../../shared/lib/count'
import { useLengthUnit } from '../../../shared/length/lengthUnit'
import { SCREENS, usePermission } from '../../auth/permissions'
import { getCustomer } from '../../crm/customersApi'
import { getLead } from '../../crm/leadsApi'
import { PartyPicker } from '../../quotations/QuotationFormPage'
import { hasLinesToQuote } from '../designActions'
import type { CounterSceneProps } from '../scene/counter/CounterScene'
import type { GroupHit } from '../scene/drag'
import type { Library, SceneUnit } from '../scene/look'
import { siteDesignSchema, toValues, type SiteDesignValues, type UnitValues } from '../siteDesignSchema'
import { designNo, getSiteDesigns, type ShopDesign, type ShopDesignOptions, type UnitTypeOption } from '../siteDesignsApi'
import { useNoStickOut } from '../stickOut'
import { useDesignHistory } from '../useDesignHistory'
import { useDesignQuotation } from '../useDesignQuotation'
import { useDesignSave } from '../useDesignSave'
import { COUNTER, dropBase, onBaseCount, sameThing, singleTrays, toPlace, toShelf } from './arrange'
import { counterTurn, useCounterDrag, type DragTo } from './counterDrag'
import { CounterStage, ShelfPills } from './CounterStage'
import { Message } from './Message'
import { lostText, nameOf, plainNames, thingsOn } from './names'
import { ShelfPanel, type Edit } from './ShelfPanel'
import { groundShelf, here, isInside, levelsNamed, moveShelf, onShelf, peopleText, removeShelf, sceneOf, shelvesOf, thisOne, title, wordOf, type Env, type Named } from './shelves'
import { KindPicture } from './typePictures'
import { ChangePanel, ThingCard } from './ThingCard'
import { COUNTER_KINDS, counterTypes, isAutoName, nextName, startUnit, type CounterKind } from './types'
import { WholePanel } from './WholePanel'
import styles from './Counter.module.css'

/** How long what does not fit is shown in red. */
const REFUSED_MS = 2000

type Party = { customerId: number | null; leadId: number | null }

/**
 * Task K.2a (Mostrar's visit, 31 Dec 2026): one counter at a time, as on the website's Plan your counter. First its picture is tapped, then the
 * empty cabinet stands there to size; a shelf is opened to fill it. Whose it is, is asked at the first Save. The counter is the
 * design's one free-standing unit; all its changes are written as a whole, so one Undo takes one change back.
 */
export function CounterEditor(props: { design: ShopDesign | null; party: Party | null; options: ShopDesignOptions; onMade: (id: number) => void; onHolding: (holding: boolean) => void }) {
  const toast = useToast()
  const [message, setMessage] = useState<ToastInput | null>(null)
  // The room editor's checks say "the deck" and "Shelf 1" for what people here call Shelf 1 and Shelf 2, and write mm. What went well is
  // said as everywhere; everything else is the one message on the picture.
  const words = useRef((text: string) => text)
  const [say] = useState<ShowToast>(() => (t: ToastInput) => {
    if (t.tone === 'success') toast(t)
    else setMessage(t)
  })
  const [translated] = useState<ShowToast>(() => (t: ToastInput) => say({ ...t, title: words.current(t.title), description: t.description && words.current(t.description) }))
  return <ToastContext.Provider value={translated}><Editor {...props} say={say} message={message} onRead={() => setMessage(null)} words={words} /></ToastContext.Provider>
}

function Editor({ design: latest, party: given, options, onMade, onHolding, say, message, onRead, words: wordsRef }: Parameters<typeof CounterEditor>[0] & { say: ShowToast; message: ToastInput | null; onRead: () => void; words: RefObject<(text: string) => string> }) {
  const navigate = useNavigate()
  const lengthUnit = useLengthUnit()
  const mayQuote = usePermission(SCREENS.quotations, 'create')
  const { make, making } = useDesignQuotation()
  const form = useForm<SiteDesignValues>({
    resolver: zodResolver(siteDesignSchema),
    defaultValues: latest ? valuesOf(latest, options) : { ...toValues(null, null), floorName: '' },
  })
  const watchedAll = useWatch({ control: form.control })
  const unit = useWatch({ control: form.control, name: 'freeUnits' })[0]
  const library = useMemo<Library>(() => ({ colours: options.colours, themes: options.themes, backdrops: options.backdrops, props: options.props, baseTypes: options.baseTypes, trayTypes: options.trayTypes }), [options])
  const glass = options.unitTypes.find((t) => t.id === unit?.unitTypeId)?.glass ?? 'Front'
  const env = useMemo<Env>(() => ({ glass, props: options.props }), [glass, options.props])

  const [picks, setPicks] = useState<number[]>([]) // boxes are chosen several at a time, to join them; the last one tapped is the one that opens
  const [opened, setOpened] = useState<number | null>(null)
  const [chosen, setChosen] = useState<GroupHit | null>(null)
  const [changing, setChanging] = useState(false)
  const [draft, setDraft] = useState<UnitValues | null>(null) // while something slides: only the picture shows it
  const [look, setLook] = useState<SceneUnit | null>(null) // the same while an arrow is held
  const [refused, setRefused] = useState<CounterSceneProps['refused']>(null) // what a tap could not put there, in red for a moment; only the picture ever gets it
  useEffect(() => {
    if (!refused) return
    const timer = window.setTimeout(() => setRefused(null), REFUSED_MS)
    return () => window.clearTimeout(timer)
  }, [refused])
  const [removing, setRemoving] = useState<{ shelf: number } | { base: number } | null>(null)
  const [asking, setAsking] = useState<'save' | 'change' | null>(null) // whose counter is it?
  const [party, setParty] = useState(given)
  const [saved, setSaved] = useState(false)
  const busy = useRef(false) // from the tap on Save till its answer: a second tap would make a second counter
  const [starting, setStarting] = useState(false)
  const saving = starting || form.formState.isSubmitting // also while "Save mine" of the box "saved meanwhile" is on its way

  const named = useMemo<Named>(() => (unit ? levelsNamed(sceneOf(unit), env.glass) : { names: {}, order: [], whole: 'counter' }), [unit, env])
  const { names, order, whole } = named
  const open = opened !== null && order.includes(opened) ? opened : null
  if (unit && opened !== null && open === null) setOpened(null) // Undo took that shelf away: a new one there does not open by itself
  const boxes = whole === 'niche counter'
  const standing = picks.filter((s) => order.includes(s))
  const picked = boxes ? standing : [standing.at(-1) ?? order[Math.min(picks.at(-1) ?? 0, order.length - 1)] ?? 0] // one shelf is always the chosen one
  const pick = picked.at(-1) ?? null
  const hit = chosen && open !== null && unit && stands(unit, chosen) ? chosen : null
  const words = (text: string) => (unit ? plainNames(peopleText(text, unit, env, lengthUnit), unit, library, lengthUnit) : text)
  useEffect(() => { wordsRef.current = words })

  const guard = useNoStickOut(form, options.unitTypes, options.props)
  const history = useDesignHistory(form, watchedAll, () => {
    guard.restart()
    setChosen(null)
    setDraft(null)
  }, (v) => v.freeUnits.length > 0)

  // The controls start at their top when another shelf opens or a thing is chosen; on a phone the picture stays above them.
  // The button that opened or closed something is often gone after it: the keyboard and a screen reader go on at the new title.
  const top = useRef<HTMLDivElement>(null)
  const place = JSON.stringify([!!unit, asking, open, hit?.base, hit?.tray, hit?.placement, changing])
  const shown = useRef(place)
  useEffect(() => {
    if (shown.current === place) return
    shown.current = place
    if (!top.current) return
    top.current.parentElement!.scrollTop = 0
    if (top.current.getBoundingClientRect().top < parseFloat(getComputedStyle(top.current).scrollMarginTop)) top.current.scrollIntoView?.({ block: 'start' })
    if (!document.activeElement || document.activeElement === document.body) {
      const titles = top.current.closest('form')!.querySelectorAll<HTMLElement>('[data-land]')
      ;([...titles].find((t) => t.dataset.land === 'card') ?? titles[0] ?? top.current).focus({ preventScroll: true })
    }
  }, [place])

  const choose = (to: GroupHit | null) => {
    setChosen(to)
    setChanging(false)
    setRefused(null)
  }
  const go = (shelf: number | null) => {
    if (open !== null && shelf === null) setPicks([open])
    setOpened(shelf)
    choose(null)
  }
  const apply: Edit['apply'] = (next, to) => {
    setRefused(null)
    setDraft(null)
    setSaved(false)
    onRead()
    setChosen(to === undefined ? chosen && unit && sameThing(unit, next, env, chosen) : to)
    form.setValue(COUNTER, next, { shouldDirty: true })
    history.step()
  }
  const refuse: Edit['refuse'] = (why, title = 'Not changed', asIf = null, fix = undefined) => {
    setRefused(asIf)
    say({ tone: 'error', title, description: words(why), action: fix })
  }
  /** A message whose Undo puts the counter back as it was before this change, unless more was changed since. */
  const tell: Edit['tell'] = (title, description, undo) => {
    if (undo) return say({ tone: 'info', title, description, action: { label: 'Undo', onClick: undo } })
    const before = structuredClone(unit!)
    const after = { current: '' }
    say({
      tone: 'info', title, description,
      action: {
        label: 'Undo', onClick: () => {
          if (JSON.stringify(form.getValues(COUNTER)) !== after.current) return say({ tone: 'error', title: 'The counter has changed since', description: 'Use the Undo arrow over the picture.' })
          form.setValue(COUNTER, before, { shouldDirty: true })
          choose(null)
        },
      },
    })
    window.setTimeout(() => { after.current = JSON.stringify(form.getValues(COUNTER)) }, 0) // told just before or just after it is written
  }

  /** A tap on the picture or its button: the chosen one opens, boxes come and go one by one. */
  const tap = (shelf: number) => {
    if (picked.length === 1 && shelf === pick) go(shelf)
    else setPicks(!boxes ? [shelf] : picked.includes(shelf) ? picked.filter((s) => s !== shelf) : [...picked, shelf])
  }

  const landed = useRef<GroupHit | null>(null)
  const dragTo: DragTo = {
    apply: (next, to) => {
      apply(next, to)
      landed.current = to // the scene now chooses what was pressed, by the number it had before
      window.setTimeout(() => { landed.current = null }, 0)
    },
    tell,
    stayed: (h, why) => {
      const u = form.getValues(COUNTER)
      const title = `${nameOf(h, u, library, lengthUnit)} not moved`
      const middle = why.includes('curve') ? toPlace(u, env, h).unit : undefined
      if (!middle || middle === u) return refuse(why, title)
      say({ tone: 'error', title, description: words(why), action: { label: 'Put it in the middle', onClick: () => apply(middle, h) } })
    },
    nameOf: (h, u) => nameOf(h, u, library, lengthUnit),
    levelName: (shelf) => names[shelf] ?? '',
    baseName: (i) => (unit ? nameOf({ unit: COUNTER, rotationY: 0, base: i }, unit, library, lengthUnit) : ''),
  }
  const drag = useCounterDrag(() => form.getValues(COUNTER), env, dragTo)

  const askRemoveShelf = () => {
    const shelf = pick || shelvesOf(unit!).length // never the bottom of the cabinet; else the top one
    if (onShelf(unit!, shelf).count) setRemoving({ shelf })
    else takeShelf(shelf, 'remove')
  }
  const takeShelf = (shelf: number, things: 'down' | 'remove') => {
    const { unit: next, left } = removeShelf(unit!, env, shelf, things)
    apply(next, null)
    setPicks([shelf - 1])
    tell(`${names[shelf]} removed`, lostText(left, library, lengthUnit))
    setRemoving(null)
  }
  const askRemoveBase = (base: number) => {
    if (onBaseCount(unit!, base)) setRemoving({ base })
    else takeBase(base, 'remove')
  }
  const takeBase = (base: number, things: 'down' | 'remove') => {
    const { unit: next, left } = dropBase(unit!, env, base, things)
    apply(next, null)
    tell('Base removed', lostText(left, library, lengthUnit))
    setRemoving(null)
  }

  const showProblem = (path: string, message: string, setProblem: (text: string) => void) => {
    setProblem(`Not saved. Your changes are still here. ${words(message)}`)
    if (path === 'floorName') setOpened(null) // its box is with the whole counter
    const look = /shelfLooks\.(\d+)/.exec(path)
    if (look) go(form.getValues(COUNTER)?.shelfLooks?.[Number(look[1])]?.shelf ?? null)
    // A thing that is refused ("Touches the curve of the niche: …") is shown where it stands, with its card and what can be done.
    const thing = /\b(bases|trays|placements)\.(\d+)/.exec(path)
    const u = form.getValues(COUNTER)
    const at = Number(thing?.[2])
    if (thing && u?.[thing[1] as 'bases'][at]) {
      const hit = { unit: COUNTER, rotationY: 0, ...(thing[1] === 'bases' ? { base: at } : thing[1] === 'trays' ? { tray: at } : { placement: at, piece: 0 }) }
      setOpened(shelfOfHit(u, hit))
      choose(hit)
    }
  }
  const { design, dirty, submit, notices } = useDesignSave({
    form, latest, party, draftParty: given, counter: true, watchedAll, history, guard, showProblem, onMade, onHolding, words, onSaved: () => setSaved(true),
    valuesOf: (d) => valuesOf(d, options),
    onFilled: () => choose(null),
  })

  /** A new counter's name: a number this customer's other counters do not have yet. */
  const saveFor = async (to: Party) => {
    if (busy.current || saving) return
    busy.current = true
    setStarting(true)
    try {
      await nameAndSave(to)
    } finally {
      busy.current = false
      setStarting(false)
    }
  }
  const nameAndSave = async (to: Party) => {
    const name = form.getValues('floorName')
    if (!design && isAutoName(name)) {
      try {
        const others = await getSiteDesigns({ sort: '-updatedAtUtc', search: '', status: 'current', assignedToId: '', kind: 'counters', customerId: String(to.customerId ?? ''), leadId: String(to.leadId ?? ''), page: 1, pageSize: 100 })
        const used = others.items.map((d) => d.floorName)
        if (used.some((u) => u.trim().toLowerCase() === name.trim().toLowerCase())) form.setValue('floorName', nextName(name.replace(/ \d+$/, ''), used), { shouldDirty: true })
      } catch { /* the name may then be used twice; the save says what is wrong with the connection */ }
    }
    await submit(undefined, to)
  }

  const start = (type: UnitTypeOption, kind: CounterKind) => {
    if (!form.getValues('floorName')) form.setValue('floorName', nextName(kind, []), { shouldDirty: true })
    form.setValue('freeUnits', [startUnit(type, kind)], { shouldDirty: true })
    setPicks([])
    go(kind === 'Niche' ? 0 : null) // a niche is one space: it opens at once
  }

  const { data: partyName } = useQuery({
    queryKey: ['site-designs', 'counter-for', party?.customerId ?? 0, party?.leadId ?? 0],
    queryFn: async ({ signal }) => (party!.customerId ? await getCustomer(party!.customerId, signal) : await getLead(party!.leadId!, signal)).businessName,
    enabled: !!party && !design,
  })
  const crumbs = <Breadcrumbs items={[{ label: 'Site designs', to: '/site-designs' }, ...(design ? [{ label: designNo(design), to: `/site-designs/${design.id}` }] : []), { label: design ? 'Edit counter' : 'New counter' }]} />

  if (asking) {
    return (
      <>
        {notices}
        <PartyPicker list={{ label: 'Site designs', to: '/site-designs' }} title="Whose counter is it?" description="Tap the customer or lead."
          confirm={{ label: (name) => `${asking === 'save' ? 'Save for' : 'Use'} ${name}`, back: 'Back to the counter', onBack: () => setAsking(null) }}
          onPick={(to) => { setParty(to); setAsking(null); if (asking === 'save') void saveFor(to) }} />
      </>
    )
  }

  if (!unit) {
    const types = counterTypes(options.unitTypes)
    const kinds = COUNTER_KINDS.flatMap((kind) => (types[kind] ? [{ kind, type: types[kind] }] : []))
    return (
      <>
        {crumbs}
        <PageHeader title="Design a counter" description="Tap the one you want to make." />
        {notices}
        {!kinds.length && <Notice tone="warn" title="No counter to start from">Switch on a wall showcase or a counter under Design library, Unit types.</Notice>}
        <div className={styles.types}>
          {kinds.map(({ kind, type }) => <PictureButton key={kind} className={styles.type} label={kind} picture={<KindPicture kind={kind} />} onClick={() => start(type, kind)} />)}
        </div>
      </>
    )
  }

  const edit: Edit = { unit, env, library, words, names, order, whole, apply, onDraft: setDraft, refuse, tell, start: options.unitTypes.find((t) => t.id === unit.unitTypeId) }
  const onLevel = (way: 1 | -1) => drag.onLevel(hit!, way, (to) => {
    setOpened(shelfOfHit(form.getValues(COUNTER), to))
    choose(to)
  })
  const toBox = (shelf: number) => {
    const next = toShelf(unit, env, hit!, shelf)
    const name = nameOf(hit!, unit, library, lengthUnit)
    if (!next.unit) return refuse(next.why, `${name} not moved`)
    apply(next.unit, next.hit)
    setOpened(shelf)
    tell(`${name} moved to ${names[shelf]}`)
  }
  const card = hit && !changing && <ThingCard edit={edit} hit={hit} drag={drag} onLook={setLook} onHit={choose} onChange={() => setChanging(true)} onRemoveBase={askRemoveBase} onLevel={onLevel} onShelf={toBox} />
  const things = open !== null && !hit ? thingsOn(unit, env, library, open, lengthUnit) : []
  const editName = open === null && pick !== null && (picked.length > 1 ? `Edit ${names[pick]}` : `Edit ${thisOne(names[pick])}`)
  const back = whole === 'niche' ? 'Shape and size' : `Back to the ${whole}`
  const index = open === null ? 0 : order.indexOf(open)
  const of = order.length > 1 && whole !== 'board' ? ` of ${order.length}` : ''
  const asked = removing && ('shelf' in removing ? onShelf(unit, removing.shelf).count : onBaseCount(unit, removing.base))

  return (
    <form noValidate onPointerDownCapture={() => setRefused(null)} onKeyDownCapture={() => setRefused(null)} onKeyDown={(ev) => { if (ev.key === 'Enter' && ev.target instanceof HTMLInputElement) ev.preventDefault() }} // Enter in a search box is no Save
      onSubmit={(ev) => {
        ev.preventDefault()
        if (party) void saveFor(party)
        else setAsking('save')
      }}>
      <div className={styles.crumbs}>{crumbs}</div>
      {notices}
      {/* While a save is on its way nothing can be changed, or that change would be lost. */}
      <div inert={saving}>
      {design && saved && !dirty && (
        <NextStep state={{ kind: 'next', text: mayQuote && canQuote(design) ? 'make the quotation, or show the counter to the customer.' : 'show the counter to the customer.' }}
          action={
            <span className={styles.buttons}>
              {mayQuote && canQuote(design) && <Button variant="primary" icon={<FileText />} loading={making} onClick={() => void make(design)}>Make quotation</Button>}
              <Button onClick={() => void navigate(`/site-designs/${design.id}#show`)}>Show to customer</Button>
              <Button variant="ghost" onClick={() => void navigate('/site-designs')}>Back to the counters</Button>
            </span>
          } />
      )}
      <div className={styles.frame}>
        <Workspace label="Controls"
          preview={
            <CounterStage unit={look ?? sceneFor(draft ?? unit)} glass={glass} library={library} themeId={null} open={open} picked={boxes ? picked : pick} levelName={(s) => names[s] ?? ''}
              onLevel={tap} chosen={hit} refused={refused} onChoose={(to) => choose(landed.current ?? to)} drag={drag}
              turn={(h) => counterTurn(() => form.getValues(COUNTER), env, h, dragTo)} nameThing={(h) => nameOf(h, unit, library, lengthUnit)}
              onShelfDrag={(shelf, mm) => setDraft(moveShelf(unit, env, shelf, mm).unit)} onShelfMoved={() => { if (draft) apply(draft) }}>
              <div className={styles.over}>
                {open === null ? (
                  editName && <Button variant="primary" className={styles.gold} data-land="shelf" icon={<Pencil />} onClick={() => go(pick)}>{editName}</Button>
                ) : (
                  <>
                    <Button className={styles.dark} icon={<ArrowLeft />} onClick={() => go(null)} aria-label={back}><span className={styles.back}>{whole === 'niche' ? back : <>Back<span className={styles.toCounter}> to the {whole}</span></>}</span></Button>
                    <h1 className={styles.title} tabIndex={-1} data-land="shelf" aria-live="polite" aria-label={of ? `${names[open]}${of}` : undefined}>{names[open]}{of && <span className={styles.toCounter}>{of}</span>}</h1>
                    {order.length > 1 && (
                      <span className={styles.nextTo}>
                        <Button className={styles.dark} iconOnly icon={<ChevronLeft />} aria-label={index > 0 ? `Go to ${names[order[index - 1]!]}` : 'This is the first one'} disabled={index === 0} onClick={() => go(order[index - 1]!)} />
                        <Button className={styles.dark} iconOnly icon={<ChevronRight />} aria-label={index < order.length - 1 ? `Go to ${names[order[index + 1]!]}` : 'This is the last one'} disabled={index === order.length - 1} onClick={() => go(order[index + 1]!)} />
                      </span>
                    )}
                  </>
                )}
                <span className={styles.history}>
                  <Button className={styles.dark} iconOnly icon={<Undo2 />} aria-label="Undo" title="Undo" disabled={!history.undo} onClick={() => { onRead(); history.onUndo() }} />
                  <Button className={styles.dark} iconOnly icon={<Redo2 />} aria-label="Redo" title="Redo" disabled={!history.redo} onClick={() => { onRead(); history.onRedo() }} />
                </span>
              </div>
              {open === null && <ShelfPills named={named} value={picked} onPick={(shelf) => (boxes ? tap(shelf) : setPicks([shelf]))} />}
              <Message message={message} onClose={onRead} />
            </CounterStage>
          }
          editor={
            <div ref={top} className={styles.controls} tabIndex={-1}>
              {open === null ? (
                <WholePanel edit={edit} picks={picked} onPicks={setPicks} onRemoveShelf={askRemoveShelf}
                  name={
                    <>
                      <Field label="Counter name" error={form.formState.errors.floorName?.message}><Input {...form.register('floorName')} maxLength={60} /></Field>
                      {(design || party) && (
                        <p className={styles.whose}>
                          <span>{design && `${designNo(design)} · `}{design?.isShared ? 'Ready-made, for everyone' : <>For <strong>{design?.partyName ?? partyName ?? (party?.customerId ? 'a customer' : 'a lead')}</strong></>}</span>
                          {!design && <Button variant="ghost" size="sm" aria-label="Change whose counter it is" onClick={() => setAsking('change')}>Change</Button>}
                        </p>
                      )}
                    </>
                  } />
              ) : hit && changing ? <ChangePanel edit={edit} hit={hit} onHit={setChosen} onClose={() => setChanging(false)} /> : (
                <>
                  {card || (things.length > 0 && (
                    // One row that slides sideways, where the tiles would else start: every thing by name, for the keyboard and for finding it.
                    <div className={styles.found} role="group" aria-label={title(here(names[open]))}>
                      <span className={styles.hint}>{title(here(names[open]))}</span>
                      {things.map((t) => <Button key={JSON.stringify(t.hit)} size="sm" onClick={() => choose(t.hit)}>{t.name}</Button>)}
                    </div>
                  ))}
                  <ShelfPanel key={open} edit={edit} shelf={open} on={hit?.base} propTypes={options.propTypes} onRemoveBase={askRemoveBase} />
                </>
              )}
            </div>
          } />
      </div>
      </div>
      <SaveBar compact dirty={dirty} canSave={dirty} saving={saving} saveLabel="Save" note={design && !dirty ? 'All saved' : undefined} />
      {removing && !!asked && (
        <Dialog open onOpenChange={(o) => !o && setRemoving(null)} title={'shelf' in removing ? `Remove ${names[removing.shelf]}?` : 'Remove this base?'}
          description={`${count(asked, 'thing')} ${asked === 1 ? 'stands' : 'stand'} on it.`}
          footer={
            <>
              <Button variant="danger" onClick={() => ('shelf' in removing ? takeShelf(removing.shelf, 'remove') : takeBase(removing.base, 'remove'))}>Remove all</Button>
              <Button variant="primary" data-first onClick={() => ('shelf' in removing ? takeShelf(removing.shelf, 'down') : takeBase(removing.base, 'down'))}>
                {'shelf' in removing ? `Put them on ${removing.shelf === 1 && whole === 'board' ? 'the flat part' : names[removing.shelf - 1]}` : isInside(names[open ?? 0]) ? `Put them in the ${wordOf(names[open ?? 0])}` : `Put them on the ${wordOf(names[open ?? 0])}`}
              </Button>
            </>
          } />
      )}
    </form>
  )
}

/** A saved counter in the form: each tray a thing of its own. */
function valuesOf(d: ShopDesign, options: ShopDesignOptions): SiteDesignValues {
  const v = toValues(d, null)
  return { ...v, freeUnits: v.freeUnits.map((u) => singleTrays(u, { glass: options.unitTypes.find((t) => t.id === u.unitTypeId)?.glass ?? 'Front' })) }
}

const canQuote = (d: ShopDesign) => d.canMakeQuotation && hasLinesToQuote(d.freeUnits, null)

/** The scene compares units by identity, so the same values give the same object. */
const scenes = new WeakMap<UnitValues, ReturnType<typeof sceneOf>>()
function sceneFor(u: UnitValues) {
  const known = scenes.get(u) ?? sceneOf(u)
  scenes.set(u, known)
  return known
}

const shelfOfHit = (u: UnitValues, { base, tray, placement }: GroupHit) => groundShelf(base !== undefined ? { onBase: base + 1 } : (tray !== undefined ? u.trays[tray] : u.placements[placement ?? -1])!, u.bases)
const stands = (u: UnitValues, { base, tray, placement, piece = 0 }: GroupHit) =>
  (base !== undefined ? !!u.bases[base] : tray !== undefined ? !!u.trays[tray] : piece < (u.placements[placement ?? -1]?.quantity ?? 0))
