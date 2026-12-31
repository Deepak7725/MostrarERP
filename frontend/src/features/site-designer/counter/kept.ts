import type { Library } from '../scene/look'
import type { ShelfLook } from '../siteDesignsApi'
import type { Things } from './shelves'

// "Keep it, to use again later" (the owner's sketch): what stands on a shelf, with its backdrop, kept for the next counter.
// shortcut: kept on this device for this person, as unsaved changes are; give it a place on the server when others should use it too.

export interface Kept {
  /** Kept at (ISO); also what tells two apart. */
  at: string
  /** A hanging row's things only go in a row. */
  row: boolean
  things: Things
  look: ShelfLook
}
/** Of rows, and of everything else: each list can then be made shorter where it shows. */
export const MOST = 20
const keyOf = (userId: number) => `mostrar.kept-shelves.${userId}`

export function readKept(userId: number): Kept[] {
  try {
    const list = JSON.parse(localStorage.getItem(keyOf(userId)) ?? '[]') as Kept[]
    return Array.isArray(list) ? list.filter((k) => typeof k?.at === 'string' && k.look && [k.things?.bases, k.things?.trays, k.things?.placements].every(Array.isArray)) : []
  } catch {
    return []
  }
}
function write(userId: number, list: Kept[]): boolean {
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify(list))
    return true
  } catch {
    return false
  }
}
/** Both start from what the device holds now: another tab may have kept or forgotten one since. */
export function keepOne(userId: number, one: Kept): { list: Kept[]; why?: string } {
  const now = readKept(userId)
  if (now.filter((k) => k.row === one.row).length >= MOST) return { list: now, why: `You have kept ${MOST} already. Forget one first: tap “Use one you kept”.` }
  return write(userId, [one, ...now]) ? { list: [one, ...now] } : { list: now, why: 'This device has no room for it.' }
}
export function forgetOne(userId: number, at: string): Kept[] {
  const now = readKept(userId)
  const list = now.filter((k) => k.at !== at)
  return write(userId, list) ? list : now
}

/** As new rows, at today's prices; a colour or picture that is gone becomes the standard one. Null = a prop, base or tray in it is gone or switched off. */
export function freshKept({ things, look }: Kept, library: Library): { things: Things; look: ShelfLook } | null {
  const colour = (id: number | null | undefined) => (library.colours.some((c) => c.id === id && c.isActive) ? id! : null)
  const base = (id: number | null) => library.baseTypes?.find((t) => t.id === id && t.isActive)
  const tray = (id: number | null) => library.trayTypes?.find((t) => t.id === id && t.isActive)
  if (!things.placements.every((p) => library.props.some((x) => x.id === p.propId && x.isActive)) || !things.bases.every((b) => b.baseTypeId === null || base(b.baseTypeId)) || !things.trays.every((t) => t.trayTypeId === null || tray(t.trayTypeId))) return null
  return {
    look: { ...look, backColourId: colour(look.backColourId), backdropId: library.backdrops.some((b) => b.id === look.backdropId && b.isActive) ? look.backdropId : null, depthMm: null },
    things: {
      ...things,
      placements: things.placements.map((p) => ({ ...p, id: null, bodyColourId: colour(p.bodyColourId), metalColourId: colour(p.metalColourId) })),
      bases: things.bases.map((b) => ({ ...b, id: null, colourId: colour(b.colourId), rate: base(b.baseTypeId)?.rate ?? b.rate })),
      trays: things.trays.map((t) => ({ ...t, id: null, colourId: colour(t.colourId), padColourId: colour(t.padColourId), rate: tray(t.trayTypeId)?.rate ?? t.rate })),
    },
  }
}
