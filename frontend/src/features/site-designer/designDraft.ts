// Task F.27: a copy of a design's unsaved changes on this device, per person, so a lost connection, a closed browser or an
// ended session never loses a salesperson's work. It goes away once the design is saved or the changes are thrown away.
import type { ShopDesign, ShopDesignInput } from './siteDesignsApi'
import type { SiteDesignValues } from './siteDesignSchema'

export interface DesignDraft {
  /** When it was kept (ISO). */
  at: string
  /** The saved version the changes were made on; null = a new design. */
  version: number | null
  values: SiteDesignValues
}

const PREFIX = 'mostrar.design-draft.'

/** One copy per person and design; a new design's copy belongs to its customer or lead. */
export const draftKey = (userId: number, designId: number | null, party: { customerId: number | null; leadId: number | null }) =>
  `${PREFIX}${userId}.${designId ?? (party.customerId ? `new-customer-${party.customerId}` : `new-lead-${party.leadId}`)}`

export function readDraft(key: string): DesignDraft | null {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? 'null') as DesignDraft | null
    return d && typeof d.at === 'string' && Array.isArray(d.values?.walls) && Array.isArray(d.values.freeUnits) ? d : null
  } catch {
    return null
  }
}

/** False when the device has no room for it (or storage is off). */
export function keepDraft(key: string, draft: DesignDraft): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

/** Removes the copy, but only the one kept at `at`: a newer one was kept by another tab of the same design (task F.32). */
export const dropDraft = (key: string, at: string | null) => {
  try {
    if (at && readDraft(key)?.at === at) localStorage.removeItem(key)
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
 * Rows the server no longer has (an older copy brought back, or an Undo after Save) are sent as new rows; the server refuses
 * ids it does not know.
 */
export function withKnownIds(input: ShopDesignInput, saved: ShopDesign | null): ShopDesignInput {
  const known = new Set<string>()
  if (saved) visit(saved, '', (r, key) => { known.add(key); return r })
  return visit(input, '', (r, key) => (r.id == null || known.has(key) ? r : { ...r, id: null })) as unknown as ShopDesignInput
}
