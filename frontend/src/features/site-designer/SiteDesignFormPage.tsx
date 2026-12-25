import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useFieldArray, useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowDown, ArrowUp, LayoutTemplate, Plus, Store, Trash2 } from 'lucide-react'
import {
  Breadcrumbs, Button, Dialog, Field, Input, LeaveGuard, Notice, NumberInput, PageHeader, SaveBar, Select, Tabs, TabsContent,
  TabsList, TabsTrigger, Textarea, useRememberedTab, useToast, Workspace, WorkspaceGroupHead,
} from '../../shared/ui'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { saveProblem } from '../settings/saveProblem'
import { getCustomer } from '../crm/customersApi'
import { getLead, LEADS_KEY } from '../crm/leadsApi'
import { PartyPicker } from '../quotations/QuotationFormPage'
import { FloorPlan, type FloorPlanUnit } from './plan/FloorPlan'
import { tracePlan } from './plan/plan'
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
import { usePlanPicture } from './PlanPictureCard'
import { DEFAULT_ROOM_HEIGHT_MM, type RoomWall } from './plan/rooms'
import {
  createSiteDesign, designNo, getSiteDesign, getSiteDesignOptions, OPENING_TYPES, SITE_DESIGN_OPTIONS_KEY, siteDesignKey, SITE_DESIGNS_KEY,
  updateSiteDesign, uploadPlanPicture, type ShopDesign, type ShopDesignOptions,
} from './siteDesignsApi'
import { firstError, formPath, newOpening, newWall, numeric, PANEL_SIZE, siteDesignSchema, toInput, toNumber, toValues, type SiteDesignValues } from './siteDesignSchema'
import { useNoStickOut } from './stickOut'
import { useDesignHistory } from './useDesignHistory'
import { EasyShopDialog } from './easy/EasyShopDialog'
import { draftKey, dropDraft, keepDraft, newKey, ownKey, readDraft, withKnownIds } from './designDraft'
import { LockedRevision } from './LockedRevision'
import { ApiError } from '../../shared/api/http'
import { useSession } from '../auth/useSession'
import { formatDateTime } from '../../shared/lib/format'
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
  const target = design ? { customerId: design.customerId, leadId: design.leadId } : picked
  const { data: party, isLoadingError: partyFailed, error: partyError } = useQuery({
    queryKey: ['site-designs', 'party', target?.customerId ?? 0, target?.leadId ?? 0],
    queryFn: async ({ signal }): Promise<Party> => {
      if (target!.customerId) {
        const c = await getCustomer(target!.customerId, signal)
        return { customerId: c.id, leadId: null, name: c.businessName, code: c.code, showrooms: c.showrooms }
      }
      const l = await getLead(target!.leadId!, signal)
      return { customerId: null, leadId: l.id, name: l.businessName, code: l.number, showrooms: [] }
    },
    enabled: target !== null,
    gcTime: 0, // never start the form from an old copy of the customer (a showroom added a minute ago must show)
  })

  // Task F.32: a refresh in the background that fails (the connection dropped) never closes an open editor.
  if ((optionsFailed && !options) || (designFailed && !design) || (partyFailed && !party)) {
    return <RecordError title="Could not load this shop design" error={optionsError ?? designError ?? partyError} />
  }
  if (!options || (designId !== null && !design)) return <PageSkeleton />
  if (design && !design.canEdit && !holding) {
    return <LockedRevision key={design.id} design={design} />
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
  // The saved design this form was filled from. A newer version on the server never replaces unsaved changes (Save then says so).
  const [design, setDesign] = useState(latest)
  useLengthUnit() // redraw the sizes in the plan and warnings when the unit changes
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  // Task F.33: a new object each time, so every refused Save brings the wrong box (already focused), else the notice, into view: on a phone both can be far away.
  const [problem, setShown] = useState<{ text: string } | null>(null)
  const setProblem = (text: string | null) => setShown(text ? { text } : null)
  const notice = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!problem) return
    const timer = window.setTimeout(() => {
      const box = document.activeElement?.closest('[aria-invalid="true"]')
      ;(box ?? notice.current)?.scrollIntoView?.({ block: 'center' })
    }, 100)
    return () => window.clearTimeout(timer)
  }, [problem])
  // The last tab used is kept for the next design; a new design starts on Shop (UX task, 9 Dec 2026).
  const [lastTab, rememberTab] = useRememberedTab('site-design-edit', 'walls')
  const [tab, showTab] = useState(design ? lastTab : 'shop')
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
    defaultValues: toValues(design, party.showrooms[0]?.id ?? null, options.themes.find((t) => t.isActive)?.id ?? null),
  })
  const walls = useFieldArray({ control: form.control, name: 'walls', keyName: 'key' })
  const watched = useWatch({ control: form.control, name: 'walls' })
  const watchedFree = useWatch({ control: form.control, name: 'freeUnits' })
  const watchedAll = useWatch({ control: form.control })
  const library: Library = { colours: options.colours, themes: options.themes, backdrops: options.backdrops, props: options.props, baseTypes: options.baseTypes, trayTypes: options.trayTypes }
  const { check: keepsInside, stillSticksOut, restart } = useNoStickOut(form, options.unitTypes, options.props)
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
  const [pictureWaiting, setPictureWaiting] = useState(false) // task F.32: the design was saved, its new plan picture was not
  const dirty = form.formState.isDirty || pictureWaiting

  const me = useSession()
  const copyKey = draftKey(me.id, design?.id ?? null, party)
  const [kept, setKept] = useState(() => readDraft(copyKey))
  const [noRoom, setNoRoom] = useState(false)
  // Task F.33: this editor's own copy (another tab keeps its own), and the key a new design is saved under.
  const [editor] = useState(newKey)
  const myKey = ownKey(copyKey, editor)
  const clientKey = useRef(editor)
  // Task F.32: the version someone else saved, when Save found one.
  const [newer, setNewer] = useState<ShopDesign | null>(null)
  const keepNow = () => keepDraft(myKey, { at: new Date().toISOString(), version: design?.version ?? null, values: form.getValues(), clientKey: clientKey.current })
  const dropMine = () => dropDraft(myKey)
  const savedSince = !!kept && kept.version !== (design?.version ?? null)
  useEffect(() => onHolding(noRoom && dirty), [noRoom, dirty, onHolding])
  const refill = (saved: ShopDesign) => {
    setDesign(saved)
    history.refill(() => form.reset(toValues(saved, null)))
    restart()
    setEditingUnit(null) // the newer version may not have that unit
  }
  const refresh = useEffectEvent(() => {
    if (latest && latest.id === design?.id && latest.version > design.version && !dirty && !form.formState.isSubmitting) refill(latest)
  })
  useEffect(() => {
    const timer = window.setTimeout(() => refresh(), 0)
    return () => window.clearTimeout(timer)
  }, [latest])
  // Task F.27: half a second after each change the unsaved work is copied to this device; back to no changes, the copy goes.
  const keepLater = useEffectEvent(() => { if (dirty && !kept) setNoRoom(!keepNow()) })
  useEffect(() => {
    if (kept) return // the person has not chosen yet
    if (!dirty) return dropDraft(myKey)
    const timer = window.setTimeout(() => keepLater(), 500)
    return () => window.clearTimeout(timer)
  }, [watchedAll, dirty, kept, myKey])
  // At once when the tab is hidden: a tablet may close it without another word.
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') keepLater() }
    document.addEventListener('visibilitychange', hidden)
    return () => document.removeEventListener('visibilitychange', hidden)
  }, [])
  const bringBack = () => {
    form.reset({ ...form.getValues(), ...kept!.values }, { keepDefaultValues: true })
    restart()
    clientKey.current = kept!.clientKey ?? clientKey.current
    if (keepNow()) dropDraft(kept!.key) // it is this editor's copy now
    setKept(null)
  }

  /** Task F.33: says what is wrong and where, and opens the tab (and on Props the unit and the line) with the box. */
  const showProblem = (path: string, message: string) => {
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
    setTab(unit && line ? 'props' : unit || path === 'freeUnits' ? 'units' : wall || path === 'walls' || path.startsWith('planPicture') ? 'walls' : 'shop')
  }

  /** `base` = the saved design these changes go on: the one opened, or (task F.32, Save mine) the one someone else saved since. */
  async function save(v: SiteDesignValues, base = design) {
    const sticking = stillSticksOut(v)
    setProblem(sticking)
    if (sticking) return
    const sent = JSON.stringify(form.getValues())
    try {
      const input = withKnownIds(toInput(v, { customerId: party.customerId, leadId: party.leadId }, base?.version ?? null), base)
      let saved = base ? await updateSiteDesign(base.id, input) : await createSiteDesign({ ...input, clientKey: clientKey.current })
      // Task E.10: a new plan picture goes up once the design (and its place for the picture) is saved.
      // Task F.32: when only that fails the design is saved all the same; saying "not saved" made a second design.
      let pictureProblem: string | null = null
      if (picture.pendingBlob) {
        try {
          saved = await uploadPlanPicture(saved.id, saved.version, picture.pendingBlob)
        } catch (err) {
          const why = err instanceof ApiError && err.status !== 409 ? (Object.values(err.fieldErrors)[0] ?? err.message) : ''
          pictureProblem = `The design is saved, but its plan picture was not sent. Press Save to send it again. ${why}`
        }
      }
      // Task F.7, F.27: Save keeps the editor open as it is; the form takes the server's rows (ids, so the next save does not
      // add them again) and the 3D view stays where it was.
      dropMine()
      // Task F.33: a message's Undo can still be tapped while the save is on its way; what it changed stays, unsaved.
      const now = structuredClone(form.getValues())
      refill(saved)
      if (JSON.stringify(now) !== sent) {
        form.reset(now, { keepDefaultValues: true })
        restart()
      }
      setPictureWaiting(false)
      if (!pictureProblem) picture.uploaded()
      queryClient.setQueryData(siteDesignKey(saved.id), saved)
      await Promise.all([queryClient.invalidateQueries({ queryKey: SITE_DESIGNS_KEY }), queryClient.invalidateQueries({ queryKey: LEADS_KEY })])
      if (!pictureProblem) toast({ tone: 'success', title: design ? 'Shop design saved' : `Shop design ${saved.number} made` })
      if (!design) {
        onMade(saved.id)
        void navigate(`/site-designs/${saved.id}/edit`, { replace: true, state: { samePage: true } })
      }
      if (pictureProblem) { // after the move to its address: unsaved work would stop it
        form.setValue('planPicture', v.planPicture, { shouldDirty: true })
        setPictureWaiting(true)
        setProblem(pictureProblem)
      }
    } catch (err) {
      // Task F.32: someone else saved or locked it meanwhile. Closing the page would throw the changes away, so offer a way on.
      const refused = err instanceof ApiError && (err.status === 409 || err.status === 422)
      const now = design && refused ? await getSiteDesign(design.id).catch(() => null) : null
      if (now && !now.canEdit && keepNow()) return void queryClient.setQueryData(siteDesignKey(now.id), now) // LockedRevision offers them
      if (now?.canEdit && err instanceof ApiError && err.status === 409) return setNewer(now)
      const { fields, message } = saveProblem(err, 'shop design')
      const other: string[] = []
      const first = Object.entries(fields)[0]
      for (const [key, text] of Object.entries(fields)) {
        const path = formPath(key)
        if (/^(floorName|showroomId|assignedToId|notes|themeId|floorColourId|ceilingColourId|wallColourId|wallThicknessMm|floorTileMm|floorBorderMm|floorInlayMm|floorAccentColourId|freeUnits\.\d+\.\w+|walls(\.\d+(\.\w+(\.\d+(\.\w+)?)?)?)?)$/.test(path)) {
          form.setError(path as keyof SiteDesignValues, { message: text })
        } else {
          // A prop, base or tray line: marked, so it opens too, and named above, as it may be on another unit.
          if (/^(freeUnits|walls\.\d+\.units)\.\d+\.(placement|base|tray)s\.\d+(\.\w+)?$/.test(path)) form.setError(path as keyof SiteDesignValues, { message: text })
          other.push(text)
        }
      }
      const why = refused && design && err.status === 409 ? 'Someone else saved this design meanwhile. Press Save again to choose what to keep.' : message
      if (first) showProblem(formPath(first[0]), [first[1], ...other.filter((text) => text !== first[1])].join(' '))
      else setProblem(`Not saved. Your changes are still here. ${why}`)
    }
  }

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

  // Task E.10: walls traced on the plan picture replace the ones there (the hook's toast offers Undo).
  const picture = usePlanPicture({
    form, design, wall1Mm: plan[0]?.lengthMm ?? 0, wallCount: walls.fields.length, room: tracePlan(plan).bounds,
    replaceWalls: (traced) => {
      const before = form.getValues('walls')
      const heightMm = Number(before[0]?.heightMm) || DEFAULT_ROOM_HEIGHT_MM
      swapWalls(traced.map((t, k) => ({ ...newWall(k, undefined), ...t, heightMm })))
      setActiveWall(null)
      return () => swapWalls(before)
    },
  })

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
        onSubmit={(ev) => void form.handleSubmit((v) => save(v), (errors) => {
          const first = firstError(errors)
          if (first) showProblem(first.path, first.message)
        })(ev)}
        noValidate
      >
        <LeaveGuard when={dirty} onLeave={dropMine} />
        {problem && <div ref={notice}><Notice tone="bad">{problem.text}</Notice></div>}
        {noRoom && dirty && <Notice tone="warn">This device has no room to keep a copy of your unsaved changes. Save often.</Notice>}
        {kept && (
          // Closing leaves the copy under its own key, which this editor never writes or drops: it is offered at the next opening.
          // Its key: with two copies the second one comes in a new box, so Enter pressed twice never throws both away.
          <Dialog key={kept.key} open onOpenChange={(open) => !open && setKept(null)} title="Unsaved changes found" description={`You changed this design on ${formatDateTime(kept.at)} and did not save.`}
            footer={
              <>
                <Button variant={savedSince ? 'secondary' : 'ghost'} onClick={() => { dropDraft(kept.key); setKept(readDraft(copyKey)) }}>Throw away</Button>
                <Button data-first variant={savedSince ? 'secondary' : 'primary'} onClick={bringBack}>Bring back</Button>
              </>
            }>
            <div className={styles.stack}>
              {savedSince && <Notice tone="warn">The design was saved again after that. Bringing these changes back replaces what was saved since.</Notice>}
              {kept.values.planPicture && !design?.planPicture && <p className={styles.meta}>The plan picture itself was not kept: choose it again on the Walls tab.</p>}
              <p>Closing this box keeps these changes for later.</p>
            </div>
          </Dialog>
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
        {newer && (
          <Dialog open onOpenChange={(open) => !open && setNewer(null)} title="This design was saved meanwhile" description={`A newer version was saved on ${formatDateTime(newer.updatedAtUtc)}. Your changes are still here.`}
            footer={
              <>
                <Button variant="ghost" onClick={() => {
                  dropMine()
                  setNewer(null)
                  picture.uploaded()
                  setPictureWaiting(false)
                  refill(newer)
                  queryClient.setQueryData(siteDesignKey(newer.id), newer)
                }}>Use the newer one</Button>
                <Button variant="primary" onClick={() => { setNewer(null); void form.handleSubmit((v) => save(v, newer))() }}>Save mine</Button>
              </>
            }>
            <p>Someone else saved it, or your last Save reached the server but its answer did not reach you.</p>
            <p><strong>Save mine</strong> replaces what was saved. <strong>Use the newer one</strong> throws your changes away.</p>
          </Dialog>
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
                          <Select {...form.register('showroomId')}>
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
                  {picture.card}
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
                    <Button variant={walls.fields.length ? 'ghost' : 'primary'} icon={<LayoutTemplate />} disabled={picture.marking} onClick={() => setTemplating(true)}>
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
                planNow={picture.marking}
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
                    emptyAction={!picture.marking && emptyButtons}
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
                    {...picture.plan}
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
