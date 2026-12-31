import type { GroupDrag } from '../scene/drag'
import { isDrawerUnit } from '../plan/units'
import { evenRows, FIRST_ROW_MM, ROW_GAP_MM } from '../props/props'
import { newUnit, type UnitValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'

/** What a person can start from; only switched-on unit types. Null = none is switched on. */
export function counterTypes(all: UnitTypeOption[]): Record<CounterKind, UnitTypeOption | null> {
  const on = all.filter((t) => t.isActive)
  const first = (list: UnitTypeOption[], ...names: RegExp[]) => names.map((n) => list.find((t) => n.test(t.name))).find(Boolean) ?? null
  const flat = on.filter((t) => t.glass !== 'Box' && t.glass !== 'AllRound')
  const boxes = (t: UnitTypeOption) => (t.nichesAcross ?? 1) * (t.nichesDown ?? 1)
  const [boards, cases] = [flat.filter((t) => (t.railGapMm ?? 0) > 0), flat.filter((t) => boxes(t) > 1 && !t.baseHeightMm)]
  const niches = flat.filter((t) => t.fromFloorMm != null && !t.baseHeightMm && !t.shelfHeights.length && boxes(t) < 2 && !t.railGapMm)
  const walls = flat.filter((t) => ![...boards, ...cases, ...niches].includes(t))
  const free = on.filter((t) => (t.glass === 'Box' || t.glass === 'AllRound') && !isDrawerUnit(t))
  return {
    'Wall counter': first(walls, /(shelf|wall) showcase/i, /showcase/i, /wall/i), 'Front counter': first(free, /front counter/i, /^counter$/i, /counter/i, /./),
    'Dikko board': first(boards, /dikko/i, /./), Niche: first(niches, /niche/i, /./), 'Niche counter': first(cases, /niche/i, /./),
  }
}
export const COUNTER_KINDS = ['Wall counter', 'Front counter', 'Niche counter', 'Niche', 'Dikko board'] as const
export type CounterKind = (typeof COUNTER_KINDS)[number]

const USUAL_HEIGHT_MM = 900
/** The empty counter one starts with: a cabinet without shelves, a board with its rows, an arched niche (as its picture) or a case on the wall. */
export function startUnit(type: UnitTypeOption, kind: CounterKind, topShape: UnitValues['topShape'] = 'RoundArch'): UnitValues {
  const u: UnitValues = { ...newUnit(type, '', { xMm: 0, yMm: 0 }), shelfLooks: [], nicheMerges: null }
  if (kind === 'Dikko board') return { ...u, shelfHeights: u.shelfHeights || evenRows(3, FIRST_ROW_MM, ROW_GAP_MM).filter((h) => h < u.heightMm - u.baseHeightMm).join(', ') }
  const hung = { shelfHeights: '', onWall: true, fromFloorMm: u.fromFloorMm ?? USUAL_HEIGHT_MM }
  if (kind === 'Niche') return { ...u, ...hung, topShape, nicheMerges: [] }
  if (kind === 'Niche counter') return { ...u, ...hung, topShape: 'Flat', nicheMerges: [] }
  return { ...u, shelfHeights: '' }
}

/** Nothing can be dragged: the read-only pages. */
export const NO_DRAG: GroupDrag = { canDrag: () => false, begin: () => null, onRemove: () => undefined, onLevel: () => undefined }

const AUTO_NAME = new RegExp(`^(${COUNTER_KINDS.join('|')}) \\d+$`)
export const isAutoName = (name: string) => AUTO_NAME.test(name.trim())
/** "Wall counter 3": the next number not used yet. */
export function nextName(kind: string, used: string[]): string {
  const taken = new Set(used.map((n) => n.trim().toLowerCase()))
  let n = 1
  while (taken.has(`${kind} ${n}`.toLowerCase())) n++
  return `${kind} ${n}`
}
