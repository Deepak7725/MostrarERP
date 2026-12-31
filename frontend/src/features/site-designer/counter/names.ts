import { formatLength, type LengthUnit } from '../../../shared/length/lengthUnit'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { levelKey, piecesOf, propName, levelsOf } from '../props/props'
import { baseTiers } from '../scene/bases'
import type { GroupHit } from '../scene/drag'
import type { Library } from '../scene/look'
import { trayGroup } from '../scene/trays'
import type { UnitValues } from '../siteDesignSchema'
import { COUNTER } from './arrange'
import { groundShelf, howMany, sceneOf, type Env, type Lost } from './shelves'

// Task K.2a: what the counter's screen calls things: props with their height in the person's unit, never a bare "23".

/** A variant that only says a size ("H 30", "23", "6.9 cm"). */
const SIZE_ONLY = /^(h\s*)?[\d.]+\s*(mm|cm|inch|in|")?$/i
export const highText = (mm: number, unit: LengthUnit) => `H ${formatLength(mm, unit)}`
/** What a prop's picture says under its name: its height, and the variant when that says more. */
export const propSize = (p: DesignProp, unit: LengthUnit): { high?: string; size?: string } =>
  (!p.heightMm ? { size: p.variantLabel } : { high: highText(p.heightMm, unit), ...(SIZE_ONLY.test(p.variantLabel.trim()) ? {} : { size: p.variantLabel }) })
export const propLabel = (p: DesignProp | undefined, unit: LengthUnit) => (p?.heightMm && SIZE_ONLY.test(p.variantLabel.trim()) ? `${p.productName} · ${highText(p.heightMm, unit)}` : propName(p))

const trayName = (library: Library, id: number | null | undefined) => library.trayTypes?.find((t) => t.id === id)?.name ?? 'Tray'
const baseType = (library: Library, id: number | null | undefined) => library.baseTypes?.find((t) => t.id === id)?.name
/** "Round riser"; with a number only when more bases stand on that shelf or in that box: "Base 2 · Round riser". Those on top of a base count on their own. */
function nameOfBase(u: UnitValues, library: Library, i: number): string {
  const [b, name] = [u.bases[i], baseType(library, u.bases[i]?.baseTypeId)]
  const shelf = groundShelf({ onBase: i + 1 }, u.bases)
  const beside = u.bases.flatMap((x, k) => (!!x.onBase === !!b?.onBase && groundShelf({ onBase: k + 1 }, u.bases) === shelf ? [k] : []))
  const word = b?.onBase ? 'Top base' : 'Base'
  return beside.length > 1 ? [`${word} ${beside.indexOf(i) + 1}`, name].filter(Boolean).join(' · ') : (name ?? word)
}
/** A turn in words, as the thing is seen from the front: a stored turn is clockwise from above, so its front goes to the left. */
export const turnText = (degrees: number) => (!degrees ? 'Straight' : degrees === 180 ? '180°' : degrees < 180 ? `${degrees}° left` : `${360 - degrees}° right`)
export function nameOf(hit: GroupHit, u: UnitValues, library: Library, unit: LengthUnit): string {
  if (hit.tray !== undefined) return trayName(library, u.trays[hit.tray]?.trayTypeId)
  if (hit.base !== undefined) return nameOfBase(u, library, hit.base)
  return propLabel(library.props.find((x) => x.id === u.placements[hit.placement ?? -1]?.propId), unit)
}

/** The shop editor's messages say "Trays 2", "Base 3" (counted over the whole counter) and "J1 Neck New · 23": as people read them here. */
export function plainNames(text: string, u: UnitValues, library: Library, unit: LengthUnit): string {
  const named = text.replace(/\bTrays (\d+)\b/g, (was, n: string) => (u.trays[Number(n) - 1] ? trayName(library, u.trays[Number(n) - 1]!.trayTypeId) : was))
    .replace(/\b(?:sub-)?base (\d+)\b(?! ·)/gi, (was, n: string) => (u.bases[Number(n) - 1] ? nameOfBase(u, library, Number(n) - 1) : was))
  const prop = library.props.filter((p) => named.includes(propName(p))).sort((a, b) => propName(b).length - propName(a).length)[0]
  return prop ? named.replace(propName(prop), propLabel(prop, unit)) : named
}

/** "2 × Ring tray, 1 × Bust · H 380 mm". */
export function lostList(left: Lost[], library: Library, unit: LengthUnit): string {
  const sum = new Map<string, number>()
  for (const { kind, id, n } of left) {
    const name = kind === 'prop' ? propLabel(library.props.find((p) => p.id === id), unit) : kind === 'tray' ? trayName(library, id) : (baseType(library, id) ?? 'Base')
    sum.set(name, (sum.get(name) ?? 0) + n)
  }
  return [...sum].map(([name, n]) => `${n} × ${name}`).join(', ')
}
/** What did not fit after a change; undefined when all found a place. */
export const lostText = (left: Lost[], library: Library, unit: LengthUnit): string | undefined =>
  (left.length ? `${lostList(left, library, unit)} did not fit and ${howMany(left) === 1 ? 'was' : 'were'} removed.` : undefined)

/** Everything on a shelf by name, left to right, for choosing it without the picture; two alike get a number. */
export function thingsOn(u: UnitValues, { glass, props }: Env, library: Library, shelf: number, unit: LengthUnit): { hit: GroupHit; name: string }[] {
  const scene = sceneOf(u)
  const [levels, tiers] = [levelsOf(scene, glass), baseTiers(scene, glass, scene.bases ?? [])]
  const all: { hit: GroupHit; x: number }[] = []
  const add = (x: number, hit: Pick<GroupHit, 'base' | 'tray' | 'placement' | 'piece'>) => all.push({ x, hit: { unit: COUNTER, rotationY: 0, ...hit } })
  u.bases.forEach((_, base) => { if (groundShelf({ onBase: base + 1 }, u.bases) === shelf) add(tiers.find((t) => t.baseNo === base + 1)?.x ?? 0, { base }) })
  u.trays.forEach((t, tray) => { if (groundShelf(t, u.bases) === shelf) add(trayGroup(scene, glass, t)?.box.x0 ?? 0, { tray }) })
  u.placements.forEach((p, placement) => {
    if (groundShelf(p, u.bases) !== shelf || !levels.some((l) => levelKey(l) === levelKey(p))) return
    piecesOf(p, levels, props.find((x) => x.id === p.propId)).forEach((q, piece) => add(q.x, { placement, piece }))
  })
  const named = all.sort((a, b) => a.x - b.x).map(({ hit }) => ({ hit, name: nameOf(hit, u, library, unit) }))
  return named.map((t, i) => {
    const alike = named.filter((o) => o.name === t.name)
    return alike.length > 1 ? { ...t, name: `${t.name} (${named.slice(0, i + 1).filter((o) => o.name === t.name).length})` } : t
  })
}
