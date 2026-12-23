import { useRef } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { useToast } from '../../../shared/ui'
import { unitFromValues } from '../scene/look'
import { baseName, basesNotAllowed, baseTiers, fromLeftOf, numbersAfterRemoving, propsAfterMove, propsRenumbered, shelfOf, traysRenumbered, withoutBase, type SceneBase } from '../scene/bases'
import { baseBlocked, pieceBlocked } from '../scene/overlaps'
import { nudgeTrays, trayGroup, type SceneTray } from '../scene/trays'
import { dragTo, type DragState, type GroupDrag, type GroupHit } from '../scene/drag'
import type { SiteDesignValues, UnitValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { unitByCode } from '../unitByCode'
import { addPiece, levelKey, levelsOf, piecesOf, removePiece, propName, shiftPieces, type PiecePosition } from './props'

type Check = (opts?: { quiet?: boolean }) => boolean

/**
 * Task F.15 (owner, 21 Dec 2026): dragging a tray group or a prop group in the editor's 3D view. Each 10 mm step goes through
 * the same helpers as the F.14 arrows (nudgeTrays / shiftPieces) and the stick-out guard (quietly), so the group stops at the
 * last spot that fits; on release one message offers Undo, like the 2D plan drag (task E.5). Task F.22: a hit with a piece
 * number moves only that prop, which also stops at the other props of its row. Task F.23: a base moves left and right with its
 * sub-bases, props and trays (the E.8c move of the Props tab).
 */
export function useGroupDrag(form: UseFormReturn<SiteDesignValues>, unitTypes: UnitTypeOption[], props: DesignProp[], check: Check): GroupDrag {
  const toast = useToast()
  const run = useRef<{ hit: GroupHit; name: string; undo: () => void; state: DragState; refused: boolean } | null>(null)

  /** The unit, its glass and, for props, the placement's level and prop, read from the latest values. */
  const read = (hit: GroupHit) => {
    const values = form.getValues(hit.unit)
    if (!values) return null
    const unit = unitFromValues(values)
    const glass = unitTypes.find((t) => t.id === unit.unitTypeId)?.glass ?? 'Front'
    return { unit, glass }
  }
  type Unit = NonNullable<ReturnType<typeof read>>
  const trayOf = (hit: GroupHit) => {
    const u = read(hit)
    const t = hit.tray !== undefined ? u?.unit.trays?.[hit.tray] : undefined
    return u && t && trayGroup(u.unit, u.glass, t) ? { ...u, t } : null
  }
  const propsOf = (hit: GroupHit) => {
    const u = read(hit)
    const pl = hit.placement !== undefined ? u?.unit.placements[hit.placement] : undefined
    if (!u || !pl) return null
    const levels = levelsOf(u.unit, u.glass)
    const level = levels.find((l) => levelKey(l) === levelKey(pl))
    const prop = props.find((x) => x.id === pl.propId)
    // The same groups as Place and the arrows: a flat level (not a Dikko row or an L counter's two arms) and a prop with a size.
    return level && !level.arm2 && !level.hang && prop?.lengthMm && prop.widthMm ? { ...u, pl, prop, pieces: piecesOf(pl, levels, prop) } : null
  }
  const baseOf = (hit: GroupHit) => {
    const u = read(hit)
    const bases: SceneBase[] = u?.unit.bases ?? []
    const base = hit.base !== undefined ? bases[hit.base] : undefined
    return u && base && (shelfOf(bases, hit.base!) || !basesNotAllowed(u.unit)) ? { ...u, bases, base, index: hit.base! } : null
  }
  const trayPath = (hit: GroupHit) => `${hit.unit}.trays.${hit.tray!}` as `freeUnits.${number}.trays.${number}`
  const propPath = (hit: GroupHit) => `${hit.unit}.placements.${hit.placement!}` as `freeUnits.${number}.placements.${number}`
  const setTray = (hit: GroupHit, v: Pick<SceneTray, 'fromLeftMm' | 'fromFrontMm'>) => {
    form.setValue(`${trayPath(hit)}.fromLeftMm`, v.fromLeftMm ?? null, { shouldDirty: true })
    form.setValue(`${trayPath(hit)}.fromFrontMm`, v.fromFrontMm ?? null, { shouldDirty: true })
  }
  const setPieces = (hit: GroupHit, positions: PiecePosition[] | null) => form.setValue(`${propPath(hit)}.positions`, positions, { shouldDirty: true })

  /** Puts the base there; the props on it (and on its sub-bases) go along, trays follow by themselves. */
  const setBase = (hit: GroupHit, { unit, glass, bases, index }: NonNullable<ReturnType<typeof baseOf>>, fromLeftMm: number | null) => {
    const next = bases.map((b, i) => (i === index ? { ...b, fromLeftMm } : b))
    form.setValue(`${hit.unit}.bases.${hit.base!}.fromLeftMm` as `freeUnits.${number}.bases.${number}.fromLeftMm`, fromLeftMm, { shouldDirty: true })
    form.setValue(`${hit.unit}.placements` as `freeUnits.${number}.placements`, propsAfterMove(unit, glass, bases, next, unit.placements), { shouldDirty: true })
  }

  /** One 10 mm step and its check: false when refused (the guard put the last good values back). */
  const step = (hit: GroupHit) => (dx: number, dz: number) => {
    if (hit.base !== undefined) {
      const now = baseOf(hit)
      if (!now) return false
      const { unit, glass, bases, index } = now
      const at = fromLeftOf(unit, glass, bases, index)
      const fromLeftMm = Math.max(0, at + dx)
      if (fromLeftMm === at || baseBlocked(unit, glass, props, index, fromLeftMm)) return false
      setBase(hit, now, fromLeftMm)
    } else if (hit.tray !== undefined) {
      const now = trayOf(hit)
      if (!now || (dz && now.t.standing)) return false // standing trays stay against the back
      setTray(hit, nudgeTrays(now.unit, now.glass, now.t, dx, dz))
    } else {
      const now = propsOf(hit)
      if (!now) return false
      const { piece } = hit
      if (piece === undefined) setPieces(hit, shiftPieces(now.pieces, dx, dz))
      else {
        if (pieceBlocked(now.unit, now.glass, props, { placement: hit.placement!, piece }, dx, dz)) return false
        setPieces(hit, now.pieces.map((q, i) => (i === piece ? { x: q.x + dx, z: q.z + dz } : q)))
      }
    }
    return check({ quiet: true })
  }

  type Things = Pick<UnitValues, 'bases' | 'trays' | 'placements'>
  const thingsOf = (hit: GroupHit): Things | null => {
    const v = form.getValues(hit.unit)
    return v ? structuredClone({ bases: v.bases ?? [], trays: v.trays ?? [], placements: v.placements ?? [] }) : null
  }
  const putThings = (hit: GroupHit, next: Partial<Things>) => {
    const path = hit.unit as `freeUnits.${number}`
    if (next.bases) form.setValue(`${path}.bases`, next.bases, { shouldDirty: true })
    if (next.trays) form.setValue(`${path}.trays`, next.trays, { shouldDirty: true })
    if (next.placements) form.setValue(`${path}.placements`, next.placements, { shouldDirty: true })
  }

  /** What the unit holds without the thing, its name, and how to add just that thing to what is there later (null = its place is gone). */
  type Removal = { next: Partial<Things>; name: string; description?: string; addTo: (now: Things) => Partial<Things> | null }

  const removeProp = (hit: GroupHit, { placements }: Things, { unit, glass }: Unit): Removal | null => {
    const gone = placements[hit.placement!]
    if (!gone) return null
    const levels = levelsOf(unit, glass)
    const prop = props.find((x) => x.id === gone.propId)
    const { piece } = hit
    if (piece === undefined) return { next: { placements: placements.filter((p) => p !== gone) }, name: `${propName(prop)} row`, addTo: (now) => ({ placements: [...now.placements, gone] }) }
    const level = levels.find((l) => levelKey(l) === levelKey(gone))
    const at = piecesOf(gone, levels, prop)[piece]
    return {
      next: { placements: removePiece(placements, levels, props, { placement: hit.placement!, piece }) }, name: propName(prop),
      addTo: (now) => (level && at ? { placements: addPiece(now.placements, levels, props, level, at, { propId: gone.propId, bodyColourId: gone.bodyColourId, metalColourId: gone.metalColourId }) } : null),
    }
  }

  const removeTrays = (hit: GroupHit, { trays }: Things, one?: boolean): Removal | null => {
    const gone = trays[hit.tray!]
    if (!gone) return null
    if (!one || Number(gone.count) <= 1) return { next: { trays: trays.filter((t) => t !== gone) }, name: `Trays ${hit.tray! + 1}`, addTo: (now) => ({ trays: [...now.trays, gone] }) }
    const more = (list: Things['trays'], by: number) => list.map((t, i) => (i === hit.tray ? { ...t, count: Number(t.count) + by } : t))
    return {
      next: { trays: more(trays, -1) }, name: `One tray of Trays ${hit.tray! + 1}`,
      addTo: (now) => (now.trays[hit.tray!]?.trayTypeId === gone.trayTypeId ? { trays: more(now.trays, 1) } : null),
    }
  }

  /** A base goes with its sub-bases, props and trays, as when it is dragged; the other bases keep their places (none spreads again). */
  const removeBase = (hit: GroupHit, { bases, trays, placements }: Things, { unit, glass }: Unit): Removal | null => {
    const k = hit.base!
    const scene = unit.bases ?? []
    if (!bases[k] || !scene[k]) return null
    const to = numbersAfterRemoving(scene, k)
    const goes = (no: number | null | undefined) => !!no && to(no) === 0
    const tiers = baseTiers(unit, glass, scene)
    const beside = (i: number) => scene[i]!.onBase === scene[k]!.onBase && shelfOf(scene, i) === shelfOf(scene, k) && tiers.some((t) => t.baseNo === i + 1)
    const fixed = scene.map((b, i) => (beside(i) ? { ...b, fromLeftMm: fromLeftOf(unit, glass, scene, i) } : b))
    const placed = propsAfterMove(unit, glass, scene, fixed, placements)
    const pinned = bases.map((b, i) => ({ ...b, fromLeftMm: fixed[i]!.fromLeftMm ?? null }))
    const [goneProps, goneTrays] = [placed.filter((p) => goes(p.onBase)), trays.filter((t) => goes(Number(t.onBase)))]
    const goneNos = pinned.flatMap((_, i) => (goes(i + 1) ? [i + 1] : []))
    const parent = scene[scene[k]!.onBase - 1]
    return {
      next: { bases: withoutBase(pinned, k), trays: traysRenumbered(trays.filter((t) => !goneTrays.includes(t)), to), placements: propsRenumbered(placed.filter((p) => !goneProps.includes(p)), to) },
      name: baseName(scene, k),
      description: goneProps.length || goneTrays.length || goneNos.length > 1 ? 'With everything on it.' : undefined,
      addTo: (now) => {
        const under = parent ? now.bases[to(scene[k]!.onBase) - 1] : undefined
        if (parent && (!under || Number(under.onBase) || under.shape !== parent.shape || Number(under.widthMm) !== parent.widthMm)) return null
        const back = (no: number) => now.bases.length + goneNos.indexOf(no) + 1 // added at the end, whatever was removed since
        return {
          bases: [...now.bases, ...goneNos.map((no) => ({ ...pinned[no - 1]!, onBase: no === k + 1 ? to(scene[k]!.onBase) : back(k + 1) }))],
          trays: [...now.trays, ...goneTrays.map((t) => ({ ...t, onBase: back(Number(t.onBase)) }))],
          placements: [...now.placements, ...goneProps.map((p) => ({ ...p, onBase: back(p.onBase!) }))],
        }
      },
    }
  }

  /** Task F.25: takes the tapped thing away. Undo puts back just that, so what was changed since stays. */
  const remove = (hit: GroupHit, one?: boolean) => {
    const u = read(hit)
    const before = thingsOf(hit)
    const gone = u && before && (hit.base !== undefined ? removeBase(hit, before, u) : hit.tray !== undefined ? removeTrays(hit, before, one) : removeProp(hit, before, u))
    if (!gone) return
    putThings(hit, gone.next)
    const after = JSON.stringify(thingsOf(hit))
    const { code } = form.getValues(hit.unit)
    const undo = () => {
      const at = unitByCode(form, hit.unit, code)
      const now = at && thingsOf({ ...hit, unit: at })
      const back = now && (JSON.stringify(now) === after ? before : gone.addTo(now)) // nothing else changed: exactly as it was
      if (at && back) putThings({ ...hit, unit: at }, back)
      else toast({ tone: 'error', title: `${gone.name} not put back`, description: 'What it stood on has changed since.' })
    }
    toast({ tone: 'info', title: `${gone.name} removed`, description: gone.description, action: { label: 'Undo', onClick: undo } })
  }

  return {
    onRemove: remove,
    canDrag: (hit) => (hit.base !== undefined ? !!baseOf(hit) : hit.tray !== undefined ? !!trayOf(hit) : !!propsOf(hit)),
    onStart: (hit) => {
      check({ quiet: true }) // the values as they are now are the last good ones
      const { code } = form.getValues(hit.unit)
      const later = (undo: (h: GroupHit) => void) => () => { const unit = unitByCode(form, hit.unit, code); if (unit) undo({ ...hit, unit }) } // task F.32
      if (hit.base !== undefined) {
        const { bases, base } = baseOf(hit)!
        const undo = later((h) => { const now = baseOf(h); if (now) setBase(h, now, base.fromLeftMm ?? null) }) // props added since stay
        run.current = { hit, name: baseName(bases, hit.base), undo, state: { x: 0, z: 0, blockX: 0, blockZ: 0 }, refused: false }
      } else if (hit.tray !== undefined) {
        const t = trayOf(hit)!.t
        const before = { fromLeftMm: t.fromLeftMm ?? null, fromFrontMm: t.fromFrontMm ?? null }
        run.current = { hit, name: `Trays ${hit.tray + 1}`, undo: later((h) => { if (trayOf(h)) setTray(h, before) }), state: { x: 0, z: 0, blockX: 0, blockZ: 0 }, refused: false }
      } else {
        const { pl, prop } = propsOf(hit)!
        const before = pl.positions ? structuredClone(pl.positions) : null
        run.current = { hit, name: hit.piece === undefined ? `${propName(prop)} row` : propName(prop), undo: later((h) => { if (propsOf(h)) setPieces(h, before) }), state: { x: 0, z: 0, blockX: 0, blockZ: 0 }, refused: false }
      }
    },
    onMove: (dx, dz) => {
      const r = run.current
      if (!r) return
      const go = step(r.hit)
      r.state = dragTo({ dx, dz: r.hit.base === undefined ? dz : 0 }, r.state, (sx, sz) => go(sx, sz) || ((r.refused = true), false))
    },
    onCancel: () => {
      run.current?.undo()
      run.current = null
    },
    onEnd: () => {
      const r = run.current
      run.current = null
      if (!r) return
      if (r.state.x === 0 && r.state.z === 0) {
        if (r.refused) toast({ tone: 'error', title: `${r.name} not moved`, description: 'There is no room that way: it would stick out or overlap.' })
        return
      }
      toast({ tone: 'info', title: `${r.name} moved`, description: r.refused ? 'Stopped at the last spot that fits.' : undefined, action: { label: 'Undo', onClick: r.undo } })
    },
  }
}
