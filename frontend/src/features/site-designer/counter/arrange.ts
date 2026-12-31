// Task K.2a: a tap on a picture puts one more thing on a shelf and the shelf stays tidy, as on the website's counter planner: side by side
// while they fit in one row (rings and pads in a row of their own in front), then tall pieces at the back and small ones in front; pairs left and right, an odd one in the middle. What the person moved by hand stays where it is.
import type { BaseType, DesignProp, TrayType } from '../../design-library/designLibraryApi'
import { makeRoom } from '../props/makeRoom'
import { addPiece, levelKey, levelsOf, maxFit, piecesOf, propName, removePiece, shiftPieces, swapPiece, type Level, type PiecePosition, type Placement } from '../props/props'
import { baseName, baseTiers, basesNotAllowed, numbersAfterRemoving, propsAfterMove, shelfOf, subBaseAt, traysAfterMove, traysRenumbered, withoutBase, withSubBase } from '../scene/bases'
import { curveOf, halfFootprint, topAt, turnAbout, wholeTurn } from '../scene/geometry'
import { besideTrays, footprints, freeStretches, inStrip, newIssues, nicheDividers, openingsOn, overlap, surfaceOf, trayGap, trayRow, turnedBox, type Footprint } from '../scene/overlaps'
import { MAX_TRAY_GROUPS, trayGroup, trayLevels, trayNotAllowed, trayPlaces, traySize } from '../scene/trays'
import { STEP_MM, type GroupHit } from '../scene/drag'
import { poseOf, shortReason, thingMover, withPose } from '../scene/landing'
import type { SceneUnit } from '../scene/look'
import type { UnitValues } from '../siteDesignSchema'
import { groundShelf, lastFit, lift, pinBases, problems, put, sceneOf, tooMany, type Env, type Lost, type Result, type Sized } from './shelves'

/** The counter's place in the form. */
export const COUNTER = 'freeUnits.0' as const

type Like = Pick<Placement, 'propId' | 'bodyColourId' | 'metalColourId'>
interface Kind extends Like {
  n: number
  size: { w: number; d: number; h: number }
}
const same = (a: Like, b: Like) => a.propId === b.propId && a.bodyColourId === b.bodyColourId && a.metalColourId === b.metalColourId

// ----- The tidy arrangement -----

interface Piece {
  kind: number
  w: number
  d: number
  h: number
}
/** Rings, pads and trays: things to look down on, for the front of a shelf. */
const LOW_MM = 100
type Stretch = [number, number]

/** Tidy, and standing together in the middle or spread over the whole width (what two merged boxes held). */
type Style = 'close' | 'wide'

/** One row, balanced round the middle of its stretch: pairs go left and right, an odd one takes the middle. */
function balanced(row: Piece[], [x0, x1]: Stretch, style: Style): { piece: Piece; x: number }[] {
  const left: Piece[] = []
  const right: Piece[] = []
  const middle: Piece[] = []
  for (let i = 0; i < row.length; i++) {
    if (row[i + 1]?.kind === row[i]!.kind) { left.push(row[i]!); right.push(row[++i]!) }
    else if (!middle.length) middle.push(row[i]!)
    else (left.length <= right.length ? left : right).push(row[i]!)
  }
  const all = [...left.reverse(), ...middle, ...right]
  const wide = all.reduce((s, p) => s + p.w, 0)
  const gap = Math.min((x1 - x0 - wide) / all.length, style === 'wide' ? Infinity : (wide / all.length) * 1.2 + 40) // a few pieces stand together, not at the far ends
  let x = (x0 + x1 - wide - gap * (all.length - 1)) / 2
  return all.map((piece) => {
    const at = x + piece.w / 2
    x += piece.w + gap
    return { piece, x: at }
  })
}

/** The right half of a shelf is the mirror of the left one. */
const mirrored = (row: Piece[], [a, b]: Stretch, middle: number, style: Style) => balanced(row, [a, b], style).map((q) => ((a + b) / 2 > middle + 1 ? { ...q, x: a + b - q.x } : q))

/** A row shared over the free stretches, each piece where most room is left; null = it does not fit. */
function share(row: Piece[], stretches: Stretch[]): Piece[][] | null {
  const free = stretches.map(([a, b]) => b - a)
  const out: Piece[][] = stretches.map(() => [])
  for (const p of row) {
    const k = free.indexOf(Math.max(...free))
    if (k < 0 || free[k]! < p.w) return null
    out[k]!.push(p)
    free[k]! -= p.w
  }
  return out
}

/** Rows one behind the other in one strip of a shelf round `middle`, `bands` back to front; null = no room. */
function rowsIn(stretches: Stretch[], middle: number, z0: number, z1: number, bands: Piece[][], style: Style): { piece: Piece; x: number; z: number }[] | null {
  const rows: Piece[][] = []
  for (const band of bands) {
    const greedy: Piece[][] = [[]]
    for (const p of band) {
      if (share([...greedy.at(-1)!, p], stretches)) greedy.at(-1)!.push(p)
      else if (share([p], stretches)) greedy.push([p])
      else return null
    }
    const each = Math.ceil(band.length / greedy.length)
    const fair = greedy.map((_, i) => band.slice(i * each, (i + 1) * each)).filter((r) => r.length)
    rows.push(...(fair.every((r) => share(r, stretches)) ? fair : greedy))
  }
  const deep = rows.map((r) => Math.max(...r.map((p) => p.d)))
  const spare = z1 - z0 - deep.reduce((s, d) => s + d, 0)
  if (spare < 0) return null
  let z = z0
  return rows.flatMap((row, i) => {
    z += spare / rows.length / 2
    const at = z + deep[i]! / 2
    z += deep[i]! + spare / rows.length / 2
    return share(row, stretches)!.flatMap((part, k) => (part.length ? mirrored(part, stretches[k]!, middle, style) : [])).map((q) => ({ ...q, z: at }))
  })
}

/** Where every piece of these kinds stands on a level beside `taken`; null = they do not all fit. */
function tidy(level: Pick<Level, 'x0' | 'x1' | 'z0' | 'z1' | 'clear' | 'hang'>, taken: Pick<Footprint, 'kind' | 'x0' | 'x1' | 'z0' | 'z1'>[], kinds: Kind[], style: Style): PiecePosition[][] | null {
  if (kinds.some((k) => k.size.h > level.clear)) return null
  const order = kinds.map((k, kind) => ({ k, kind })).filter(({ k }) => k.n > 0)
    .sort((a, b) => b.k.size.h - a.k.size.h || a.k.propId - b.k.propId || (a.k.bodyColourId ?? 0) - (b.k.bodyColourId ?? 0) || (a.k.metalColourId ?? 0) - (b.k.metalColourId ?? 0))
  if (!order.length) return kinds.map(() => [])
  const tallest = order[0]!.k.size.h || 1
  const bands: Piece[][] = [[], [], []]
  for (const { k, kind } of order) bands[k.size.h > tallest * 0.66 ? 0 : k.size.h > tallest * 0.33 ? 1 : 2]!.push(...Array.from({ length: k.n }, () => ({ kind, w: k.size.w, d: k.size.d, h: k.size.h })))
  const used = bands.filter((b) => b.length)
  const all = used.flat()
  const [z0, z1] = [level.z0, level.z1]
  const middle = (level.x0 + level.x1) / 2
  if (level.hang) { // a Dikko row: one line on the rails, each pressed to the back
    if (all.reduce((s, p) => s + p.w, 0) > level.x1 - level.x0 || all.some((p) => p.d > z1 - z0)) return null
    const line = balanced(all, [level.x0, level.x1], style)
    return kinds.map((k, i) => line.filter((q) => q.piece.kind === i).map((q) => ({ x: Math.round(q.x), z: Math.round(z0 + k.size.d / 2) })))
  }
  const free = (a: number, b: number): Stretch[] => freeStretches(inStrip(taken, a, b), level.x0, level.x1)
  // Side by side when that fits, only what is low in front; then tall behind small; else as few rows as it takes. Spread wide, all in one row first.
  const whole = (list: Piece[][]) => rowsIn(free(z0, z1), middle, z0, z1, list, style)
  const oneRowEach = (list: Piece[][]) => (list.every((b) => share(b, free(z0, z1))) ? whole(list) : null)
  const tallAndLow = [all.filter((p) => p.h > LOW_MM), all.filter((p) => p.h <= LOW_MM)].filter((b) => b.length)
  const ways: (() => ReturnType<typeof rowsIn>)[] = [...(style === 'wide' ? [() => oneRowEach([all])] : []), () => oneRowEach(tallAndLow), () => whole(used), () => whole([all])]
  if (taken.length) { // behind and in front of what stands in the middle
    const [back, front] = [Math.min(...taken.map((t) => t.z0)), Math.max(...taken.map((t) => t.z1))]
    const strip = (a: number, b: number, list: Piece[][]) => (!list.length ? [] : b > a ? rowsIn(free(a, b), middle, a, b, list, style) : null)
    // Trays lie in front: what is tall stands behind them over the whole width, what is as low as they are lies beside them.
    if (taken.every((t) => t.kind === 'tray') && front > z1 - 1) {
      const [tall, low] = [(p: Piece) => p.h > LOW_MM, (p: Piece) => p.h <= LOW_MM].map((is) => used.map((b) => b.filter(is)).filter((b) => b.length))
      ways.unshift(() => { const [p, q] = [strip(z0, back, tall!), strip(back, z1, low!)]; return p && q && [...p, ...q] })
    }
    if (used.length > 1) ways.push(() => { const [p, q] = [strip(z0, back, used.slice(0, 1)), strip(front, z1, used.slice(1))]; return p && q && [...p, ...q] })
    ways.push(() => strip(front, z1, used), () => strip(z0, back, used), () => strip(front, z1, [all]), () => strip(z0, back, [all]))
  }
  for (const way of ways) {
    const found = way()
    if (found) return kinds.map((_, i) => found.filter((q) => q.piece.kind === i).map((q) => ({ x: Math.round(q.x), z: Math.round(q.z) })))
  }
  return null
}

/** Levels where pieces have a place of their own; a sloped deck, an L and a row over several openings keep the even rows they always had. */
export const isPlain = (u: UnitValues, l: Level, { glass }: Env) => !l.slope && !l.arm2 && !openingsOn(sceneOf(u), glass, l).length
/** Under a niche's curve a thing this high has less room at the sides: the part of the level where it stands free. */
function underCurve(u: UnitValues, { glass }: Env, l: Level, high: number): Level {
  const curve = curveOf(sceneOf(u), glass)
  if (!curve) return l
  const top = l.y - (sceneOf(u).fromFloorMm ?? 0) + high
  const middle = (l.x0 + l.x1) / 2
  let x0 = l.x0
  while (x0 < middle && topAt(curve, x0) < top) x0 += 5
  return { ...l, x0: Math.min(x0, middle), x1: Math.max(l.x0 + l.x1 - x0, middle) }
}
/** On a turned base things are laid out as if it was not turned, then turned with it (task K.3). */
const turnedWith = (l: Level, q: PiecePosition): PiecePosition => {
  if (!l.turned) return q
  const at = turnAbout(l.turned, q.x, q.z)
  return { x: Math.round(at.x), z: Math.round(at.z), turn: wholeTurn(l.turned.degrees) }
}
const flatOn = (l: Level, f: Footprint): Footprint => {
  if (!l.turned) return f
  const at = (f.corners ?? [{ x: f.x0, y: f.z0 }, { x: f.x1, y: f.z0 }, { x: f.x1, y: f.z1 }, { x: f.x0, y: f.z1 }]).map((p) => turnAbout(l.turned!, p.x, p.y, true))
  return { ...f, corners: undefined, x0: Math.min(...at.map((p) => p.x)), x1: Math.max(...at.map((p) => p.x)), z0: Math.min(...at.map((p) => p.z)), z1: Math.max(...at.map((p) => p.z)) }
}
const levelOf = (u: UnitValues, key: string, { glass }: Env) => levelsOf(sceneOf(u), glass).find((l) => levelKey(l) === key)
const standsOn = (u: UnitValues, l: Level, { glass, props }: Env) => footprints({ ...sceneOf(u), placements: [] }, glass, props).filter((f) => f.surface === surfaceOf(l, glass))

function kindsOn(u: UnitValues, key: string, props: DesignProp[]): Kind[] | null {
  const out: Kind[] = []
  for (const p of u.placements.filter((x) => levelKey(x) === key)) {
    const there = out.find((k) => same(k, p))
    const size = props.find((x) => x.id === p.propId)
    if (!size?.lengthMm || !size.widthMm) return null
    if (there) there.n += p.quantity
    else out.push({ propId: p.propId, bodyColourId: p.bodyColourId, metalColourId: p.metalColourId, n: p.quantity, size: { w: size.lengthMm, d: size.widthMm, h: size.heightMm ?? 0 } })
  }
  return out
}

// shortcut: under a curve all stand as close to the middle as the highest one must; let small ones go to the sides if people ask for it.
const tidyPlaces = (u: UnitValues, env: Env, l: Level, kinds: Kind[], style: Style): PiecePosition[][] | null =>
  tidy(underCurve(u, env, l, Math.max(0, ...kinds.map((k) => k.size.h))), standsOn(u, l, env).map((f) => flatOn(l, f)), kinds, style)?.map((list) => list.map((q) => turnedWith(l, q))) ?? null

/** The props of a level as these kinds, tidily; null = no room. */
function setKinds(u: UnitValues, env: Env, l: Level, kinds: Kind[], style: Style): UnitValues | null {
  const places = tidyPlaces(u, env, l, kinds, style)
  if (!places) return null
  const old = u.placements.filter((p) => levelKey(p) === levelKey(l))
  const rows = kinds.flatMap((k, i): Placement[] => (k.n > 0
    ? [{ id: old.find((p) => same(p, k))?.id ?? null, propId: k.propId, bodyColourId: k.bodyColourId, metalColourId: k.metalColourId, shelf: l.shelf, board: 0, onBase: l.onBase ?? 0, quantity: k.n, positions: places[i]! }] : []))
  return { ...u, placements: [...u.placements.filter((p) => !old.includes(p)), ...rows] }
}

/** How the level is tidy: nothing there was moved by hand, all of it is where `tidy` puts it, or spread by itself. Null = something was moved. */
function isTidy(u: UnitValues, env: Env, l: Level): Style | null {
  const mine = u.placements.filter((p) => levelKey(p) === levelKey(l))
  if (mine.every((p) => !p.positions)) return 'close'
  const kinds = kindsOn(u, levelKey(l), env.props)
  const text = (list: PiecePosition[]) => list.map((q) => `${q.x},${q.z},${q.turn ?? 0},${q.raiseMm ?? 0}`).sort().join(' ')
  return kinds && ((['close', 'wide'] as const).find((style) => {
    const places = tidyPlaces(u, env, l, kinds, style)
    return places && kinds.every((k, i) => text(mine.filter((p) => same(p, k)).flatMap((p) => p.positions ?? [])) === text(places[i]!))
  }) ?? null)
}

/** After the room on a level changed (wider counter, a new base): what was tidy is made tidy again; what was moved by hand stays. */
export function retidy(before: UnitValues, after: UnitValues, env: Env, only?: string): UnitValues {
  return levelsOf(sceneOf(before), env.glass).reduce((now, l) => {
    const key = levelKey(l)
    if ((only && only !== key) || !before.placements.some((p) => levelKey(p) === key && p.positions)) return now
    const [here, kinds] = [levelOf(now, key, env), kindsOn(now, key, env.props)]
    const style = here && kinds?.length && isPlain(now, here, env) && isTidy(before, env, l)
    return style ? setKinds(now, env, here, kinds, style) ?? now : now
  }, after)
}

const groundOf = (u: UnitValues, shelf: number, env: Env) => levelOf(u, `s${shelf}`, env)
/** Nobody moved the props that stand on this shelf itself by hand; how they stand. */
export const stoodTidy = (u: UnitValues, env: Env, shelf: number) => { const l = groundOf(u, shelf, env); return l && isPlain(u, l, env) ? isTidy(u, env, l) : null }
/** Its props laid out tidily, when that fits; else as they are. */
export function tidyAgain(u: UnitValues, env: Env, shelf: number, style: Style): UnitValues {
  const [l, kinds] = [groundOf(u, shelf, env), kindsOn(u, `s${shelf}`, env.props)]
  const next = l && kinds?.length && isPlain(u, l, env) ? setKinds(u, env, l, kinds, style) : null
  return next && !problems(u, next, env).length ? next : u
}

// ----- Props -----

/** One more prop on this level (a shelf or a base's top); null = no room there. What was placed by hand never moves for it. */
function addOn(u: UnitValues, env: Env, l: Level, like: Like): UnitValues | null {
  const size = env.props.find((x) => x.id === like.propId)
  if (!size?.lengthMm || !size.widthMm) return null
  const key = levelKey(l)
  const { propId, bodyColourId, metalColourId } = like
  const one: Like = { propId, bodyColourId, metalColourId }
  if (!isPlain(u, l, env)) {
    // shortcut: one kind of prop on a sloped deck, an L or a row over several openings; more kinds when tidy() learns those shapes.
    const mine = u.placements.filter((p) => levelKey(p) === key)
    if (mine.some((p) => !same(p, one)) || (mine[0]?.quantity ?? 0) >= maxFit(l, size)) return null
    if (mine[0]) return { ...u, placements: u.placements.map((p) => (p === mine[0] ? { ...p, quantity: p.quantity + 1, positions: null } : p)) }
    return { ...u, placements: [...u.placements, { id: null, ...one, shelf: l.shelf, board: 0, onBase: l.onBase ?? 0, quantity: 1, positions: null }] }
  }
  const kinds = kindsOn(u, key, env.props)
  if (!kinds) return null
  const more = kinds.some((k) => same(k, one)) ? kinds.map((k) => (same(k, one) ? { ...k, n: k.n + 1 } : k))
    : [...kinds, { ...one, n: 1, size: { w: size.lengthMm, d: size.widthMm, h: size.heightMm ?? 0 } }]
  const style = isTidy(u, env, l)
  if (!style) {
    const at = (size.heightMm ?? 0) <= l.clear ? freeSpot(u, env, underCurve(u, env, l, size.heightMm ?? 0), size.lengthMm, size.widthMm) : null
    return at && { ...u, placements: addPiece(u.placements, levelsOf(sceneOf(u), env.glass), env.props, l, at, one) }
  }
  return setKinds(u, env, l, more, style)
}

/** The free spot nearest to `near` (left out: the middle of the level), for a piece beside things placed by hand. */
export function freeSpot(u: UnitValues, { glass, props }: Env, l: Level, w: number, d: number, near: PiecePosition = { x: (l.x0 + l.x1) / 2, z: (l.z0 + l.z1) / 2 }): PiecePosition | null {
  const boxes = footprints(sceneOf(u), glass, props).filter((f) => f.surface === surfaceOf(l, glass))
  let best: { at: PiecePosition; far: number } | null = null
  for (let x = Math.ceil(l.x0 + w / 2); x <= l.x1 - w / 2; x += 20) {
    for (let z = l.hang ? Math.round(l.z0 + d / 2) : Math.ceil(l.z0 + d / 2); z <= l.z1 - d / 2; z += l.hang ? Infinity : 20) {
      const at = turnedWith(l, { x, z })
      const far = Math.hypot(at.x - near.x, at.z - near.z)
      if ((!best || far < best.far) && !boxes.some((b) => overlap(b, turnedBox(at.x, at.z, w, d, at.turn)))) best = { at, far }
    }
  }
  return best && best.at
}

export const BY_HAND = 'No room unless you move something'
/** Why a thing this big finds no place, in a few words. Sizes in mm, as the checks write them. */
export function noRoom(l: Level, w: number, d: number, h: number): string {
  if (h > l.clear) return `Too tall: ${h} mm, room for ${Math.max(0, Math.floor(l.clear))} mm`
  const [wide, deep] = [w > l.x1 - l.x0, d > l.z1 - l.z0]
  if (l.onBase && (wide || deep)) return 'Too big for this base'
  if (wide) return `Too wide: ${w} mm, room for ${Math.floor(l.x1 - l.x0)} mm`
  if (deep) return `Too deep: ${d} mm, room for ${Math.floor(l.z1 - l.z0)} mm`
  return l.onBase ? 'No room left on this base' : 'No room left'
}

/** The levels a new thing may go on: only base `on` (0…) when one is chosen, else the shelf itself and then the bases there. */
const levelsFor = (levels: Level[], u: UnitValues, shelf: number, on?: number) =>
  levels.filter((l) => l.board === 0 && groundShelf(l, u.bases) === shelf && (on === undefined || l.onBase === on + 1))

/** One more prop on a shelf, or on base `on` (0…) when one is chosen: there, or not at all. */
export function addLike(u: UnitValues, env: Env, shelf: number, like: Like, on?: number): Result {
  const levels = levelsFor(levelsOf(sceneOf(u), env.glass), u, shelf, on)
  for (const l of levels) {
    const unit = addOn(u, env, l, like)
    if (unit && tooMany(unit) === null && !problems(u, unit, env).length) return { unit }
  }
  const size = env.props.find((x) => x.id === like.propId)
  const l = levels[0]
  if (!size?.lengthMm || !size.widthMm) return { why: 'Its size is not in the library yet' }
  if (!l) return { why: 'No room left' }
  const why = noRoom(l, size.lengthMm, size.widthMm, size.heightMm ?? 0)
  const free = underCurve(u, env, l, size.heightMm ?? 0)
  if (why.startsWith('No room') && free.x1 - free.x0 < size.lengthMm) return { why: 'Too big under the curve' }
  return { why: why.startsWith('No room') && !isTidy(u, env, l) ? BY_HAND : why }
}

/** Why one more of this prop does not go on the shelf (or on the chosen base), for greying its picture; null = there is room. */
export function propFits(u: UnitValues, env: Env, shelf: number, prop: DesignProp, on?: number): string | null {
  const like = u.placements.find((p) => p.propId === prop.id && groundShelf(p, u.bases) === shelf) ?? { propId: prop.id, bodyColourId: null, metalColourId: null }
  // Only the room, not every check: this runs for each picture on every change. The tap itself checks all.
  if (levelsFor(levelsOf(sceneOf(u), env.glass), u, shelf, on).some((l) => addOn(u, env, l, like))) return null
  return addLike(u, env, shelf, like, on).why ?? null
}

/** One prop less: this piece, else the last of the row. */
export function dropProp(u: UnitValues, env: Env, placement: number, piece?: number): UnitValues {
  const p = u.placements[placement]
  if (!p) return u
  const l = levelOf(u, levelKey(p), env)
  const style = l && isPlain(u, l, env) ? isTidy(u, env, l) : null
  const kinds = style && kindsOn(u, levelKey(p), env.props)
  const tidied = l && kinds && setKinds(u, env, l, kinds.map((k) => (same(k, p) ? { ...k, n: k.n - 1 } : k)), style)
  if (tidied) return tidied
  if (l && !isPlain(u, l, env)) return { ...u, placements: p.quantity > 1 ? u.placements.map((x) => (x === p ? { ...x, quantity: x.quantity - 1, positions: null } : x)) : u.placements.filter((x) => x !== p) }
  return { ...u, placements: removePiece(u.placements, levelsOf(sceneOf(u), env.glass), env.props, { placement, piece: piece ?? p.quantity - 1 }) }
}

/** One prop changed for another where it stands. */
export function changeProp(u: UnitValues, env: Env, placement: number, piece: number, propId: number): Result {
  const p = u.placements[placement]
  if (!p) return { why: 'No room left' }
  const l = levelOf(u, levelKey(p), env)
  if (l && isPlain(u, l, env) && isTidy(u, env, l)) {
    const next = addOn(dropProp(u, env, placement, piece), env, l, { ...p, propId })
    if (next && !problems(u, next, env).length) return { unit: next }
    const size = env.props.find((x) => x.id === propId)
    return { why: noRoom(l, size?.lengthMm ?? 0, size?.widthMm ?? 0, size?.heightMm ?? 0) }
  }
  const next = { ...u, placements: swapPiece(u.placements, levelsOf(sceneOf(u), env.glass), env.props, { placement, piece }, propId) }
  const why = problems(u, next, env)[0]
  return why ? { why } : { unit: next }
}

/** Where a piece stands: its placement and number after a change, found again by its kind and spot. */
export const pieceAt = (u: UnitValues, env: Env, placement: number, piece: number): PiecePosition | undefined => {
  const p = u.placements[placement]
  return p && piecesOf(p, levelsOf(sceneOf(u), env.glass), env.props.find((x) => x.id === p.propId))[piece]
}

// ----- Bases -----

type BaseValues = UnitValues['bases'][number]
const newBase = (t: BaseType, colourId: number | null): BaseValues => ({
  id: null, onBase: 0, colourId, printBackdropId: null, printOn: 'None', shape: t.shape, widthMm: t.widthMm, depthMm: t.depthMm, heightMm: t.heightMm, tiers: t.tiers, stepMm: t.stepMm, baseTypeId: t.id, rate: t.rate ?? 0,
  fromFrontMm: null, turnDegrees: 0, raiseMm: 0,
})

/** Bases changed (the same list otherwise): what was placed by hand on them goes along. */
function withBases(u: UnitValues, env: Env, bases: BaseValues[]): UnitValues {
  const [was, next] = [sceneOf(u), sceneOf({ ...u, bases })]
  return { ...u, bases, placements: propsAfterMove(was, env.glass, was.bases ?? [], next.bases ?? [], u.placements), trays: traysAfterMove(was, env.glass, was.bases ?? [], next.bases ?? [], u.trays) }
}

/** A new base on a shelf, or on base `on` (0…) there. It makes its own room: the props under it stand on it, `off` of them find no place. */
export function addBase(u: UnitValues, env: Env, shelf: number, type: BaseType, colourId: number | null, on?: number): Result & { index?: number; up?: number; off?: number } {
  const scene = sceneOf(u)
  const why = shelf === 0 ? basesNotAllowed(scene) : null
  if (why) return { why }
  const parent = on === undefined ? 0 : on + 1
  const b = newBase(type, colourId)
  const room = makeRoom(scene, env.glass, env.props, { ...b, depthMm: b.shape === 'Round' ? b.widthMm : b.depthMm }, [shelf], parent)
  const l = levelOf(u, parent ? `a${parent}` : `s${shelf}`, env)
  if (l?.hang) return { why: 'A row holds only what hangs' }
  if (!room) return { why: l ? noRoom(l, b.widthMm, b.depthMm, b.heightMm) : 'No room left' }
  if (room.up + room.off && l && !isTidy(u, env, l)) return { why: BY_HAND } // it would lift what stands there
  const held = u.bases.map((x, k) => ({ ...x, fromLeftMm: room.fromLeft[k] ?? null }))
  const placed = { ...b, shelf: parent ? 0 : room.shelf, fromLeftMm: room.fromLeftMm }
  const at = parent ? subBaseAt(u.bases, parent) : u.bases.length
  const next: UnitValues = {
    ...u, placements: room.placements, bases: parent ? withSubBase(held, parent, placed) : [...held, placed],
    trays: parent ? traysRenumbered(u.trays, (no) => (no > at ? no + 1 : no)) : u.trays,
  }
  if (tooMany(next)) return { why: tooMany(next)! }
  const tidied = parent ? next : retidy(u, next, env, `s${shelf}`)
  return { unit: problems(u, tidied, env).length ? next : tidied, index: at, up: room.up, off: room.off }
}

/** What stands on base k (0…) and on the bases on it. */
export function onBaseCount(u: UnitValues, k: number): number {
  const to = numbersAfterRemoving(u.bases, k)
  const lost = (x: { onBase?: number }) => !!x.onBase && !to(x.onBase)
  return u.placements.filter(lost).reduce((n, p) => n + p.quantity, 0) + u.trays.filter(lost).reduce((n, t) => n + t.count, 0) + u.bases.filter((b) => b.onBase === k + 1).length
}

/** Takes base k (0…) away. 'down' = what stood on it goes on the shelf, as many as fit (`left` = the rest). */
export function dropBase(u: UnitValues, env: Env, k: number, things: 'down' | 'remove'): { unit: UnitValues; left: Lost[] } {
  const shelf = shelfOf(u.bases, k)
  const pinned = pinBases(u, env, shelf) // the bases that stay do not slide
  const to = numbersAfterRemoving(u.bases, k)
  const stays = <T extends { onBase?: number }>(list: T[]) => list.filter((x) => !x.onBase || to(x.onBase)).map((x) => (x.onBase ? { ...x, onBase: to(x.onBase) } : x))
  const without = retidy(u, { ...pinned, bases: withoutBase(pinned.bases, k), trays: stays(u.trays), placements: stays(u.placements) }, env, `s${shelf}`)
  if (things === 'remove') return { unit: without, left: [] }
  const set = lift(u, shelf, k)
  const down = <T extends { onBase?: number }>(x: T): T => ({ ...x, onBase: Math.max(0, (x.onBase ?? 0) - 1) }) // base 1 of the set is the one that goes
  return put(without, env, shelf, { bases: set.bases.slice(1).map((b) => ({ ...down(b), fromLeftMm: null })), trays: set.trays.map(down), placements: set.placements.map(down), middle: set.middle })
}

/** One base wider, deeper or higher; it stops at the last size that fits. */
export function sizeBase(u: UnitValues, env: Env, k: number, field: 'widthMm' | 'depthMm' | 'heightMm', want: number): Sized {
  const b = u.bases[k]!
  return lastFit(u, env, b[field], want, (value) => {
    const bases = u.bases.map((x, i) => (i === k ? { ...x, [field]: value, ...(x.shape === 'Round' && field !== 'heightMm' ? { widthMm: value, depthMm: value } : {}) } : x))
    return retidy(u, withBases(u, env, bases), env)
  })
}

/** Another base in the place of this one; what stands on it stays on it. */
export function changeBase(u: UnitValues, env: Env, k: number, t: BaseType): Result {
  const { id, onBase, colourId, printBackdropId, printOn, fromFrontMm = null, turnDegrees = 0, raiseMm = 0 } = u.bases[k]!
  const base = { ...u.bases[k]!, ...newBase(t, colourId), id, onBase, printBackdropId, printOn, fromFrontMm, turnDegrees, raiseMm }
  const unit = retidy(u, withBases(u, env, u.bases.map((x, i) => (i === k ? base : x))), env)
  const why = problems(u, unit, env)[0]
  return why ? { why } : { unit }
}

// ----- Trays -----

const newTray = (t: TrayType, l: Level, colours: { colourId: number | null; padColourId: number | null }): UnitValues['trays'][number] => ({
  id: null, shelf: l.shelf, onBase: l.onBase ?? 0, count: 1, padType: t.padType, widthMm: t.widthMm, depthMm: t.depthMm, heightMm: t.heightMm, rows: t.rows, columns: t.columns,
  ...colours, trayTypeId: t.id, rate: t.rate ?? 0, standing: false, fromLeftMm: null, fromFrontMm: null, positions: null,
})

/** Trays in one row at the front, round the middle; null = the row is too long. */
const TRAY_GAP_MM = 20
function trayRowAt(l: Level, row: UnitValues['trays']): UnitValues['trays'] | null {
  const wide = row.reduce((n, t) => n + t.count * t.widthMm, 0) + TRAY_GAP_MM * (row.length - 1)
  let at = (l.x1 - l.x0 - wide) / 2
  if (at < 0) return null
  return row.map((t) => {
    const fromLeftMm = Math.round(at)
    at += t.count * t.widthMm + TRAY_GAP_MM
    return { ...t, fromLeftMm, fromFrontMm: 0 }
  })
}
const traysAt = (u: UnitValues, key: string) => u.trays.filter((t) => levelKey({ ...t, board: 0 }) === key)
/** The trays of a level as this row, when nobody placed them by hand before; else null. */
function rowAgain(before: UnitValues, env: Env, key: string, l: Level, row: UnitValues['trays']): UnitValues['trays'] | null {
  const [was, mine] = [levelOf(before, key, env), traysAt(before, key)]
  if (!was || [...mine, ...row].some((t) => t.standing || t.positions)) return null
  const auto = trayRowAt(was, mine)
  return auto?.every((t, i) => t.fromLeftMm === mine[i]!.fromLeftMm && t.fromFrontMm === mine[i]!.fromFrontMm) ? trayRowAt(l, row) : null
}

/** After the counter got wider or a tray went: rows of trays that were round the middle are so again. */
export function centreTrays(before: UnitValues, after: UnitValues, env: Env): UnitValues {
  return levelsOf(sceneOf(after), env.glass).reduce((now, l) => {
    const mine = traysAt(now, levelKey(l))
    const row = mine.length ? rowAgain(before, env, levelKey(l), l, mine) : null
    return row ? { ...now, trays: now.trays.map((t) => row[mine.indexOf(t)] ?? t) } : now
  }, after)
}

/** One more tray, always a thing of its own, on a shelf or on base `on` (0…) when one is chosen. Props that were not placed by hand step aside. */
export function addTray(u: UnitValues, env: Env, shelf: number, type: TrayType, colours: { colourId: number | null; padColourId: number | null }, on?: number): Result {
  const { glass, props } = env
  const scene = sceneOf(u)
  const levels = levelsFor(trayLevels(scene, glass), u, shelf, on).filter((l) => !trayNotAllowed(scene, l.shelf, l.onBase))
  let byHand = false
  for (const l of levels) {
    const [now, mine] = [newTray(type, l, colours), traysAt(u, levelKey(l))]
    const [w, d] = [now.widthMm, now.depthMm]
    const others = [...besideTrays(footprints({ ...scene, placements: [] }, glass, props), l, glass), ...nicheDividers(scene, glass, l)]
    const [gap, row] = [trayGap(others, l, w), trayRow(l, others, w, d)]
    const tidied = isTidy(u, env, l)
    byHand ||= !tidied || (mine.length > 0 && !rowAgain(u, env, levelKey(l), l, mine))
    const free = freeSpot(tidied ? { ...u, placements: [] } : u, env, l, w, d)
    // In the middle at the front, as on the website, with the trays already there; else beside what is there.
    const all = rowAgain(u, env, levelKey(l), l, [...mine, now])
    const tries = [
      all && [...u.trays.map((t) => all[mine.indexOf(t)] ?? t), all.at(-1)!],
      ...[
        { fromLeftMm: Math.max(0, Math.round((l.x1 - l.x0 - w) / 2)), fromFrontMm: 0 }, gap && { fromLeftMm: gap.fromLeftMm ?? 0, fromFrontMm: 0 }, row,
        free && { fromLeftMm: Math.round(free.x - w / 2 - l.x0), fromFrontMm: Math.max(0, Math.round(l.z1 - free.z - d / 2)) },
      ].map((at) => at && [...u.trays, { ...now, fromLeftMm: at.fromLeftMm, fromFrontMm: at.fromFrontMm }]),
    ]
    for (const trays of tries) {
      const unit = trays && retidy(u, { ...u, trays }, env, levelKey(l))
      if (unit && tooMany(unit) === null && !problems(u, unit, env).length) return { unit }
    }
  }
  const l = levels[0]
  if (u.trays.length >= MAX_TRAY_GROUPS) return { why: `A counter holds at most ${MAX_TRAY_GROUPS} trays` }
  const why = l ? noRoom(l, type.widthMm, type.depthMm, type.heightMm) : (trayNotAllowed(scene, shelf) ?? 'No room left')
  return { why: byHand && why === 'No room left' ? BY_HAND : why }
}

/** One tray less in a group; the last one takes the group away. */
export function dropTray(u: UnitValues, env: Env, k: number): UnitValues {
  const t = u.trays[k]
  if (!t) return u
  const next = { ...u, trays: t.count > 1 ? u.trays.map((x, i) => (i === k ? { ...x, count: x.count - 1, positions: x.positions?.slice(0, -1) ?? null } : x)) : u.trays.filter((_, i) => i !== k) }
  return retidy(u, centreTrays(u, next, env), env, levelKey({ ...t, board: 0 }))
}

/** Each tray a row of its own, where it stands now: how a counter saved with several trays in one row opens. The quotation counts them together. */
export function singleTrays(u: UnitValues, { glass }: Pick<Env, 'glass'>): UnitValues {
  if (u.trays.every((t) => t.count === 1) || u.trays.reduce((n, t) => n + t.count, 0) > MAX_TRAY_GROUPS) return u
  const scene = sceneOf(u)
  return { ...u, trays: u.trays.flatMap((t) => {
    const l = trayLevels(scene, glass).find((x) => levelKey(x) === levelKey({ ...t, board: 0 }))
    const places = l && t.count > 1 ? trayPlaces(scene, glass, t) : []
    if (places.length !== t.count) return [t]
    const { lengthMm, widthMm } = traySize(t)
    if (t.positions) return t.positions.map((q, i) => ({ ...t, id: i ? null : t.id, count: 1, positions: [q] }))
    return places.map((q, i) => ({ ...t, id: i ? null : t.id, count: 1, fromLeftMm: Math.max(0, Math.round(q.x - lengthMm / 2 - l!.x0)), fromFrontMm: t.standing ? null : Math.max(0, Math.round(l!.z1 - q.z - widthMm / 2)) }))
  }) }
}

/** Other trays in the place of this group, as many as there were. */
export function changeTray(u: UnitValues, env: Env, k: number, t: TrayType): Result {
  const was = u.trays[k]!
  const tray = { ...was, padType: t.padType, widthMm: t.widthMm, depthMm: t.depthMm, heightMm: t.heightMm, rows: t.rows, columns: t.columns, trayTypeId: t.id, rate: t.rate ?? 0 }
  const unit = retidy(u, { ...u, trays: u.trays.map((x, i) => (i === k ? tray : x)) }, env, levelKey({ ...was, board: 0 }))
  const why = problems(u, unit, env)[0]
  return why ? { why } : { unit }
}

// ----- Another width: what stands there keeps its order and closes up -----

interface Item {
  x0: number
  w: number
  z0: number
  z1: number
  put: (x0: number) => void
}
/** Each thing where it stands, or as little beside it as the ends and its neighbours ask; false = they do not all fit. */
function closeUp(items: Item[], x0: number, x1: number): boolean {
  const row = [...items].sort((a, b) => a.x0 + a.w / 2 - b.x0 - b.w / 2)
  const beside = (a: Item, b: Item) => a.z0 < b.z1 - 1 && b.z0 < a.z1 - 1
  const most: number[] = [] // how far right each one may start
  for (let i = row.length - 1; i >= 0; i--) most[i] = Math.min(x1, ...row.flatMap((b, j) => (j > i && beside(row[i]!, b) ? [most[j]!] : []))) - row[i]!.w
  const at: number[] = []
  for (const [i, a] of row.entries()) {
    const least = Math.max(x0, ...row.flatMap((b, j) => (j < i && beside(a, b) ? [at[j]! + b.w] : [])))
    if (least > most[i]! + 0.5) return false
    at[i] = Math.min(most[i]!, Math.max(least, a.x0))
  }
  row.forEach((a, i) => a.put(at[i]!))
  return true
}

const trayBox = (scene: ReturnType<typeof sceneOf>, glass: Env['glass'], trays: UnitValues['trays'], i: number) => trayGroup(scene, glass, trays[i]!)?.box.x0 ?? 0

/** The counter at another width: tidy shelves are tidied again; on the others everything keeps its place, and closes up when that runs off the shelf. A thing on a base stays on it. */
export function atWidth(u: UnitValues, wider: UnitValues, env: Env): UnitValues {
  const { glass, props } = env
  const was = sceneOf(u)
  const next: UnitValues = structuredClone(centreTrays(u, wider, env))
  const stood = footprints({ ...was, placements: [] }, glass, props)
  for (const l of levelsOf(was, glass).filter((x) => !x.onBase && x.board === 0 && isPlain(u, x, env))) {
    const [key, to] = [levelKey(l), levelOf(wider, levelKey(l), env)]
    const along = to ? (to.x0 + to.x1 - l.x0 - l.x1) / 2 : 0 // a box of a case moves with it (task K.5)
    const mine = traysAt(u, key)
    const loose = !isTidy(u, env, l) // props placed by hand
    if (!to || (!loose && u.bases.every((b) => b.onBase || (b.shelf ?? 0) !== l.shelf || b.fromLeftMm == null) && (!mine.length || rowAgain(u, env, key, l, mine)))) continue
    const items: Item[] = []
    const add = (owner: string, put: Item['put']) => {
      const boxes = stood.filter((f) => f.owner === owner)
      if (!boxes.length) return
      const [x0, x1] = [Math.min(...boxes.map((b) => b.x0)), Math.max(...boxes.map((b) => b.x1))]
      items.push({ x0: x0 + along, w: x1 - x0, z0: Math.min(...boxes.map((b) => b.z0)), z1: Math.max(...boxes.map((b) => b.z1)), put })
    }
    u.bases.forEach((b, i) => { if (!b.onBase && (b.shelf ?? 0) === l.shelf) add(baseName(u.bases, i), (x) => { next.bases[i]!.fromLeftMm = Math.max(0, Math.round(x - to.x0)) }) })
    u.trays.forEach((t, i) => { if (mine.includes(t)) add(`Trays ${i + 1}`, (x) => { if (t.positions) next.trays[i]!.positions = shiftPieces(t.positions, x - trayBox(was, glass, u.trays, i), 0); else next.trays[i]!.fromLeftMm = Math.max(0, Math.round(x - to.x0)) }) })
    if (loose) u.placements.forEach((p, i) => {
      const size = props.find((x) => x.id === p.propId)
      if (levelKey(p) !== key || !size?.lengthMm || !size.widthMm) return
      const pieces = piecesOf(p, [l], size).map((q) => ({ ...q }))
      pieces.forEach((q) => {
        const half = halfFootprint(size.lengthMm!, size.widthMm!, q.turn)
        items.push({ x0: q.x - half.x + along, w: 2 * half.x, z0: q.z - half.z, z1: q.z + half.z, put: (x) => { q.x = Math.round(x + half.x) } })
      })
      next.placements[i]!.positions = pieces
    })
    closeUp(items, to.x0, to.x1)
  }
  // Props placed by hand on a base go along with it.
  const middle = (scene: ReturnType<typeof sceneOf>) => new Map(baseTiers(scene, glass, scene.bases ?? []).map((t) => [t.baseNo, t.x]))
  const [from, to] = [middle(was), middle(sceneOf(next))]
  const goAlong = <T extends { onBase?: number; positions?: PiecePosition[] | null }>(p: T): T => {
    const by = Math.round((to.get(p.onBase ?? 0) ?? 0) - (from.get(p.onBase ?? 0) ?? 0))
    return by && p.positions ? { ...p, positions: shiftPieces(p.positions, by, 0) } : p
  }
  next.placements = next.placements.map(goAlong)
  next.trays = next.trays.map(goAlong)
  return retidy(u, next, env)
}

/** The chosen thing after a change made elsewhere on the counter: a prop is found again by its kind and spot; null = it is gone. */
export function sameThing(before: UnitValues, after: UnitValues, env: Env, hit: GroupHit): GroupHit | null {
  if (hit.base !== undefined) return after.bases[hit.base]?.baseTypeId === before.bases[hit.base]?.baseTypeId && after.bases.length === before.bases.length ? hit : null
  if (hit.tray !== undefined) return after.trays[hit.tray]?.trayTypeId === before.trays[hit.tray]?.trayTypeId && after.trays.length >= before.trays.length ? hit : null
  const was = before.placements[hit.placement ?? -1]
  const at = was && pieceAt(before, env, hit.placement!, hit.piece ?? 0)
  return at ? nearest(after, env, was, levelKey(was), at) : null
}

/** The prop of this kind on this level that stands nearest to a spot. */
export function nearest(u: UnitValues, env: Env, like: Pick<Placement, 'propId'>, key: string, at: PiecePosition): GroupHit | null {
  const levels = levelsOf(sceneOf(u), env.glass)
  let best: { hit: GroupHit; far: number } | null = null
  for (const [placement, p] of u.placements.entries()) {
    if (p.propId !== like.propId || levelKey(p) !== key) continue
    for (const [piece, q] of piecesOf(p, levels, env.props.find((x) => x.id === p.propId)).entries()) {
      const far = Math.hypot(q.x - at.x, q.z - at.z)
      if (!best || far < best.far) best = { hit: { unit: COUNTER, placement, piece, rotationY: 0 }, far }
    }
  }
  return best?.hit ?? null
}

/** A prop that was refused, as if it stood there: only for the picture, never for the design. Null = nothing to show (its size is not known, or it would fit). */
export function asIfThere(u: UnitValues, env: Env, shelf: number, like: Like, on?: number): { unit: SceneUnit; hit: GroupHit } | null {
  const l = levelsFor(levelsOf(sceneOf(u), env.glass), u, shelf, on)[0]
  const size = env.props.find((x) => x.id === like.propId)
  if (!l || !size?.lengthMm || !size.widthMm) return null
  const at = freeSpot(u, env, l, size.lengthMm, size.widthMm) ?? turnedWith(l, { x: Math.round((l.x0 + l.x1) / 2), z: Math.round(l.hang ? l.z0 + size.widthMm / 2 : (l.z0 + l.z1) / 2) })
  const unit = { ...u, placements: [...u.placements, { ...like, id: null, shelf: l.shelf, board: 0, onBase: l.onBase ?? 0, quantity: 1, marginLeftMm: null, marginRightMm: null, gapMm: null, positions: [at] }] }
  return problems(u, unit, env).length ? { unit: sceneOf(unit), hit: { unit: COUNTER, rotationY: 0, placement: u.placements.length, piece: 0 } } : null
}

// ----- By hand: turned, on a step, in the front, middle or back row, on another level (task K.3) -----

/** What the 3D's own functions changed, back in the form's values. */
export const written = (u: UnitValues, s: SceneUnit): UnitValues => ({
  ...u, placements: s.placements,
  bases: u.bases.map((b, i) => { const t = s.bases?.[i]; return t ? { ...b, fromLeftMm: t.fromLeftMm ?? null, fromFrontMm: t.fromFrontMm ?? null, turnDegrees: t.turnDegrees ?? 0, raiseMm: t.raiseMm ?? 0 } : b }),
  trays: u.trays.map((b, i) => { const t = s.trays?.[i]; return t ? { ...b, fromLeftMm: t.fromLeftMm ?? null, fromFrontMm: t.fromFrontMm ?? null, positions: t.positions ?? null } : b }),
})
/** The new problems a changed scene brings: what a drag or a turn is judged by. */
export const judging = (u: UnitValues, { glass, props }: Env) => { const was = sceneOf(u); return (next: SceneUnit) => newIssues(was, next, glass, props) }

const posed = (u: UnitValues, env: Env, hit: GroupHit, to: { turn?: number; raiseMm?: number }): Result => {
  const next = withPose(sceneOf(u), env.glass, env.props, hit, to)
  const why = judging(u, env)(next)
  return why.length ? { why: why.find((p) => p.includes('Too tall')) ?? `${shortReason(why)}.` } : { unit: written(u, next) }
}
export const TURN_STEP = 15
/** How deep two footprints stand in each other (mm); 0 or less = they do not. */
function depthIn(a: Footprint, b: Footprint): number {
  const corners = (f: Footprint) => f.corners ?? [{ x: f.x0, y: f.z0 }, { x: f.x1, y: f.z0 }, { x: f.x1, y: f.z1 }, { x: f.x0, y: f.z1 }]
  const [p, q] = [corners(a), corners(b)]
  return Math.min(...[p, q].flatMap((c) => [[c[0]!, c[1]!], [c[1]!, c[2]!]] as const).map(([from, to]) => {
    const long = Math.hypot(to.x - from.x, to.y - from.y) || 1
    const [m, n] = [p, q].map((list) => list.map((c) => (c.x * (to.x - from.x) + c.y * (to.y - from.y)) / long))
    return Math.min(Math.max(...m!), Math.max(...n!)) - Math.max(Math.min(...m!), Math.min(...n!))
  }))
}
/** Every thing on a level with its footprint, props one by one; `name` as the checks write it. */
function footOf(scene: SceneUnit, { glass, props }: Env, l: Level): { hit: Pick<GroupHit, 'base' | 'tray' | 'placement' | 'piece'>; name: string; foot: Footprint }[] {
  const surface = surfaceOf(l, glass)
  const still = footprints({ ...scene, placements: [] }, glass, props).filter((f) => f.surface === surface)
  const owned = (hit: { base: number } | { tray: number }, name: string) => still.filter((f) => f.owner === name).map((foot) => ({ hit, name, foot }))
  return [
    ...(scene.bases ?? []).flatMap((_, base) => owned({ base }, baseName(scene.bases!, base))),
    ...(scene.trays ?? []).flatMap((_, tray) => owned({ tray }, `Trays ${tray + 1}`)),
    ...scene.placements.flatMap((p, placement) => {
      const size = props.find((x) => x.id === p.propId)
      if (levelKey(p) !== levelKey(l) || !size) return []
      return piecesOf(p, [l], size).map((q, piece) => ({ hit: { placement, piece }, name: propName(size), foot: { surface, owner: '', kind: 'prop' as const, ...turnedBox(q.x, q.z, size.lengthMm ?? 0, size.widthMm ?? 0, q.turn) } }))
    }),
  ]
}
/** What a turned thing would stand in ("J1 Neck is in the way."), or deeper in than it does now; null = nothing. The checks do not look at one prop against another. */
export function turnBlock(u: UnitValues, env: Env, hit: GroupHit): (next: SceneUnit) => string | null {
  const l = levelOfHit(u, env, hit)
  const depths = (scene: SceneUnit) => {
    const all = l ? footOf(scene, env, l) : []
    const mine = all.filter((t) => t.hit.base === hit.base && t.hit.tray === hit.tray && t.hit.placement === hit.placement && (hit.piece === undefined || t.hit.piece === hit.piece))
    return all.filter((t) => !mine.includes(t)).map((t) => ({ name: mine.some((m) => m.name === t.name) ? `Another ${t.name}` : t.name, deep: Math.max(1, ...mine.map((m) => depthIn(m.foot, t.foot))) }))
  }
  const was = depths(sceneOf(u))
  return (next) => { const who = depths(next).find((t, i) => t.deep > was[i]!.deep + 0.5); return who ? `${who.name} is in the way.` : null }
}
export const MOVE_FIRST = 'Move it a little first.'
const turned = (u: UnitValues, env: Env, hit: GroupHit, turn: number): Result => {
  const to = { turn: wholeTurn(turn) }
  const blocked = turnBlock(u, env, hit)(withPose(sceneOf(u), env.glass, env.props, hit, to))
  const next = blocked ? { why: blocked } : posed(u, env, hit, to)
  return next.unit ? next : { why: `${next.why} ${MOVE_FIRST}` }
}
/** To the next 15 degrees that way, or why not: never on to another angle than the one asked for. */
export function turnBy(u: UnitValues, env: Env, hit: GroupHit, way: 1 | -1): Result {
  const { turn } = poseOf(sceneOf(u), env.glass, env.props, hit)
  return turned(u, env, hit, ((way > 0 ? Math.floor(turn / TURN_STEP) : Math.ceil(turn / TURN_STEP)) + way) * TURN_STEP)
}
export const straight = (u: UnitValues, env: Env, hit: GroupHit): Result => turned(u, env, hit, 0)
export const RAISE_STEP_MM = 50
export const MAX_RAISE_MM = 1000
export function raiseBy(u: UnitValues, env: Env, hit: GroupHit, way: 1 | -1): Result {
  const { raiseMm } = poseOf(sceneOf(u), env.glass, env.props, hit)
  return posed(u, env, hit, { raiseMm: Math.min(MAX_RAISE_MM, Math.max(0, raiseMm + way * RAISE_STEP_MM)) })
}

const thingAt = (u: UnitValues, hit: GroupHit) => (hit.base !== undefined ? u.bases[hit.base] && { ...u.bases[hit.base]!, shelf: u.bases[hit.base]!.shelf ?? 0, board: 0 } : hit.tray !== undefined ? u.trays[hit.tray] && { ...u.trays[hit.tray]!, board: 0 } : u.placements[hit.placement ?? -1])
export const levelOfHit = (u: UnitValues, env: Env, hit: GroupHit): Level | undefined => { const t = thingAt(u, hit); return t && levelOf(u, levelKey(t), env) }

export const ROWS = ['Front', 'Middle', 'Back'] as const
export type Row = (typeof ROWS)[number]
/** Which row it stands in now; null = in between, or where rows mean nothing (what hangs or leans, and on a turned base). */
export function rowOf(u: UnitValues, env: Env, hit: GroupHit): { row: Row | null } | null {
  const l = levelOfHit(u, env, hit)
  const mover = thingMover(sceneOf(u), env.glass, env.props, hit, () => [])
  if (!l || !mover || mover.across || l.turned || l.slope || l.arm2) return null
  const { box } = mover
  if (box.z1 - box.z0 > l.z1 - l.z0 - 2 * TOUCH_MM) return null // as deep as the shelf: there is one row only
  const near = (a: number, b: number) => Math.abs(a - b) <= TOUCH_MM
  return { row: near(box.z1, l.z1) ? 'Front' : near(box.z0, l.z0) ? 'Back' : near(box.z0 + box.z1, l.z0 + l.z1) ? 'Middle' : null }
}
const TOUCH_MM = 5

/** To the front, middle or back row, straight on when that is free, else at the nearest free place of that row; or (`row` left out) to the middle across. */
export function toPlace(u: UnitValues, env: Env, hit: GroupHit, row?: Row): Result {
  const [l, scene] = [levelOfHit(u, env, hit), sceneOf(u)]
  const mover = thingMover(scene, env.glass, env.props, hit, judging(u, env))
  if (!l || !mover) return { why: 'It cannot be moved.' }
  const { box } = mover
  const dz = !row ? 0 : Math.round(row === 'Front' ? l.z1 - box.z1 : row === 'Back' ? l.z0 - box.z0 : (l.z0 + l.z1 - box.z0 - box.z1) / 2)
  const start = row ? 0 : Math.round((l.x0 + l.x1 - box.x0 - box.x1) / 2)
  if (!dz && !start) return { unit: u }
  for (let by = 0; by <= l.x1 - l.x0; by += STEP_MM) {
    for (const dx of by ? [start - by, start + by] : [start]) if (!mover.why({ dx, dz })) return { unit: written(u, mover.look({ dx, dz })) }
  }
  return { why: `${mover.why({ dx: start, dz })}.` }
}

/** Put there by a person, not by `tidy`: also when something else on its shelf was moved since. */
function placedByHand(u: UnitValues, env: Env, hit: GroupHit): boolean {
  const [p, l] = [u.placements[hit.placement ?? -1], levelOfHit(u, env, hit)]
  const [q, kinds] = [p?.positions?.[hit.piece ?? 0], p && kindsOn(u, levelKey(p), env.props)]
  if (!p || !q || !l || !kinds || q.turn || q.raiseMm || !isPlain(u, l, env)) return true
  const k = kinds.findIndex((x) => same(x, p))
  return !(['close', 'wide'] as const).some((style) => tidyPlaces(u, env, l, kinds, style)?.[k]?.some((t) => t.x === q.x && t.z === q.z))
}

/**
 * A standing backdrop takes the back of a shelf: what stands there goes forward, straight on or beside what is in front of it, else all
 * on the shelf goes forward together. `after` = the counter with the backdrop. `hits` = what was in the way, only what a person put there
 * when there is such a thing; `unit` null = no room in front.
 */
export function forward(u: UnitValues, after: UnitValues, env: Env, shelf: number): { unit: UnitValues | null; hits: GroupHit[]; byHand: boolean } {
  const l = groundOf(after, shelf, env)
  const at = (hit: Pick<GroupHit, 'base' | 'tray' | 'placement' | 'piece'>): GroupHit => ({ unit: COUNTER, rotationY: 0, ...hit })
  const all = !l ? [] : [
    ...after.bases.flatMap((b, base) => (!b.onBase && (b.shelf ?? 0) === shelf ? [at({ base })] : [])),
    ...after.trays.flatMap((t, tray) => (!t.onBase && t.shelf === shelf ? [at({ tray })] : [])),
    ...after.placements.flatMap((p, placement) => (levelKey(p) === levelKey(l) ? (p.positions ?? []).map((_, piece) => at({ placement, piece })) : [])),
  ]
  const mover = (now: UnitValues, hit: GroupHit) => thingMover(sceneOf(now), env.glass, env.props, hit, judging(after, env))
  const short = (hit: GroupHit) => { const m = mover(after, hit); return m && !m.across ? Math.ceil(l!.z0 - m.box.z0) : 0 }
  const back = all.map((hit) => ({ hit, dz: short(hit) })).filter((b) => b.dz > 1)
  const wide = l ? l.x1 - l.x0 : 0
  let unit: UnitValues | null = after
  for (const { hit, dz } of back) {
    const m: ReturnType<typeof mover> = unit && mover(unit, hit)
    if (!m) break
    const free: number | undefined = [0, ...Array.from({ length: Math.floor(wide / STEP_MM) }, (_, i) => [-(i + 1) * STEP_MM, (i + 1) * STEP_MM]).flat()].find((dx) => !m.why({ dx, dz }))
    unit = free === undefined ? null : written(unit!, m.look({ dx: free, dz }))
  }
  if (!unit || problems(u, unit, env).length) {
    const dz = Math.max(...back.map((b) => b.dz))
    unit = all.reduce((now, hit) => { const m = mover(now, hit); return m && !m.across ? written(now, m.look({ dx: 0, dz })) : now }, after)
    if (problems(u, unit, env).length) unit = null
  }
  const mine = back.map((b) => b.hit).filter((hit) => placedByHand(u, env, hit))
  return { unit, hits: mine.length ? mine : back.map((b) => b.hit), byHand: mine.length > 0 }
}

/** The chosen thing on another shelf, row or box, tidily among what is there; a base with everything on it. */
export function toShelf(u: UnitValues, env: Env, hit: GroupHit, shelf: number): { unit: UnitValues; hit: GroupHit | null; why?: undefined } | { unit?: undefined; why: string } {
  const none = { why: 'No room left' }
  if (hit.base !== undefined) {
    const set = lift(u, shelfOf(u.bases, hit.base), hit.base)
    const without = dropBase(u, env, hit.base, 'remove').unit
    const { unit, left } = put(without, env, shelf, set)
    return left.length ? none : { unit, hit: { ...hit, base: without.bases.length } }
  }
  if (hit.tray !== undefined) {
    const t = { ...u.trays[hit.tray]!, onBase: 0 }
    const without = retidy(u, { ...u, trays: u.trays.filter((_, i) => i !== hit.tray) }, env)
    const { unit, left } = put(without, env, shelf, { bases: [], trays: [t], placements: [] })
    return left.length ? none : { unit, hit: { ...hit, tray: unit.trays.length - 1 } }
  }
  const p = u.placements[hit.placement ?? -1]
  if (!p) return none
  const next = addLike(dropProp(u, env, hit.placement!, hit.piece), env, shelf, p)
  if (!next.unit) return next
  const at = next.unit.placements.findIndex((x) => same(x, p) && groundShelf(x, next.unit.bases) === shelf)
  return { unit: next.unit, hit: at < 0 ? null : nearest(next.unit, env, p, levelKey(next.unit.placements[at]!), { x: 0, z: 0 }) }
}

/** Off its base on to the shelf, or on to base `on` (0…) of the same shelf: a prop or a tray, tidily among what is there. */
export function standOn(u: UnitValues, env: Env, hit: GroupHit, on: number | undefined): { unit: UnitValues; hit: GroupHit | null; why?: undefined } | { unit?: undefined; why: string } {
  const [t, p] = [hit.tray !== undefined ? u.trays[hit.tray] : undefined, u.placements[hit.placement ?? -1]]
  const thing = t ?? p
  if (!thing) return { why: 'No room left' }
  const shelf = groundShelf(thing, u.bases)
  const next = t
    ? addTray({ ...u, trays: u.trays.filter((x) => x !== t) }, env, shelf, { ...t, id: t.trayTypeId } as unknown as TrayType, { colourId: t.colourId, padColourId: t.padColourId }, on)
    : addLike(dropProp(u, env, hit.placement!, hit.piece), env, shelf, p!, on)
  if (!next.unit) return next
  if (t) return { unit: next.unit, hit: { ...hit, tray: next.unit.trays.length - 1 } }
  const at = next.unit.placements.find((x) => same(x, p!) && (on === undefined ? !x.onBase && groundShelf(x, next.unit!.bases) === shelf : x.onBase === on + 1))
  return { unit: next.unit, hit: at ? nearest(next.unit, env, p!, levelKey(at), { x: 0, z: 0 }) : null }
}
