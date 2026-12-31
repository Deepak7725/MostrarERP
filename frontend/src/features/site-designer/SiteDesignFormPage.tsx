import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useFieldArray, useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowDown, ArrowUp, LayoutTemplate, Plus, Store, Trash2, Warehouse } from 'lucide-react'
import {
  Breadcrumbs, Button, Field, Input, NextStep, Notice, NumberInput, PageHeader, SaveBar, Select, Tabs, TabsContent,
  TabsList, TabsTrigger, Textarea, useRememberedTab, useToast, Workspace, WorkspaceGroupHead,
} from '../../shared/ui'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { getCustomer } from '../crm/customersApi'
import { getLead } from '../crm/leadsApi'
import { PartyPicker } from '../quotations/QuotationFormPage'
import { FloorPlan, type FloorPlanUnit } from './plan/FloorPlan'
import { ColourField, FloorSection, LookSection } from './LookFields'
import { LengthField, LengthUnitSelect } from '../../shared/length/LengthField'
import { useLengthUnit } from '../../shared/length/lengthUnit'
import { DesignViews } from './scene/DesignViews'
import { useGroupDrag } from './props/useGroupDrag'
import { fromValues, type Library } from './scene/look'
import { planUnits } from './plan/units'
import { UnitsPanel, type UnitRef } from './UnitsPanel'
import { duplicateUnit } from './duplicateUnit'
import { pathOf, useUnitMoves } from './useUnitMoves'
import { ArrangeDialog } from './props/ArrangeDialog'
import { PropsPanel } from './props/PropsPanel'
import { PropCount } from './props/PropCount'
import { followItem, itemOf, type OpenItem } from './props/openItem'
import { unitAt } from './props/copyProps'
import type { UnitPath } from './props/props'
import { followUnit, pickUnit, type PickedUnit } from './pickedUnit'
import { RoomTemplateDialog } from './RoomTemplateDialog'
import { DEFAULT_ROOM_HEIGHT_MM, type RoomWall } from './plan/rooms'
import {
  designNo, getSiteDesign, getSiteDesignOptions, OPENING_TYPES, SITE_DESIGN_OPTIONS_KEY, siteDesignKey, type ShopDesign, type ShopDesignOptions,
} from './siteDesignsApi'
import { newOpening, newWall, numeric, PANEL_SIZE, siteDesignSchema, toNumber, toValues, type SiteDesignValues } from './siteDesignSchema'
import { useNoStickOut } from './stickOut'
import { useDesignSave } from './useDesignSave'
import { CounterEditor } from './counter/CounterEditor'
import { useDesignHistory } from './useDesignHistory'
import { EasyShopDialog } from './easy/EasyShopDialog'
import { LockedRevision } from './LockedRevision'
import styles from './SiteDesigns.module.css'
import { count } from '../../shared/lib/count'
import { RecordError } from '../../shared/records/RecordError'

interface Party {
  customerId: number | null
  leadId: number | null
  name: string
  code: string
  showrooms: { id: number; name: string }[]
}

/**
 * New shop design (/site-designs/new, optionally ?customerId= or ?leadId=) or edit the working revision
 * (/site-designs/:id/edit). Decided 26 Nov 2026: the walls table on the left, the plan on the right, redrawn as you type;
 * a Units tab beside the walls (task D.3) with the same plan, where free-standing units can be dragged.
 */
export function SiteDesignFormPage() {
  const { id } = useParams()
  const [search] = useSearchParams()
  const designId = id ? Number(id) : null
  const [picked, setPicked] = useState<{ customerId: number | null; leadId: number | null } | null>(() => {
    const customerId = Number(search.get('customerId')) || null
    const leadId = Number(search.get('leadId')) || null
    return customerId || leadId ? { customerId, leadId } : null
  })
  const { data: options, isLoadingError: optionsFailed, error: optionsError } = useQuery({ queryKey: SITE_DESIGN_OPTIONS_KEY, queryFn: ({ signal }) => getSiteDesignOptions(signal) })
  const { data: design, isLoadingError: designFailed, error: designError } = useQuery({
    queryKey: siteDesignKey(designId ?? 0),
    queryFn: ({ signal }) => getSiteDesign(designId!, signal),
    enabled: designId !== null,
  })
  // Task F.27: saving a new design moves to its edit address but keeps the same editor (3D view, camera, tab) on screen.
  const [madeId, setMadeId] = useState<number | null>(null)
  const [holding, setHolding] = useState(false) // task F.33: unsaved changes this device has no room to keep are only in the editor
  // Task K.2: a counter has its own editor. The same page draws both, so saving a new one keeps the editor on screen.
  const newCounter = useLocation().pathname.endsWith('/counter/new')
  const isCounter = design ? !!design.isCounter : newCounter
  const target = design ? { customerId: design.customerId, leadId: design.leadId } : picked
  const { data: read, isLoadingError: partyFailed, error: partyError } = useQuery({
    queryKey: ['site-designs', 'party', target?.customerId ?? 0, target?.leadId ?? 0],
    queryFn: async ({ signal }): Promise<Party> => {
      if (target!.customerId) {
        const c = await getCustomer(target!.customerId, signal)
        return { customerId: c.id, leadId: null, name: c.businessName, code: c.code, showrooms: c.showrooms }
      }
      const l = await getLead(target!.leadId!, signal)
      return { customerId: null, leadId: l.id, name: l.businessName, code: l.number, showrooms: [] }
    },
    enabled: target !== null && !isCounter && (designId === null || design !== undefined),
    gcTime: 0, // never start the form from an old copy of the customer (a showroom added a minute ago must show)
  })

  // The customer changed by someone else: the last one stays while the new one loads, or the open editor and its boxes would go.
  const [last, setLast] = useState<{ id: number; party: Party } | null>(null)
  if (read && designId !== null && (last?.party !== read || last.id !== designId)) setLast({ id: designId, party: read })
  const party = read ?? (designId !== null && last?.id === designId ? last.party : undefined)

  // Task F.32: a refresh in the background that fails (the connection dropped) never closes an open editor.
  if ((optionsFailed && !options) || (designFailed && !design) || (partyFailed && !party)) {
    return <RecordError title="Could not load this shop design" error={optionsError ?? designError ?? partyError} />
  }
  if (!options || (designId !== null && !design)) return <PageSkeleton />
  if (design && !design.canEdit && !holding) {
    return <LockedRevision key={design.id} design={design} />
  }
  if (isCounter) {
    return (
      <CounterEditor key={designId !== null && designId !== madeId ? designId : 'new'} design={design ?? null} party={target} options={options} onMade={setMadeId} onHolding={setHolding} />
    )
  }
  if (!target) {
    return (
      <PartyPicker
        onPick={setPicked}
        list={{ label: 'Site designs', to: '/site-designs' }}
        title="New shop design"
        description="Whose shop is it? A lead can have a design before it becomes a customer."
      />
    )
  }
  if (!party) return <PageSkeleton />
  return (
    <DesignForm
      key={designId !== null && designId !== madeId ? designId : `new-${party.customerId}-${party.leadId}`}
      design={design ?? null}
      party={party}
      options={options}
      onChangeParty={design ? null : () => setPicked(null)}
      onMade={setMadeId}
      onHolding={setHolding}
    />
  )
}

function DesignForm({ design: latest, party, options, onChangeParty, onMade, onHolding }: {
  design: ShopDesign | null
  party: Party
  options: ShopDesignOptions
  onChangeParty: (() => void) | null
  onMade: (id: number) => void
  onHolding: (holding: boolean) => void
}) {
  useLengthUnit() // redraw the sizes in the plan and warnings when the unit changes
  const navigate = useNavigate()
  const joinedVersion = (useLocation().state as { joinedVersion?: number } | null)?.joinedVersion // task K.6: counters were just put in
  const toast = useToast()
  // The last tab used is kept for the next design; a new design starts on Shop (UX task, 9 Dec 2026).
  const [lastTab, rememberTab] = useRememberedTab('site-design-edit', 'walls')
  const [tab, showTab] = useState(latest ? lastTab : 'shop')
  const [previewOnly, setPreviewOnly] = useState(false) // task F.29: the boxes are put away for a bigger picture
  const setTab = (next: string) => {
    showTab(next)
    rememberTab(next)
  }
  // Task F.41: all tabs share one scroll, so another tab or unit starts at the top of the boxes. Narrower than 900 px the page
  // itself scrolls: only back up, so the picture and the tabs stay in view.
  const boxesTop = useRef<HTMLDivElement>(null)
  const [toTop, setToTop] = useState(0)
  const showTop = () => setToTop((n) => n + 1)
  useEffect(() => {
    const top = boxesTop.current
    if (!toTop || !top) return
    top.parentElement!.scrollTop = 0
    if (top.getBoundingClientRect().top < parseFloat(getComputedStyle(top).scrollMarginTop)) top.scrollIntoView?.({ block: 'start' })
  }, [toTop])
  // Task D.22: the unit whose box is open (tap it on the plan or its pencil) and the wall being worked on (highlighted).
  const [editingUnit, setEditingUnit] = useState<UnitRef | null>(null)
  const [activeWall, setActiveWall] = useState<number | null>(null)
  const [templating, setTemplating] = useState(false)
  const [drawn, setDrawn] = useState(0) // task F.40: each room drawn from a template opens the 3D view
  const [wallsSwapped, setWallsSwapped] = useState(0) // a new Units tab then: its lists do not see their walls being replaced
  const [picked, setPicked] = useState<PickedUnit | null>(null) // the unit on the Props tab, outlined in 3D
  const [listed, setListed] = useState(0) // task F.41: goes up with each pick in a list
  const [arranging, setArranging] = useState<{ unit: UnitPath; index: number } | null>(null) // task F.52: the row in the Arrange box
  const [openItem, setOpenItem] = useState<OpenItem | null>(null) // task F.28: the one line open on the Props tab
  const form = useForm<SiteDesignValues>({
    resolver: zodResolver(siteDesignSchema),
    defaultValues: toValues(latest, party.showrooms[0]?.id ?? null, options.themes.find((t) => t.isActive)?.id ?? null),
  })
  const walls = useFieldArray({ control: form.control, name: 'walls', keyName: 'key' })
  const watched = useWatch({ control: form.control, name: 'walls' })
  const watchedFree = useWatch({ control: form.control, name: 'freeUnits' })
  const watchedAll = useWatch({ control: form.control })
  const library: Library = { colours: options.colours, themes: options.themes, backdrops: options.backdrops, props: options.props, baseTypes: options.baseTypes, trayTypes: options.trayTypes, counterLook: latest?.counterLook }
  const guard = useNoStickOut(form, options.unitTypes, options.props)
  const { check: keepsInside, restart } = guard
  const groupDrag = useGroupDrag(form, options.unitTypes, options.props, keepsInside) // task F.15: drag trays and props in 3D
  const [easy, setEasy] = useState(false) // task F.53: the Make my shop box
  const [face, setFace] = useState({ wall: 0, n: 0 }) // task F.53: the wall the 3D view turns to
  const showWall = (wall: number) => setFace((f) => ({ wall, n: f.n + 1 }))
  const [wallTapped, setWallTapped] = useState<{ wall: number; n: number } | null>(null)
  const history = useDesignHistory(form, watchedAll, () => {
    restart()
    setEditingUnit(null)
    setOpenItem(null)
  })
  const moves = useUnitMoves(form, options.unitTypes, keepsInside)
  const removeThing: typeof groupDrag.onRemove = (hit, one) => {
    groupDrag.onRemove(hit, one)
    if (!one) setOpenItem(null) // the lines after it have moved up
  }
  // Task F.33: units before it may be removed and walls moved: the Props tab stays on the same unit, never on the one that took its place.
  const all = watchedAll as SiteDesignValues
  const setPropUnit = (path: UnitPath | null) => setPicked(path && pickUnit(form.getValues(), path))
  /** Task F.41: a unit picked in a list is the one the 3D buttons act on. */
  const pickInList = (path: UnitPath) => {
    setPropUnit(path)
    setOpenItem(null)
    setListed((n) => n + 1)
  }
  const followed = picked && followUnit(all, picked)
  if (followed !== picked) setPicked(followed)
  const propUnit = followed?.path ?? null
  const openNow = openItem && propUnit && followItem(openItem, unitAt(all, propUnit)?.[`${openItem.kind}s`] ?? [])
  if (openNow !== openItem) setOpenItem(openNow || null)
  const propUnitNow = useRef(propUnit) // for an Undo tapped later
  useEffect(() => { propUnitNow.current = propUnit })
  /** Task F.37: the open line follows what went up or down a level. */
  const moveLevel: typeof groupDrag.onLevel = (hit, way, follow) => groupDrag.onLevel(hit, way, (to, from) => {
    follow(to, from)
    const [item, was] = [itemOf(to), itemOf(from)]
    if (propUnitNow.current === to.unit) setOpenItem((open) => (open && item && open.kind === was?.kind && open.index === was.index ? { ...item, jump: Date.now() } : open))
  })
  const e = form.formState.errors
  // Task F.35: only typing re-checks a box; Fill, a drop-down, a bin or Undo left the old message, on whatever line now had that number.
  const recheck = useEffectEvent(() => { if (e.walls || e.freeUnits) void form.trigger(['walls', 'freeUnits']) })
  useEffect(() => recheck(), [watched, watchedFree])
  /** Task F.33: says what is wrong and where, and opens the tab (and on Props the unit and the line) with the box. */
  const showProblem = (path: string, message: string, setProblem: (text: string) => void) => {
    const v = form.getValues()
    const unit = /^(walls\.\d+\.units|freeUnits)\.\d+/.exec(path)?.[0] as UnitPath | undefined
    const line = /\.(placement|base|tray)s(?:\.(\d+))?/.exec(path)
    const wall = /^walls\.(\d+)/.exec(path)
    const where = unit ? unitAt(v, unit)?.code || unitAt(v, unit)?.name : wall && (v.walls[Number(wall[1])]?.name || `Wall ${Number(wall[1]) + 1}`)
    setProblem(`Not saved. Your changes are still here. ${where ? `${where}: ` : ''}${message}`)
    if (!(path.split('.')[0]! in v)) return // not a box of this form
    setPreviewOnly(false)
    if (unit && line) {
      setPropUnit(unit)
      setOpenItem(line[2] ? { kind: line[1] as OpenItem['kind'], index: Number(line[2]), jump: Date.now() } : null)
    }
    setTab(unit && line ? 'props' : unit || path === 'freeUnits' ? 'units' : wall || path === 'walls' ? 'walls' : 'shop')
  }

  const { design, dirty, submit, notices } = useDesignSave({
    form, latest, party, watchedAll, history, guard, onFilled: () => setEditingUnit(null), showProblem, onMade, onHolding,
  })

  const plan = (watched ?? []).map((w) => ({
    name: w.name ?? '',
    lengthMm: Number(w.lengthMm) || 0,
    cornerDegrees: Number(w.cornerDegrees) || 90,
    openings: (w.openings ?? []).map((o) => ({ type: o.type ?? '', name: o.name || null, fromLeftMm: Number(o.fromLeftMm) || 0, widthMm: Number(o.widthMm) || 0, fromFloorMm: Number(o.fromFloorMm) || 0, heightMm: Number(o.heightMm) || null })),
  }))
  const wallUnits = (watched ?? []).map((w) => (w.units ?? []).map(numeric))
  const freeUnits = (watchedFree ?? []).map(numeric)
  const { layout, shapes } = planUnits(plan.map((w, i) => ({ ...w, units: wallUnits[i]! })), freeUnits, options.unitTypes)
  const scene = fromValues(watchedAll as SiteDesignValues)
  // Task E.4: a template replaces all walls at once; the toast's Undo puts the old ones back (nothing is saved until Save).
  const templateWalls = (room: RoomWall[], heightMm: number) => room.map((r, k) => ({
    ...newWall(k, undefined),
    name: r.name,
    lengthMm: r.lengthMm,
    heightMm,
    cornerDegrees: r.cornerDegrees,
    openings: r.entrance ? [{ ...newOpening(), type: 'Entrance' as const, name: 'Entrance', ...r.entrance }] : [],
  }))
  const swapWalls = (to: SiteDesignValues['walls']) => { walls.replace(to); setWallsSwapped((n) => n + 1) }
  const applyTemplate = (room: RoomWall[], heightMm: number) => {
    const before = form.getValues('walls')
    swapWalls(templateWalls(room, heightMm))
    setTemplating(false)
    setActiveWall(null)
    // Task F.40: on to the next step: the Units tab beside the room in 3D.
    setTab('units')
    setPreviewOnly(false)
    setDrawn((n) => n + 1)
    if (before.length > 0) {
      toast({ tone: 'info', title: `${count(before.length, 'wall')} replaced`, action: { label: 'Undo', onClick: () => swapWalls(before) } })
    }
  }

  // Task F.53: the whole shop at once, with one Undo (in the message, and the arrow that stays).
  const useShop = (made: SiteDesignValues) => {
    const before = structuredClone(form.getValues())
    const had = before.walls.reduce((n, w) => n + w.units.length, before.freeUnits.length)
    const put = (v: SiteDesignValues) => {
      form.reset(structuredClone(v), { keepDefaultValues: true })
      restart()
      setPropUnit(null)
      setOpenItem(null)
      setActiveWall(null)
      setWallsSwapped((n) => n + 1)
    }
    put(made)
    setEasy(false)
    setTab('units')
    setPreviewOnly(false)
    setDrawn((n) => n + 1)
    if (had > 0) toast({ tone: 'info', title: `${count(had, 'unit')} replaced`, action: { label: 'Undo', onClick: () => put(before) } })
  }

  const emptyButtons = (
    <span className={styles.emptyButtons}>
      <Button variant="primary" className={styles.bigButton} icon={<Store />} onClick={() => setEasy(true)}>Make my shop</Button>
      {/* Task K.6: only while nothing is typed: leaving would lose it. */}
      {!dirty && <Button icon={<Warehouse />} onClick={() => void navigate(`/site-designs/join?${design ? `shop=${design.id}` : party.customerId ? `customerId=${party.customerId}` : `leadId=${party.leadId}`}`)}>Use my counters</Button>}
      <Button variant="ghost" icon={<LayoutTemplate />} onClick={() => setTemplating(true)}>Start from a template</Button>
    </span>
  )

  const refOfUnit = (u: FloorPlanUnit) => (u.freeIndex !== undefined ? { wall: -1, index: u.freeIndex } : { wall: u.wallIndex!, index: u.unitIndex! })
  const unitPath = (u: FloorPlanUnit) => pathOf(refOfUnit(u))

  // Removing a wall (with its units) happens at once; the toast's Undo puts it back (nothing is saved until Save).
  const removeWall = (i: number) => {
    const before = form.getValues(`walls.${i}`)
    const units = before.units?.length ?? 0
    walls.remove(i)
    toast({
      tone: 'info',
      title: `${before.name || `Wall ${i + 1}`} removed`,
      description: units > 0 ? `With its ${count(units, 'unit')}.` : undefined,
      action: { label: 'Undo', onClick: () => walls.insert(i, before) },
    })
  }

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'Site designs', to: '/site-designs' },
          ...(design ? [{ label: designNo(design), to: `/site-designs/${design.id}` }] : []),
          { label: design ? 'Edit' : 'New shop design' },
        ]}
      />
      <PageHeader title={design ? `Edit ${designNo(design)}` : 'New shop design'} description={`${party.code} · ${party.name}`} compact />
      <form
        onSubmit={submit}
        noValidate
      >
        {notices}
        {design && joinedVersion === design.version && !dirty && (
          <NextStep state={{ kind: 'next', text: 'tap a piece, then drag it to its place. Then Save.' }} action={<Button onClick={() => void navigate(`/site-designs/${design.id}`)}>The places are fine</Button>} />
        )}
        {arranging && form.getValues(`${arranging.unit}.placements` as `freeUnits.0.placements`)?.[arranging.index] && (
          <ArrangeDialog form={form} path={arranging.unit} index={arranging.index} unitTypes={options.unitTypes} library={library} check={keepsInside} onClose={() => setArranging(null)} />
        )}
        {templating && (
          <RoomTemplateDialog existing={walls.fields.length} heightMm={Number(form.getValues('walls.0.heightMm')) || null}
            onClose={() => setTemplating(false)} onUse={applyTemplate}
            preview={(room, heightMm) => fromValues({ ...form.getValues(), walls: templateWalls(room, heightMm) })}
            library={library} unitTypes={options.unitTypes} />
        )}
        {easy && (
          <EasyShopDialog values={form.getValues()} drawWalls={(room) => templateWalls(room, Number(form.getValues('walls.0.heightMm')) || DEFAULT_ROOM_HEIGHT_MM)}
            unitTypes={options.unitTypes} library={library} propTypes={options.propTypes} onClose={() => setEasy(false)} onUse={useShop} />
        )}
        {/* While a save is on its way nothing can be changed, or that change would be lost. */}
        <div inert={form.formState.isSubmitting}>
        <Tabs value={tab} onValueChange={(next) => { setTab(next); setWallTapped(null); showTop() }}>
          <Workspace
            label="Shop design editor"
            previewOnly={previewOnly}
            head={
              <TabsList aria-label="Shop design editor">
                <TabsTrigger value="shop">Shop</TabsTrigger>
                <TabsTrigger value="walls">Walls & openings</TabsTrigger>
                <TabsTrigger value="units">Units</TabsTrigger>
                <TabsTrigger value="props">Props</TabsTrigger>
              </TabsList>
            }
            editor={
              <>
                <div ref={boxesTop} className={styles.unitsTop} />
                <TabsContent value="shop" className={styles.formCards}>
                  <section className={styles.shopSection} aria-label="Shop">
                    <div className={styles.formGrid}>
                      <div className={`${styles.chosen} ${styles.full}`}>
                        <span className={styles.person}>
                          <strong>{party.name}</strong>
                          <span className={styles.meta}>{party.customerId ? 'Customer' : 'Lead'} · {party.code}</span>
                        </span>
                        {onChangeParty && <Button variant="ghost" size="sm" onClick={onChangeParty}>Change</Button>}
                      </div>
                      <Field label="Floor" required hint="For example First floor." error={e.floorName?.message}>
                        <Input {...form.register('floorName')} />
                      </Field>
                      {party.customerId && (
                        <Field label="Showroom" error={e.showroomId?.message}>
                          <Select key={party.customerId} {...form.register('showroomId')}>
                            <option value="">None</option>
                            {party.showrooms.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </Select>
                        </Field>
                      )}
                      {options.canAssign && (
                        <Field label="Salesperson" error={e.assignedToId?.message}>
                          <Select {...form.register('assignedToId')}>
                            <option value="">{design ? 'Keep as it is' : 'Me'}</option>
                            {options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </Select>
                        </Field>
                      )}
                      <LengthUnitSelect />
                      <Field label="Notes" className={styles.full} error={e.notes?.message}>
                        <Textarea rows={2} {...form.register('notes')} />
                      </Field>
                    </div>
                  </section>
                  <LookSection form={form} library={library} />
                  <FloorSection form={form} library={library} />
                </TabsContent>
                <TabsContent value="walls">
                  <p className={styles.meta}>
                    Go round the room in order, the shop front too. Corner = the angle inside the room to the next wall: 90 for a normal corner,
                    270 where it sticks into the room.
                  </p>
                  {typeof e.walls?.message === 'string' && <Notice tone="bad">{e.walls.message}</Notice>}
                  <ol className={styles.walls}>
                    {walls.fields.map((row, i) => (
                      <WallRow
                        key={row.key}
                        form={form}
                        index={i}
                        count={walls.fields.length}
                        library={library}
                        onMove={(to) => walls.move(i, to)}
                        onActive={() => setActiveWall(i)}
                        onRemove={() => removeWall(i)}
                      />
                    ))}
                  </ol>
                  <div className={styles.addRow}>
                    <Button variant="secondary" icon={<Plus />} onClick={() => walls.append(newWall(walls.fields.length, form.getValues(`walls.${walls.fields.length - 1}`)))}>
                      Add wall
                    </Button>
                    <Button variant={walls.fields.length ? 'ghost' : 'primary'} icon={<LayoutTemplate />} onClick={() => setTemplating(true)}>
                      Start from a template
                    </Button>
                  </div>
                </TabsContent>
                <TabsContent value="units">
                  <UnitsPanel check={keepsInside} key={wallsSwapped} fromTop={wallsSwapped > 0} form={form} unitTypes={options.unitTypes} library={library} warnings={{ wall: layout.wallWarnings, free: layout.freeWarnings }}
                    editing={editingUnit} onEditing={setEditingUnit} onActiveWall={setActiveWall} onPick={(u) => pickInList(pathOf(u))}
                    onEasy={() => setEasy(true)} onShow={showWall} tapped={wallTapped} />
                </TabsContent>
                <TabsContent value="props" className={styles.formCards}>
                  <PropsPanel form={form} unitTypes={options.unitTypes} library={library} propTypes={options.propTypes} unit={propUnit} onUnit={(u) => { pickInList(u); showTop() }} check={keepsInside}
                    open={openItem} onOpen={(unit, item) => { if (item && unit !== propUnit) setPropUnit(unit); setOpenItem(item) }} onRemove={(unit, { kind, index }) => removeThing({ unit, [kind]: index, rotationY: 0 })} onArrange={(unit, index) => setArranging({ unit, index })} />
                  <PropCount placements={scene.walls.flatMap((w) => w.units).concat(scene.freeUnits).flatMap((u) => u.placements)} library={library} themeId={scene.themeId}
                    bases={scene.walls.flatMap((w) => w.units).concat(scene.freeUnits).flatMap((u) => u.bases ?? [])}
                    trays={scene.walls.flatMap((w) => w.units).concat(scene.freeUnits).flatMap((u) => u.trays ?? [])} />
                </TabsContent>
              </>
            }
            preview={
              <DesignViews
                fill
                alone={previewOnly}
                onAlone={setPreviewOnly}
                show3d={drawn}
                emptyAction={emptyButtons}
                history={history}
                face={face}
                onWall={(wall) => { // task F.53: that wall's pictures
                  setTab('units')
                  setActiveWall(wall)
                  showWall(wall)
                  setWallTapped((t) => ({ wall, n: (t?.n ?? 0) + 1 }))
                }}
                behindDialog={easy || templating || editingUnit !== null || arranging !== null}
                plan={
                  <FloorPlan
                    walls={plan}
                    units={shapes}
                    floor={scene}
                    active={activeWall}
                    emptyAction={emptyButtons}
                    onOpenUnit={(u) => {
                      setTab('units')
                      setEditingUnit(refOfUnit(u))
                      if (u.wallIndex !== undefined) setActiveWall(u.wallIndex)
                    }}
                    onDuplicate={(u) => {
                      const copy = duplicateUnit(form, toast, options.unitTypes, keepsInside, refOfUnit(u))
                      if (copy && copy.wall >= 0) setActiveWall(copy.wall)
                      return copy && (copy.wall < 0 /* keys as planUnits makes them */ ? `f${copy.index}` : `w${copy.wall}-${copy.index}`)
                    }}
                    onRemove={(u) => moves.in3d.remove(unitPath(u))}
                    onMoveFree={moves.moveFree}
                    onMoveWall={moves.moveWall}
                    onTurnFree={moves.turnFree}
                    onDragStart={(u) => moves.start(unitPath(u))}
                    onDragEnd={(u) => moves.end(unitPath(u))}
                  />
                }
                shop={scene}
                onDrag={{ ...groupDrag, onRemove: removeThing, onLevel: moveLevel, onArrange: ({ unit, placement }) => setArranging({ unit, index: placement! }) }}
                unitMoves={{ ...moves.in3d, listed, pick: followed?.pick, remove: (u) => { moves.in3d.remove(u); setPropUnit(null); setOpenItem(null) } }}
                pickedUnit={tab === 'props' || tab === 'units' ? propUnit : null}
                onPick={(u, thing) => { // task F.18: a tap on a unit in 3D opens its props; task F.28: on a prop, tray or base, that line
                  const item = thing && itemOf(thing)
                  if (!item && (u !== propUnit || tab !== 'props')) showTop() // a line scrolls to itself
                  setPropUnit(u)
                  setTab('props')
                  setOpenItem(item && { ...item, jump: Date.now() })
                }}
                library={library}
                unitTypes={options.unitTypes}
                eyeHeightMm={options.eyeHeightMm}
                onPlacements={(i, k, next) => form.setValue(`walls.${i}.units.${k}.placements`, next, { shouldDirty: true })}
                onMoveBase={(i, k, b, fromLeftMm, next) => { // task E.8c
                  form.setValue(`walls.${i}.units.${k}.bases.${b}.fromLeftMm`, fromLeftMm, { shouldDirty: true })
                  form.setValue(`walls.${i}.units.${k}.placements`, next, { shouldDirty: true })
                }}
              />
            }
          />
        </Tabs>
        </div>
        <SaveBar
          compact
          dirty={dirty}
          canSave={dirty || !design}
          saving={form.formState.isSubmitting}
          saveLabel={design ? 'Save draft' : 'Save shop design'}
          onCancel={() => void navigate(design ? `/site-designs/${design.id}` : '/site-designs')}
        />
      </form>
    </>
  )
}

/** One wall: name, length, height, corner, move and remove, with its openings below. */
function WallRow({ form, index: i, count, library, onMove, onActive, onRemove }: {
  form: UseFormReturn<SiteDesignValues>
  index: number
  count: number
  library: Library
  onMove: (to: number) => void
  onActive: () => void
  onRemove: () => void
}) {
  const openings = useFieldArray({ control: form.control, name: `walls.${i}.openings`, keyName: 'key' })
  const err = form.formState.errors.walls?.[i]
  const name = useWatch({ control: form.control, name: `walls.${i}.name` }) || `Wall ${i + 1}`
  const num = { setValueAs: toNumber }
  const shopWall = useWatch({ control: form.control, name: 'wallColourId' })
  const panel = useWatch({ control: form.control, name: `walls.${i}.panelStyle` }) ?? 'None'
  // Task D.18: a new fluted or panelled finish starts over the whole wall at the usual width for its style.
  function startPanel(style: string) {
    if (style !== 'Fluted' && style !== 'Panelled') return
    form.setValue(`walls.${i}.panelSizeMm`, PANEL_SIZE[style], { shouldDirty: true })
    if (!(Number(form.getValues(`walls.${i}.panelWidthMm`)) > 0)) {
      form.setValue(`walls.${i}.panelFromLeftMm`, 0, { shouldDirty: true })
      form.setValue(`walls.${i}.panelWidthMm`, Number(form.getValues(`walls.${i}.lengthMm`)) || 0, { shouldDirty: true })
    }
  }

  return (
    <li className={styles.wall} onFocusCapture={onActive} onPointerDownCapture={onActive}>
      <WorkspaceGroupHead className={styles.wallHead}>
        <span className={styles.wallNo} aria-hidden="true">{i + 1}</span>
        <div className={styles.wallFields}>
          <Field label="Wall name" className={styles.wallName} error={err?.name?.message}>
            <Input {...form.register(`walls.${i}.name`)} />
          </Field>
          <LengthField form={form} name={`walls.${i}.lengthMm`} label="Length" error={err?.lengthMm?.message} />
          <LengthField form={form} name={`walls.${i}.heightMm`} label="Height" error={err?.heightMm?.message} />
          <Field label="Corner (°)" error={err?.cornerDegrees?.message}>
            <NumberInput inputMode="numeric" {...form.register(`walls.${i}.cornerDegrees`, num)} />
          </Field>
        </div>
        <span className={styles.wallActions}>
          <Button variant="ghost" size="sm" icon={<ArrowUp />} aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => onMove(i - 1)} />
          <Button variant="ghost" size="sm" icon={<ArrowDown />} aria-label={`Move ${name} down`} disabled={i === count - 1} onClick={() => onMove(i + 1)} />
          <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name}`} onClick={onRemove} />
        </span>
      </WorkspaceGroupHead>
      <div className={styles.wallFinish}>
        <ColourField form={form} name={`walls.${i}.colourId`} label={`Finish of ${name}`} surface="Wall" part="wall" library={library} fallbackId={shopWall} fallbackLabel="Shop walls" />
        <div className={styles.openingFields}>
          <Field label="Fluted or panelled" hint="Full height, in the wall's finish" error={err?.panelStyle?.message}>
            <Select {...form.register(`walls.${i}.panelStyle`, { onChange: (ev) => startPanel(ev.target.value) })}>
              <option value="None">Plain</option>
              <option value="Fluted">Fluted</option>
              <option value="Panelled">Panelled</option>
            </Select>
          </Field>
          {panel !== 'None' && (
            <>
              <LengthField form={form} name={`walls.${i}.panelFromLeftMm`} label="From left" error={err?.panelFromLeftMm?.message} />
              <LengthField form={form} name={`walls.${i}.panelWidthMm`} label="Width" error={err?.panelWidthMm?.message} />
              <LengthField form={form} name={`walls.${i}.panelSizeMm`} label={panel === 'Fluted' ? 'Flute width' : 'Panel width'} error={err?.panelSizeMm?.message} />
            </>
          )}
        </div>
      </div>
      {openings.fields.length > 0 && (
        <ul className={styles.openings} aria-label={`Openings on ${name}`}>
          {openings.fields.map((row, j) => {
            const oe = err?.openings?.[j]
            return (
              <li key={row.key} className={styles.opening}>
                <div className={styles.openingFields}>
                  <Field label="Type" error={oe?.type?.message}>
                    <Select {...form.register(`walls.${i}.openings.${j}.type`)}>
                      {OPENING_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </Select>
                  </Field>
                  <Field label="Name" hint="Optional" error={oe?.name?.message}>
                    <Input placeholder="Waiting area" {...form.register(`walls.${i}.openings.${j}.name`)} />
                  </Field>
                  <LengthField form={form} name={`walls.${i}.openings.${j}.fromLeftMm`} label="From left" error={oe?.fromLeftMm?.message} />
                  <LengthField form={form} name={`walls.${i}.openings.${j}.widthMm`} label="Width" error={oe?.widthMm?.message} />
                  <LengthField form={form} name={`walls.${i}.openings.${j}.fromFloorMm`} label="From floor" error={oe?.fromFloorMm?.message} />
                  <LengthField form={form} name={`walls.${i}.openings.${j}.heightMm`} label="Height" hint="Blank = full" error={oe?.heightMm?.message} />
                </div>
                <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove opening ${j + 1} on ${name}`} onClick={() => openings.remove(j)} />
                {oe?.message && <p className={styles.rowError} role="alert">{oe.message}</p>}
              </li>
            )
          })}
        </ul>
      )}
      <div>
        <Button variant="ghost" size="sm" icon={<Plus />} onClick={() => openings.append(newOpening())}>Add door, entrance, pillar…</Button>
      </div>
    </li>
  )
}
