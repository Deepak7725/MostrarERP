// Task F.27: a copy of a design's unsaved changes on this device, per person, so a lost connection, a closed browser or an
// ended session never loses a salesperson's work. It goes away once the design is saved or the changes are thrown away.
// Quotations keep theirs the same way (quotations/quotationDraft.ts).
import type { ShopDesign, ShopDesignInput } from './siteDesignsApi'
import type { SiteDesignValues } from './siteDesignSchema'

export interface Draft<V> {
  /** When it was kept (ISO). */
  at: string
  /** The saved version the changes were made on; null = a new one. */
  version: number | null
  values: V
  /** Task F.33: a new design's own key, so saving it again never makes a second design. */
  clientKey?: string
}
/** A copy found on this device, and where it is kept. */
export type KeptDraft<V = SiteDesignValues> = Draft<V> & { key: string }

/** Where a person's copies of one design are kept; a new design's copy belongs to its customer or lead. */
export const draftKey = (userId: number, designId: number | null, party: { customerId: number | null; leadId: number | null }, kind = 'design') =>
  `mostrar.${kind}-draft.${userId}.${designId ?? (party.customerId ? `new-customer-${party.customerId}` : `new-lead-${party.leadId}`)}`

/** Random, as the API wants a key; crypto.randomUUID is missing on a plain http address. */
export const newKey = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b, i) => `${[4, 6, 8, 10].includes(i) ? '-' : ''}${b.toString(16).padStart(2, '0')}`).join('')

/** Task F.33: each open editor keeps its own copy, so two tabs with the same design never write over each other. */
export const ownKey = (key: string, editor: string) => `${key}#${editor}`

const isDesign = (values: unknown) => {
  const v = values as Partial<SiteDesignValues> | null | undefined
  return Array.isArray(v?.walls) && Array.isArray(v.freeUnits)
}

/** The newest copy of this design on this device, whichever tab kept it; `isValid` tells a broken copy of another kind of document. */
export function readDraft<V = SiteDesignValues>(key: string, isValid: (values: unknown) => boolean = isDesign): KeptDraft<V> | null {
  let newest: KeptDraft<V> | null = null
  try {
    for (const k of Object.keys(localStorage)) {
      if (k !== key && !k.startsWith(ownKey(key, ''))) continue
      const d = parsed<V>(localStorage.getItem(k), isValid)
      if (d && (!newest || d.at > newest.at)) newest = { ...d, key: k }
    }
  } catch {
    // storage is off: nothing was kept
  }
  return newest
}

function parsed<V>(text: string | null, isValid: (values: unknown) => boolean): Draft<V> | null {
  try {
    const d = JSON.parse(text ?? 'null') as Draft<V> | null
    return d && typeof d.at === 'string' && !Number.isNaN(Date.parse(d.at)) && isValid(d.values) ? d : null
  } catch {
    return null
  }
}

/** False when the device has no room for it (or storage is off). */
export function keepDraft(key: string, draft: Draft<unknown>): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

/** Removes the copy kept under exactly this key. */
export const dropDraft = (key: string) => {
  try {
    localStorage.removeItem(key)
  } catch {
    // storage is off: nothing was kept either
  }
}

type Row = { id?: number | null } & Record<string, unknown>
const ROWS = ['walls', 'openings', 'units', 'freeUnits', 'placements', 'bases', 'trays'] as const

/** Every saved row as "its parent > list:id"; a unit may move between walls, so it stands on its own. */
function visit(node: object, parent: string, row: (r: Row, key: string) => Row): Record<string, unknown> {
  const out: Record<string, unknown> = { ...node }
  for (const list of ROWS) {
    if (!Array.isArray(out[list])) continue
    out[list] = (out[list] as Row[]).map((r) => {
      const key = list === 'units' || list === 'freeUnits' ? `unit:${r.id}` : `${parent}>${list}:${r.id}`
      return visit(row(r, key), key, row)
    })
  }
  return out
}

/**
 * What was changed while a save was on its way, with the numbers the server gave its rows meanwhile: a row is found again as it was sent,
 * else (changed since) by its place. Without this the next save would send every row as new.
 */
export function takeIds<T extends object>(now: T, sent: object, saved: object): T {
  const [out, was, is] = [{ ...now }, sent, saved] as unknown as Record<string, unknown>[]
  for (const list of ROWS) {
    const [rows, before, after] = [out![list], was![list], is![list]] as (Row[] | undefined)[]
    if (!rows || !before || !after || before.length !== after.length) continue
    const text = before.map((r) => JSON.stringify(r))
    const free = new Set(before.keys())
    const found = rows.map((r) => {
      const k = [...free].find((i) => (r.id != null ? before[i]!.id === r.id : text[i] === JSON.stringify(r)))
      if (k !== undefined) free.delete(k)
      return k
    })
    out![list] = rows.map((r, i) => {
      const k = found[i] ?? (r.id == null && rows.length === before.length && free.delete(i) ? i : undefined)
      return k === undefined ? r : { ...takeIds(r, before[k]!, after[k]!), id: after[k]!.id }
    })
  }
  return out as unknown as T
}

/**
 * Rows the server no longer has (an older copy brought back, or an Undo after Save) are sent as new rows; the server refuses
 * ids it does not know.
 */
export function withKnownIds(input: ShopDesignInput, saved: ShopDesign | null): ShopDesignInput {
  const known = new Set<string>()
  if (saved) visit(saved, '', (r, key) => { known.add(key); return r })
  return visit(input, '', (r, key) => (r.id == null || known.delete(key) ? r : { ...r, id: null })) as unknown as ShopDesignInput
}
