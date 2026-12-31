import { useMemo } from 'react'
import { useMediaQuery } from '../../../shared/hooks/useMediaQuery'
import { formatLength, useLengthUnit } from '../../../shared/length/lengthUnit'
import { AlignHorizontalJustifyCenter, ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Minus, Plus, Replace, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import { Button, ChoiceChips, PictureButton } from '../../../shared/ui'
import type { BaseType, TrayType } from '../../design-library/designLibraryApi'
import { Nudge } from '../props/PlaceControls'
import { levelKey } from '../props/props'
import { MAX_BASE_HEIGHT_MM, MAX_BASE_MM, MIN_BASE_HEIGHT_MM, MIN_BASE_MM } from '../scene/bases'
import { STEP_MM, type GroupDrag, type GroupHit } from '../scene/drag'
import { canTurn, poseOf, type Move } from '../scene/landing'
import type { SceneUnit } from '../scene/look'
import type { UnitValues } from '../siteDesignSchema'
import { addLike, addTray, COUNTER, changeBase, changeProp, changeTray, dropProp, dropTray, MAX_RAISE_MM, nearest, pieceAt, RAISE_STEP_MM, raiseBy, rowOf, ROWS, sizeBase, standOn, straight, toPlace, TURN_STEP, turnBy, type Row } from './arrange'
import { lostText, nameOf, propLabel, turnText } from './names'
import { BasePicture, PropPicture, TrayPicture } from './pictures'
import { placeBase } from './placeBase'
import { groundShelf, here, lift, put, sceneOf, thisOne, wordOf, type Result } from './shelves'
import { Colours, type Edit } from './ShelfPanel'
import { SizeSlider } from './SizeSlider'
import styles from './Counter.module.css'

/** The tapped prop, base or trays, by name, with everything that can be done to it. */
export function ThingCard({ edit, hit, drag, onLook, onHit, onChange, onRemoveBase, onLevel, onShelf }: {
  edit: Edit
  hit: GroupHit
  drag: GroupDrag
  /** The counter while an arrow is held; null = as it is. */
  onLook: (unit: SceneUnit | null) => void
  /** Another thing is the chosen one now; null = none. */
  onHit: (hit: GroupHit | null) => void
  /** Opens the pictures to swap it for. */
  onChange: () => void
  onRemoveBase: (index: number) => void
  onLevel: (way: 1 | -1) => void
  /** Into another box of a niche counter. */
  onShelf: (shelf: number) => void
}) {
  const { unit: u, env, library, words, names, order, apply, onDraft, refuse, tell } = edit
  const lengthUnit = useLengthUnit()
  const narrow = useMediaQuery('(max-width: 899px)')
  const short = narrow || hit.base !== undefined // the props that go on it must not be far under the card
  const name = nameOf(hit, u, library, lengthUnit)
  const base = hit.base !== undefined ? u.bases[hit.base] : undefined
  const tray = hit.tray !== undefined ? u.trays[hit.tray] : undefined
  const prop = hit.placement !== undefined ? u.placements[hit.placement] : undefined
  const shelf = hit.base !== undefined ? groundShelf({ onBase: hit.base + 1 }, u.bases) : groundShelf(tray ?? prop ?? {}, u.bases)
  const word = wordOf(names[shelf])
  const take = (r: Result, title = `${name} not copied`) => (r.unit ? apply(r.unit) : refuse(r.why, title))

  const copy = () => {
    if (prop) return take(addLike(u, env, shelf, prop, prop.onBase ? prop.onBase - 1 : undefined))
    if (tray) return take(addTray(u, env, shelf, { ...tray, id: tray.trayTypeId } as unknown as TrayType, tray, tray.onBase ? tray.onBase - 1 : undefined))
    if (base!.onBase) return placeBase(edit, shelf, { ...base!, id: base!.baseTypeId } as unknown as BaseType, base!.colourId, base!.onBase - 1, { name, copy: true })
    const fresh = <T extends { id: number | null }>(x: T): T => ({ ...x, id: null })
    const set = lift(u, shelf, hit.base)
    const { unit, left } = put(u, env, shelf, { ...set, bases: set.bases.map(fresh), trays: set.trays.map(fresh), placements: set.placements.map(fresh) })
    if (unit.bases.length === u.bases.length) return refuse('No room left', `${name} not copied`)
    apply(unit, { unit: COUNTER, base: u.bases.length, rotationY: 0 })
    if (left.length) tell(`${name} copied`, lostText(left, library, lengthUnit))
  }
  const remove = () => {
    if (hit.base !== undefined) return onRemoveBase(hit.base)
    apply(tray ? dropTray(u, env, hit.tray!) : dropProp(u, env, hit.placement!, hit.piece), tray && tray.count > 1 ? hit : null)
    tell(`${name} removed`)
  }
  const paint = (colourId: number | null) => {
    if (prop) return apply({ ...u, placements: u.placements.map((p) => (p === prop ? { ...p, bodyColourId: colourId } : p)) })
    apply(tray ? { ...u, trays: u.trays.map((t) => (t === tray ? { ...t, colourId } : t)) } : { ...u, bases: u.bases.map((b) => (b === base ? { ...b, colourId } : b)) })
  }
  const subBases = base && !base.onBase ? (library.baseTypes ?? []).filter((t) => t.isActive && t.isSubBase) : []

  const levels = order.length > 1 && !base?.onBase && word !== 'box' && (
    <>
      <Button size="sm" icon={<ArrowUp />} onClick={() => onLevel(1)}>{word === 'shelf' ? 'Shelf' : 'Row'} up</Button>
      <Button size="sm" icon={<ArrowDown />} onClick={() => onLevel(-1)}>{word === 'shelf' ? 'Shelf' : 'Row'} down</Button>
    </>
  )
  const arrows = drag.canDrag(hit) && <Arrows key={JSON.stringify(hit)} hit={hit} drag={drag} across={!!tray?.standing || (!!prop && !canTurn(sceneOf(u), env.glass, hit))} onLook={onLook} />
  const more = (
    <>
      {!base && word !== 'row' && (
        <div className={styles.found} role="group" aria-label="Stands on">
          <span className={styles.hint}>Stands on</span>
          {[{ on: undefined as number | undefined, label: `The ${word}` }, ...u.bases.flatMap((_, i) => (groundShelf({ onBase: i + 1 }, u.bases) === shelf ? [{ on: i as number | undefined, label: nameOf({ ...hit, placement: undefined, tray: undefined, base: i }, u, library, lengthUnit) }] : []))].map(({ on, label }) => {
            const now = ((tray ?? prop)!.onBase ?? 0) === (on === undefined ? 0 : on + 1)
            return <Button key={label} size="sm" variant={now ? 'primary' : 'secondary'} aria-pressed={now} onClick={() => {
              if (now) return
              const next = standOn(u, env, hit, on)
              if (next.unit) apply(next.unit, next.hit)
              else refuse(next.why, `${name} not moved`)
            }}>{label}</Button>
          })}
        </div>
      )}
      <Pose edit={edit} hit={hit} name={name} />
      {word === 'box' && !base?.onBase && order.length > 1 && (
        <div className={styles.found} role="group" aria-label="Move it to">
          <span className={styles.hint}>Move it to</span>
          {order.filter((s) => s !== shelf).map((s) => <Button key={s} size="sm" onClick={() => onShelf(s)}>{names[s]}</Button>)}
        </div>
      )}
      <Colours label="Colour" surface={prop ? 'Prop' : 'Board'} part={prop ? 'propBody' : tray ? 'tray' : 'base'} library={library} value={(prop ? prop.bodyColourId : (tray ?? base)?.colourId) ?? null} onChange={paint} />
      {prop && prop.quantity > 1 && <p className={styles.hint}>All {prop.quantity} of these {here(names[shelf])} get the colour.</p>}
      {base && (['widthMm', 'depthMm', 'heightMm'] as const).filter((f) => f !== 'depthMm' || base.shape !== 'Round').map((f) => (
        <SizeSlider key={`${f}-${hit.base}`} label={`Base ${f === 'widthMm' ? 'width' : f === 'depthMm' ? 'depth' : 'height'}`} value={base[f]}
          min={f === 'heightMm' ? MIN_BASE_HEIGHT_MM : MIN_BASE_MM} max={Math.max(base[f], f === 'heightMm' ? Math.min(MAX_BASE_HEIGHT_MM, 500) : Math.min(MAX_BASE_MM, f === 'widthMm' ? u.widthMm : u.depthMm))}
          fit={(mm) => sizeBase(u, env, hit.base!, f, mm)} unit={u} words={words} onDraft={onDraft} onApply={apply} />
      ))}
      {subBases.length > 0 && (
        <div role="group" aria-label="Put a base on top">
          <h3 className={styles.group}>Put a base on top</h3>
          <div className={styles.row}>
            {subBases.map((t) => (
              <PictureButton key={t.id} label={t.name} picture={<BasePicture base={t} />} onClick={() => placeBase(edit, shelf, t, base!.colourId, hit.base)} />
            ))}
          </div>
        </div>
      )}
    </>
  )
  const back = <Button variant="ghost" size="sm" onClick={() => onHit(null)}>Back to {thisOne(names[shelf])}</Button>

  return (
    <section className={styles.card} aria-label={`Chosen: ${name}`}>
      <div className={styles.changeHead}>
        <h2 className={styles.cardName} tabIndex={-1} data-land="card">{name}{tray && tray.count > 1 && ` (${tray.count})`}</h2>
        {short && back}
      </div>
      {base && <p className={styles.hint}>Tap a prop to put it on this base.</p>}
      <div className={styles.buttons}>
        <Button size="sm" icon={<Copy />} onClick={copy}>Copy</Button>
        <Button size="sm" icon={<Replace />} onClick={onChange}>Change</Button>
        {!short && levels}
        <Button size="sm" variant="danger" icon={<Trash2 />} onClick={remove}>{tray && tray.count > 1 ? 'Remove one' : 'Remove'}</Button>
      </div>
      {short ? (
        <details className={styles.tall}>
          <summary>{base ? 'Move, turn, colour and size' : 'Move, turn and colour'}</summary>
          <div className={styles.more}><div className={styles.buttons}>{levels}</div>{arrows}{more}</div>
        </details>
      ) : <>{arrows}{more}{back}</>}
    </section>
  )
}

/** Task K.3: turned in steps, on a step of its own, in the front, middle or back row. The picture turns freely by its ring. */
function Pose({ edit: { unit: u, env, apply, refuse }, hit, name }: { edit: Edit; hit: GroupHit; name: string }) {
  const lengthUnit = useLengthUnit()
  const take = (r: Result, title: string) => (r.unit ? apply(r.unit, hit) : refuse(r.why, title))
  const scene = sceneOf(u)
  const { turn, raiseMm } = poseOf(scene, env.glass, env.props, hit)
  const row = rowOf(u, env, hit)
  const middle = <Button size="sm" icon={<AlignHorizontalJustifyCenter />} onClick={() => take(toPlace(u, env, hit), `${name} not moved`)}>Put it in the middle</Button>
  if (!canTurn(scene, env.glass, hit)) return <div className={styles.buttons}>{middle}</div>
  return (
    <>
      <div className={styles.shelves}>
        <span className={styles.shelvesName} aria-hidden="true">Turn</span>
        <span className={styles.stepper} role="group" aria-label="Turn">
          <Button variant="secondary" size="sm" iconOnly icon={<RotateCcw />} aria-label={`Turn ${TURN_STEP}° left`} onClick={() => take(turnBy(u, env, hit, 1), `${name} not turned`)} />
          <output aria-label="Turned">{turnText(turn)}</output>
          <Button variant="secondary" size="sm" iconOnly icon={<RotateCw />} aria-label={`Turn ${TURN_STEP}° right`} onClick={() => take(turnBy(u, env, hit, -1), `${name} not turned`)} />
        </span>
        <Button size="sm" variant="ghost" disabled={!turn} onClick={() => take(straight(u, env, hit), `${name} not turned`)}>Straight</Button>
      </div>
      <div className={styles.shelves}>
        <span className={styles.shelvesName} aria-hidden="true">Raise</span>
        <span className={styles.stepper} role="group" aria-label="Raise">
          <Button variant="secondary" size="sm" iconOnly icon={<Minus />} aria-label={`${formatLength(RAISE_STEP_MM, lengthUnit)} lower`} disabled={!raiseMm} onClick={() => take(raiseBy(u, env, hit, -1), `${name} not lowered`)} />
          <output aria-label="Raised">{formatLength(raiseMm, lengthUnit)}</output>
          <Button variant="secondary" size="sm" iconOnly icon={<Plus />} aria-label={`${formatLength(RAISE_STEP_MM, lengthUnit)} higher`} disabled={raiseMm >= MAX_RAISE_MM} onClick={() => take(raiseBy(u, env, hit, 1), `${name} not raised`)} />
        </span>
      </div>
      {row && <ChoiceChips aria-label="Which row" size="sm" value={row.row ?? ('' as Row)} onChange={(to) => take(toPlace(u, env, hit, to), `${name} not moved`)} options={ROWS.map((value) => ({ value, label: value }))} />}
      <div className={styles.buttons}>{middle}</div>
    </>
  )
}

const WAYS = [
  { label: 'Move it left', icon: <ChevronLeft />, dx: -STEP_MM, dz: 0 }, { label: 'Move it back', icon: <ChevronUp />, dx: 0, dz: -STEP_MM },
  { label: 'Move it to the front', icon: <ChevronDown />, dx: 0, dz: STEP_MM }, { label: 'Move it right', icon: <ChevronRight />, dx: STEP_MM, dz: 0 },
]
/** 10 mm a tap; a hold keeps moving. The same moves, checks and Undo as a drag in the picture. */
function Arrows({ hit, drag, across, onLook }: { hit: GroupHit; drag: GroupDrag; across: boolean; onLook: (unit: SceneUnit | null) => void }) {
  const held: { now: Move | null } = useMemo(() => ({ now: null }), [])
  return (
    <div className={styles.arrows} role="group" aria-label="Move it a little">
      {WAYS.filter((w) => !across || !w.dz).map((w) => (
        <Nudge key={w.label} label={w.label} icon={w.icon} onStart={() => { held.now = drag.begin(hit) }} step={() => {
          const at = held.now?.by(w.dx, w.dz)
          if (!at) return false
          onLook(held.now!.look(at.good))
          return !at.why
        }} onEnd={() => { held.now?.end(); held.now = null; onLook(null) }} onCancel={() => { held.now = null; onLook(null) }} />
      ))}
    </div>
  )
}

/** Pictures of what can stand in the place of the chosen thing. A tap swaps it at once; greyed ones do not fit. */
export function ChangePanel({ edit, hit, onHit, onClose }: { edit: Edit; hit: GroupHit; onHit: (hit: GroupHit | null) => void; onClose: () => void }) {
  const { unit: u, env, library, words, apply } = edit
  const lengthUnit = useLengthUnit()
  const choices = useMemo(() => {
    if (hit.base !== undefined) {
      const sub = !!u.bases[hit.base]?.onBase
      return (library.baseTypes ?? []).filter((t) => t.isActive && t.isSubBase === sub && t.id !== u.bases[hit.base!]?.baseTypeId).map((t) => ({ id: t.id, name: t.name, picture: <BasePicture base={t} />, to: changeBase(u, env, hit.base!, t) }))
    }
    if (hit.tray !== undefined) return (library.trayTypes ?? []).filter((t) => t.isActive && t.id !== u.trays[hit.tray!]?.trayTypeId).map((t) => ({ id: t.id, name: t.name, picture: <TrayPicture tray={t} />, to: changeTray(u, env, hit.tray!, t) }))
    return library.props.filter((p) => p.isActive && p.id !== u.placements[hit.placement!]?.propId).map((p) => ({ id: p.id, name: propLabel(p, lengthUnit), picture: <PropPicture prop={p} library={library} />, to: changeProp(u, env, hit.placement!, hit.piece ?? 0, p.id) }))
  }, [u, env, library, hit, lengthUnit])
  const swap = (id: number, next: UnitValues) => {
    const was = u.placements[hit.placement ?? -1]
    const at = was && pieceAt(u, env, hit.placement!, hit.piece ?? 0)
    apply(next, null)
    onHit(at ? nearest(next, env, { propId: id }, levelKey(was), at) : hit)
    onClose()
  }
  return (
    <section className={styles.things} aria-label="Change it to">
      <div className={styles.changeHead}>
        <h2 className={styles.cardName} tabIndex={-1} data-land="card">Change it to</h2>
        <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
      </div>
      {!choices.length && <p className={styles.hint}>There is nothing else like it in the Design library.</p>}
      <ul className={styles.tiles}>
        {[...choices].sort((a, b) => Number(!a.to.unit) - Number(!b.to.unit)).map((c) => (
          <li key={c.id} className={styles.tile}>
            <button type="button" className={styles.tileMain} aria-disabled={!c.to.unit || undefined} onClick={() => { if (c.to.unit) swap(c.id, c.to.unit) }}>
              <span className={styles.picture} aria-hidden="true">{c.picture}</span>
              <span className={styles.tileName}>{c.name}</span>
              {c.to.why && <span className={styles.tileWhy}>{words(c.to.why)}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
