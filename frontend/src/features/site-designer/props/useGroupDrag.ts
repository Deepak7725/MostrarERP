import { useRef } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { useToast } from '../../../shared/ui'
import { unitFromValues } from '../scene/look'
import { pieceBlocked } from '../scene/overlaps'
import { nudgeTrays, trayGroup, type SceneTray } from '../scene/trays'
import { dragTo, type DragState, type GroupDrag, type GroupHit } from '../scene/drag'
import type { SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { levelKey, levelsOf, piecesOf, propName, shiftPieces, type PiecePosition } from './props'

type Check = (opts?: { quiet?: boolean }) => boolean

/**
 * Task F.15 (owner, 21 Dec 2026): dragging a tray group or a prop group in the editor's 3D view. Each 10 mm step goes through
 * the same helpers as the F.14 arrows (nudgeTrays / shiftPieces) and the stick-out guard (quietly), so the group stops at the
 * last spot that fits; on release one message offers Undo, like the 2D plan drag (task E.5). Task F.22: a hit with a piece
 * number moves only that prop, which also stops at the other props of its row.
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
  const trayPath = (hit: GroupHit) => `${hit.unit}.trays.${hit.tray!}` as `freeUnits.${number}.trays.${number}`
  const propPath = (hit: GroupHit) => `${hit.unit}.placements.${hit.placement!}` as `freeUnits.${number}.placements.${number}`
  const setTray = (hit: GroupHit, v: Pick<SceneTray, 'fromLeftMm' | 'fromFrontMm'>) => {
    form.setValue(`${trayPath(hit)}.fromLeftMm`, v.fromLeftMm ?? null, { shouldDirty: true })
    form.setValue(`${trayPath(hit)}.fromFrontMm`, v.fromFrontMm ?? null, { shouldDirty: true })
  }
  const setPieces = (hit: GroupHit, positions: PiecePosition[] | null) => form.setValue(`${propPath(hit)}.positions`, positions, { shouldDirty: true })

  /** One 10 mm step and its check: false when refused (the guard put the last good values back). */
  const step = (hit: GroupHit) => (dx: number, dz: number) => {
    if (hit.tray !== undefined) {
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

  return {
    canDrag: (hit) => (hit.tray !== undefined ? !!trayOf(hit) : !!propsOf(hit)),
    onStart: (hit) => {
      check({ quiet: true }) // the values as they are now are the last good ones
      if (hit.tray !== undefined) {
        const t = trayOf(hit)!.t
        const before = { fromLeftMm: t.fromLeftMm ?? null, fromFrontMm: t.fromFrontMm ?? null }
        run.current = { hit, name: `Trays ${hit.tray + 1}`, undo: () => setTray(hit, before), state: { x: 0, z: 0, blockX: 0, blockZ: 0 }, refused: false }
      } else {
        const { pl, prop } = propsOf(hit)!
        const before = pl.positions ? structuredClone(pl.positions) : null
        run.current = { hit, name: hit.piece === undefined ? `${propName(prop)} row` : propName(prop), undo: () => setPieces(hit, before), state: { x: 0, z: 0, blockX: 0, blockZ: 0 }, refused: false }
      }
    },
    onMove: (dx, dz) => {
      const r = run.current
      if (!r) return
      const go = step(r.hit)
      r.state = dragTo({ dx, dz }, r.state, (sx, sz) => go(sx, sz) || ((r.refused = true), false))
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
