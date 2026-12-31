import { useMemo, useState, type ReactNode } from 'react'
import { Bookmark, Copy, Eraser, Minus, Plus } from 'lucide-react'
import { Button, Checkbox, ChoiceChips, Dialog, Field, PictureTiles, SearchInput, SwatchPicker, Tabs, TabsContent, TabsList, TabsTrigger } from '../../../shared/ui'
import { count } from '../../../shared/lib/count'
import { formatLength, formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import { backdropImageUrl, type BaseType, type DesignProp, type Material, type Surface, type TrayType } from '../../design-library/designLibraryApi'
import { newBoardColour, newPadColour, newPropColour } from '../props/newPropColour'
import { propChoices } from '../props/props'
import { isWallType } from '../scene/geometry'
import { coloursFor, COUNTER_LOOK, type Library, type ScenePart } from '../scene/look'
import type { CounterSceneProps } from '../scene/counter/CounterScene'
import type { GroupHit } from '../scene/drag'
import type { UnitValues } from '../siteDesignSchema'
import { BACK_PANELS, type BackPanel } from '../siteDesignsApi'
import { useSession } from '../../auth/useSession'
import { forgetOne, keepOne, readKept } from './kept'
import { KeptDialog } from './KeptDialog'
import { addLike, addTray, asIfThere, dropProp, dropTray, propFits } from './arrange'
import { highText, lostList, lostText, nameOf, propLabel, propSize } from './names'
import { BasePicture, PanelPicture, PropPicture, TrayPicture } from './pictures'
import { placeBase } from './placeBase'
import { clearShelf, copyShelf, fullDepth, gapOf, groundShelf, groundsOf, here as hereOn, isInside, lift, lookOf, MIN_SHELF_DEPTH_MM, onShelf, sceneOf, setLook, shelfDepth, setShelfDepth, thisOne, title, wordOf, type Env, type Named } from './shelves'
import { SizeSlider } from './SizeSlider'
import styles from './Counter.module.css'

const PANEL_NAMES: Record<BackPanel, string> = { None: 'None', Arch: 'Arch', ThreeArches: 'Three arches', Fluted: 'Fluted' }
/** More props than this and a search box shows. */
const MANY = 12

/** What both panels need from the editor. */
export interface Edit {
  unit: UnitValues
  env: Env
  library: Library
  words: (text: string) => string
  /** What people call each level, by its number; `order` = as one goes through them; `whole` = the whole thing's name. */
  names: Named['names']
  order: number[]
  whole: Named['whole']
  /** Writes the counter: one Undo step. `hit` = what is chosen after it (left out: the same thing). */
  apply: (unit: UnitValues, hit?: GroupHit | null) => void
  onDraft: (unit: UnitValues | null) => void
  /** Why a tap did nothing. `asIf` = the refused thing as if it stood there: shown in red for a moment. `fix` = a button that puts it right. */
  refuse: (why: string, title?: string, asIf?: CounterSceneProps['refused'], fix?: { label: string; onClick: () => void }) => void
  /** A message with Undo; `undo` = what it does when the counter itself was not changed. */
  tell: (title: string, description?: string, undo?: () => void) => void
  /** The sizes it started with. */
  start?: { widthMm: number; heightMm: number }
}

/** One picture: tap it for one more; − takes one away. `line`, `high` (its height, in big letters: one picture may do for all heights) and `size` = what is written under it, `name` = what is read out. Greyed, with the reason, when there is no room for it. */
function CountTile({ name, line = name, high, size, picture, n, why, on = 'on this shelf', onMore, onLess }: { name: string; line?: string; high?: string; size?: string; picture: ReactNode; n: number; why: string | null; on?: string; onMore: () => void; onLess: () => void }) {
  return (
    <li className={styles.tile} data-on={n > 0 || undefined}>
      <button type="button" className={styles.tileMain} aria-disabled={!!why || undefined} aria-label={`Add ${name}${why ? `: ${why}` : ''}`} onClick={onMore}>
        <span className={styles.picture} aria-hidden="true">{picture}</span>
        <span className={styles.tileName}>{line}</span>
        {high && <span className={styles.tileHigh}>{high}</span>}
        {size && <span className={styles.tileSize}>{size}</span>}
        {why && <span className={styles.tileWhy}>{why}</span>}
      </button>
      <span className={styles.stepper}>
        <Button variant="ghost" size="sm" iconOnly icon={<Minus />} aria-label={`One ${name} less`} disabled={!n} onClick={onLess} />
        <output aria-label={`${name} ${on}`}>{n}</output>
        <Button variant="ghost" size="sm" iconOnly icon={<Plus />} aria-label={`One more ${name}`} disabled={!!why} onClick={onMore} />
      </span>
    </li>
  )
}

/** The cloths a back, base or prop comes in; it only shortens the row of colours. */
const FINISHES = ['Velvet', 'Suede', 'Leatherette'] as const satisfies readonly Material[]
type Finish = 'All' | (typeof FINISHES)[number]
/** No colour has this number: no circle is chosen. */
const NONE = -1
/** What people call the colour a part has when none is picked (COUNTER_LOOK). */
const STANDARD: Partial<Record<ScenePart, string>> = { cabinet: 'cream', shelf: 'cream', pillar: 'gold', glass: 'clear', back: 'blue', lining: 'blue', rail: 'sand', base: 'cream', tray: 'blue', propBody: 'ivory' }

/** One colour for a kind of thing. The first circle is the standard colour of `part` (two parts: half and half); `value` undefined = they differ, so none is chosen. */
export function Colours({ label, surface, library, part, finish, value, onChange }: { label: string; surface: Surface; library: Library; part?: ScenePart | [ScenePart, ScenePart]; finish?: Finish; value: number | null | undefined; onChange: (id: number | null) => void }) {
  const options = coloursFor(library.colours, surface, value ?? null).filter((c) => !finish || finish === 'All' || c.material === finish || c.id === value)
  if (!options.length) return null
  const both = Array.isArray(part)
  const standard = both ? { name: part.map((p) => `${STANDARD[p]} ${p}`).join(', '), hex: `linear-gradient(90deg, ${COUNTER_LOOK[part[0]].hex} 50%, ${COUNTER_LOOK[part[1]].hex} 50%)` }
    : part && { name: STANDARD[part] ?? '', hex: COUNTER_LOOK[part].hex }
  return <Field label={label}><SwatchPicker aria-label={label} options={options} value={value === undefined ? NONE : value} onChange={onChange}
    defaultLabel={value === undefined ? 'Not all the same now. Standard' : 'Standard'} defaultSwatch={standard && { id: 0, ...standard }} defaultTrue={!!part} /></Field>
}

/** Everything about the open shelf: what stands on it, its backdrop and colours, its light and sizes, and copying it. `on` = the chosen base (0…). */
export function ShelfPanel({ edit, shelf, on, propTypes, onRemoveBase }: { edit: Edit; shelf: number; on: number | undefined; propTypes: { id: number; name: string }[]; onRemoveBase: (index: number) => void }) {
  const { unit: u, env, library, words, names, order, whole, apply, onDraft, refuse, tell } = edit
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('props')
  const [copying, setCopying] = useState(false)
  const [finish, setFinish] = useState<Finish>('All')
  const userId = useSession().id
  const [kept, setKept] = useState(() => readKept(userId))
  const [using, setUsing] = useState(false)
  const lengthUnit = useLengthUnit()
  const ground = groundsOf(u, env).find((l) => l.shelf === shelf)
  const here = onShelf(u, shelf)
  const [word, at] = [wordOf(names[shelf]), hereOn(names[shelf])]
  const row = !!ground?.hang // a Dikko board's row: only props hang there, and its back is the board itself
  const look = lookOf(u, shelf)
  const wall = isWallType(env.glass)
  const scene = sceneOf(u)
  /** All alike on this shelf already? Then the next one is too. */
  const shared = <T,>(list: T[]): T | undefined => (list.length && list.every((x) => x === list[0]) ? list[0] : undefined)
  const propColour = shared(here.placements.map((p) => p.bodyColourId))
  const boardColour = shared([...here.bases, ...here.trays].map((b) => b.colourId))
  const wanted = search.trim().toLowerCase()
  const active = useMemo(() => library.props.filter((p) => p.isActive), [library.props])
  const { groups, tooTall } = propChoices({ clear: Math.max(ground?.clear ?? 0) }, wanted ? active.filter((p) => propLabel(p, lengthUnit).toLowerCase().includes(wanted)) : active, propTypes)
  const fits = useMemo(() => new Map(active.map((p) => [p.id, propFits(u, env, shelf, p, on)])), [active, u, env, shelf, on])
  const bases = (library.baseTypes ?? []).filter((t) => t.isActive && !t.isSubBase)
  const subBases = (library.baseTypes ?? []).filter((t) => t.isActive && t.isSubBase)
  const trays = (library.trayTypes ?? []).filter((t) => t.isActive)
  const trayFits = useMemo(() => new Map((library.trayTypes ?? []).map((t) => [t.id, addTray(u, env, shelf, t, { colourId: null, padColourId: null }, on).why ?? null])), [library.trayTypes, u, env, shelf, on])
  const onBase = on !== undefined ? u.bases[on] : undefined
  const parent = onBase?.onBase ? onBase.onBase - 1 : on // a base on top never stands on another one on top

  const moreProp = (p: DesignProp) => {
    const like = here.placements.find((x) => x.propId === p.id)
    const one = {
      propId: p.id, metalColourId: like?.metalColourId ?? null, bodyColourId: like ? like.bodyColourId : (propColour ?? newPropColour(library, null, scene, env.glass, { board: 0, onBase: on === undefined ? 0 : on + 1 })),
    }
    const next = addLike(u, env, shelf, one, on)
    if (next.unit) apply(next.unit)
    else refuse(next.why, `${propLabel(p, lengthUnit)} does not fit`, asIfThere(u, env, shelf, one, on))
  }
  const lessProp = (p: DesignProp) => {
    const k = u.placements.findLastIndex((x) => x.propId === p.id && groundShelf(x, u.bases) === shelf)
    if (k >= 0) apply(dropProp(u, env, k))
  }
  const moreBase = (t: BaseType, under?: number) => {
    if (placeBase(edit, shelf, t, boardColour ?? newBoardColour(library, null, scene, env.glass, under === undefined ? 0 : under + 1), under)) setTab('props') // what goes on it is what people look for next
  }
  const lessBase = (t: BaseType) => {
    const k = u.bases.findLastIndex((b, i) => b.baseTypeId === t.id && groundShelf({ onBase: i + 1 }, u.bases) === shelf)
    if (k >= 0) onRemoveBase(k)
  }
  const moreTray = (t: TrayType) => {
    const colourId = boardColour ?? newBoardColour(library, null, scene, env.glass, on === undefined ? 0 : on + 1)
    const next = addTray(u, env, shelf, t, { colourId, padColourId: newPadColour(library, null, colourId) }, on)
    if (next.unit) apply(next.unit)
    else refuse(next.why, `${t.name} does not fit`)
  }
  const lessTray = (t: TrayType) => {
    const k = u.trays.findLastIndex((x) => x.trayTypeId === t.id && groundShelf(x, u.bases) === shelf)
    if (k >= 0) apply(dropTray(u, env, k))
  }
  const dress = (change: Parameters<typeof setLook>[3]) => {
    const next = setLook(u, env, shelf, change)
    if (next.unit) return apply(next.unit)
    const { hits, ahead } = next
    if (!hits) return refuse(next.why)
    const thing = hits.length === 1 ? nameOf(hits[0]!, u, library, lengthUnit)
      : lostList(hits.map((h) => (h.base !== undefined ? { kind: 'base', id: u.bases[h.base]!.baseTypeId ?? null, n: 1 } : h.tray !== undefined ? { kind: 'tray', id: u.trays[h.tray]!.trayTypeId ?? null, n: 1 } : { kind: 'prop', id: u.placements[h.placement!]!.propId, n: 1 })), library, lengthUnit)
    refuse(ahead ? 'The backdrop goes at the back.' : 'The backdrop goes at the back, and there is no room to move forward. Take something away.', `${thing} ${hits.length === 1 ? 'is' : 'are'} in the way`, null,
      ahead ? { label: hits.length === 1 ? 'Move it forward' : 'Move them forward', onClick: () => apply(ahead) } : undefined)
  }
  /** Colours of what stands here, on its bases too. */
  const paint = (surface: 'props' | 'boards', id: number | null) => {
    const mine = (x: { shelf?: number; onBase?: number }) => groundShelf(x, u.bases) === shelf
    apply(surface === 'props'
      ? { ...u, placements: u.placements.map((p) => (mine(p) ? { ...p, bodyColourId: id } : p)) }
      : { ...u, bases: u.bases.map((b, i) => (mine({ onBase: i + 1 }) ? { ...b, colourId: id } : b)), trays: u.trays.map((t) => (mine(t) ? { ...t, colourId: id } : t)) })
  }

  const propTile = (p: DesignProp) => (
    <CountTile key={p.id} name={propLabel(p, lengthUnit)} line={p.productName} {...propSize(p, lengthUnit)} picture={<PropPicture prop={p} library={library} />} n={here.placements.filter((x) => x.propId === p.id).reduce((s, x) => s + x.quantity, 0)}
      why={((w) => w && words(w))(fits.get(p.id) ?? null)} on={at} onMore={() => moreProp(p)} onLess={() => lessProp(p)} />
  )
  // What stands on a board's flat part does not hang in its rows, nor the other way round.
  const copyTo = order.filter((s) => s !== shelf && wordOf(names[s]) === word)
  const finishes = FINISHES.filter((f) => library.colours.some((c) => c.isActive && c.material === f && c.usedFor.some((s) => s === 'Backdrop' || s === 'Prop' || s === 'Board')))
  const mine = kept.filter((k) => k.row === row)
  const keep = () => {
    const at = new Date().toISOString()
    const { list, why } = keepOne(userId, { at, row, things: lift(u, shelf), look })
    setKept(list)
    if (why) return refuse(why, 'Not kept')
    tell(`${names[shelf]} kept`, 'Open any counter on this device and tap “Use one you kept”.', () => setKept(forgetOne(userId, at)))
  }
  const gap = gapOf(u, env, shelf)
  const pictures = wall ? library.backdrops.filter((b) => b.isActive || b.id === look.backdropId) : []

  return (
    <div className={styles.panel}>
      <section className={styles.things} aria-label={`Put ${at}`}>
        <Tabs value={tab} onValueChange={setTab}>
          {!row && (
            <TabsList aria-label={`Put ${at}`}>
              <TabsTrigger value="props">Props</TabsTrigger>
              <TabsTrigger value="bases">Bases</TabsTrigger>
              <TabsTrigger value="trays">Trays</TabsTrigger>
            </TabsList>
          )}
          <TabsContent value="props">
            {active.length > MANY && <SearchInput label="Search props" placeholder="Prop name" value={search} onChange={setSearch} />}
            {!groups.length && <p className={styles.hint}>
              {!active.length ? 'There are no props in the Design library yet.' : wanted && !tooTall.length ? `No prop has “${search.trim()}” in its name.`
                : `Every prop is taller than the ${formatLength(Math.floor(ground?.clear ?? 0), lengthUnit)} here. Go back to the ${whole} and make it higher.`}
            </p>}
            {groups.map((g) => (
              <section key={g.name} aria-label={g.name}>
                {groups.length > 1 && <h3 className={styles.group}>{g.name}</h3>}
                <ul className={styles.tiles}>{g.props.map(propTile)}</ul>
              </section>
            ))}
            {tooTall.length > 0 && (
              <details className={styles.tall}>
                <summary>{count(tooTall.length, 'prop')} too tall for {thisOne(names[shelf])}</summary>
                <ul className={styles.tiles}>{tooTall.map(propTile)}</ul>
              </details>
            )}
          </TabsContent>
          <TabsContent value="bases">
            {!bases.length && <p className={styles.hint}>There are no bases in the Design library yet.</p>}
            <ul className={styles.tiles}>
              {bases.map((t) => <CountTile key={t.id} name={t.name} high={highText(t.heightMm, lengthUnit)} size={formatSize([t.widthMm, t.depthMm], lengthUnit)} picture={<BasePicture base={t} />} n={here.bases.filter((b) => b.baseTypeId === t.id).length} why={null} on={at} onMore={() => moreBase(t)} onLess={() => lessBase(t)} />)}
            </ul>
            {subBases.length > 0 && here.bases.length > 0 && (
              <section aria-label="On top of a base">
                <h3 className={styles.group}>On top of a base</h3>
                {parent === undefined && here.bases.filter((b) => !b.onBase).length > 1 && <p className={styles.hint}>Tap a base in the picture first.</p>}
                <ul className={styles.tiles}>
                  {subBases.map((t) => {
                    const under = parent ?? u.bases.findIndex((b, i) => !b.onBase && groundShelf({ onBase: i + 1 }, u.bases) === shelf)
                    return <CountTile key={t.id} name={t.name} high={highText(t.heightMm, lengthUnit)} size={formatSize([t.widthMm, t.depthMm], lengthUnit)} picture={<BasePicture base={t} />} n={here.bases.filter((b) => b.baseTypeId === t.id).length} why={null} on={at} onMore={() => moreBase(t, under)} onLess={() => lessBase(t)} />
                  })}
                </ul>
              </section>
            )}
          </TabsContent>
          <TabsContent value="trays">
            {!trays.length && <p className={styles.hint}>There are no trays in the Design library yet.</p>}
            <ul className={styles.tiles}>
              {trays.map((t) => <CountTile key={t.id} name={t.name} size={formatSize([t.widthMm, t.depthMm], lengthUnit)} picture={<TrayPicture tray={t} />} n={here.trays.filter((x) => x.trayTypeId === t.id).reduce((s, x) => s + x.count, 0)} why={((w) => w && words(w))(trayFits.get(t.id) ?? null)} on={at} onMore={() => moreTray(t)} onLess={() => lessTray(t)} />)}
            </ul>
          </TabsContent>
        </Tabs>
      </section>

      <section className={styles.looks} aria-label={row ? 'Colours' : 'Backdrop and colours'}>
        {!row && <Field label="Backdrop">
          <PictureTiles aria-label="Backdrop" value={look.backPanel} onChange={(backPanel) => dress({ backPanel })} options={BACK_PANELS.map((value) => ({ value, label: PANEL_NAMES[value], picture: <PanelPicture panel={value} /> }))} />
        </Field>}
        {!row && pictures.length > 0 && (
          <Field label="Picture behind">
            <PictureTiles aria-label="Picture behind" value={String(look.backdropId ?? '')} onChange={(id) => dress({ backdropId: id ? Number(id) : null })}
              options={[{ value: '', label: 'None', picture: <PanelPicture panel="None" /> }, ...pictures.map((b) => ({ value: String(b.id), label: b.name, picture: <img className={styles.backdrop} src={(library.files?.backdrop ?? backdropImageUrl)(b)} alt="" loading="lazy" /> }))]} />
          </Field>
        )}
        {finishes.length > 1 && <Field label="Finish"><ChoiceChips aria-label="Finish" size="sm" value={finish} onChange={setFinish} options={(['All', ...finishes] as const).map((value) => ({ value, label: value }))} /></Field>}
        {!row && <Colours label={wall ? 'Back colour' : 'Backdrop colour'} surface="Backdrop" part={wall ? 'back' : 'lining'} finish={finish} library={library} value={look.backColourId} onChange={(backColourId) => dress({ backColourId })} />}
        {here.placements.length > 0 && <Colours label="Prop colour" surface="Prop" part="propBody" finish={finish} library={library} value={propColour} onChange={(id) => paint('props', id)} />}
        {here.bases.length + here.trays.length > 0 && <Colours label={!here.trays.length ? 'Base colour' : !here.bases.length ? 'Tray colour' : 'Base and tray colour'} surface="Board" part={!here.trays.length ? 'base' : !here.bases.length ? 'tray' : ['base', 'tray']} finish={finish} library={library} value={boardColour} onChange={(id) => paint('boards', id)} />}
      </section>

      <section className={styles.sizes} aria-label={title(thisOne(names[shelf]))}>
        {gap && <SizeSlider key={`gap-${shelf}`} label={word === 'shelf' ? 'Shelf height' : 'Free height'} value={gap.value} min={gap.min} max={gap.max} fit={gap.set} unit={u} words={words} onDraft={onDraft} onApply={apply} />}
        {shelf > 0 && word === 'shelf' && <SizeSlider key={`deep-${shelf}`} label="Shelf depth" value={shelfDepth(u, env, shelf)} min={MIN_SHELF_DEPTH_MM} max={fullDepth(u, env, shelf)} fit={(mm) => setShelfDepth(u, env, shelf, mm)} unit={u} words={words} onDraft={onDraft} onApply={apply} />}
        {ground && <p className={styles.hint}>Width inside: {formatLength(Math.round(ground.x1 - ground.x0), lengthUnit)}. It follows the {whole}.</p>}
        {!row && <Checkbox label={`Light ${at}`} checked={look.lit ?? u.litShelves} onChange={(e) => dress({ lit: e.target.checked === u.litShelves ? null : e.target.checked })} />}
        <div className={styles.buttons}>
          {copyTo.length > 0 && <Button icon={<Copy />} onClick={() => setCopying(true)}>Copy to other {word === 'shelf' ? 'shelves' : word === 'box' ? 'boxes' : 'rows'}</Button>}
          <Button icon={<Bookmark />} disabled={!here.count} onClick={keep}>Keep it, to use again</Button>
          {mine.length > 0 && <Button onClick={() => { setKept(readKept(userId)); setUsing(true) }}>Use one you kept</Button>}
          <Button variant="ghost" icon={<Eraser />} disabled={!here.count} onClick={() => { apply(clearShelf(u, shelf)); tell(`${names[shelf]} emptied`) }}>Empty {thisOne(names[shelf])}</Button>
        </div>
      </section>
      {using && mine.length > 0 && <KeptDialog edit={edit} shelf={shelf} kept={mine} onForget={(k) => setKept(forgetOne(userId, k.at))} onClose={() => setUsing(false)} />}
      {copying && <CopyDialog edit={edit} from={shelf} others={copyTo} onClose={() => setCopying(false)} />}
    </div>
  )
}

function CopyDialog({ edit: { unit: u, env, library, names, apply, tell }, from, others, onClose }: { edit: Edit; from: number; others: number[]; onClose: () => void }) {
  const lengthUnit = useLengthUnit()
  const [to, setTo] = useState(others)
  const replaced = to.filter((s) => onShelf(u, s).count)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={`Copy ${names[from]} to`} description={isInside(names[from]) ? 'Everything in it, its backdrop, colours and light.' : wordOf(names[from]) === 'row' ? 'Everything on it.' : 'Everything on it, its backdrop, colours and light.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!to.length} onClick={() => {
            const { unit, left } = copyShelf(u, env, from, to)
            apply(unit)
            tell(`${names[from]} copied to ${to.map((s) => names[s]).join(', ')}`, left.map((l) => `${names[l.shelf]}: ${lostText(l.things, library, lengthUnit)}`).join(' ') || undefined)
            onClose()
          }}>Copy</Button>
        </>
      }>
      <div className={styles.checks}>
        {others.map((s) => <Checkbox key={s} label={names[s]} checked={to.includes(s)} onChange={(e) => setTo(e.target.checked ? [...to, s].sort((a, b) => a - b) : to.filter((x) => x !== s))} />)}
      </div>
      {replaced.length > 0 && <p className={styles.hint}>What is {isInside(names[from]) ? 'in' : 'on'} {replaced.map((s) => names[s]).join(', ')} now goes. Undo brings it back.</p>}
    </Dialog>
  )
}
