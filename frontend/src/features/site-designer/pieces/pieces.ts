import { nextName } from '../counter/types'
import type { JoinPiece, ShopDesign, ShopDesignInput } from '../siteDesignsApi'

// Task K.6: the pieces chosen for a shop, in the order they were tapped. The server's limits.
export const MAX_PIECES = 100
const [MAX_KINDS, MAX_SAME] = [50, 50]

export const piecesTotal = (pieces: JoinPiece[]) => pieces.reduce((n, p) => n + p.count, 0)
export const countOf = (pieces: JoinPiece[], designId: number) => pieces.find((p) => p.designId === designId)?.count ?? 0
export const mayAdd = (pieces: JoinPiece[], designId: number) => {
  const had = countOf(pieces, designId)
  return piecesTotal(pieces) < MAX_PIECES && had < MAX_SAME && (had > 0 || pieces.length < MAX_KINDS)
}

/** One more or one less of a counter; none left = not chosen any more. */
export function addPiece(pieces: JoinPiece[], designId: number, by: 1 | -1): JoinPiece[] {
  if (by === 1 && !mayAdd(pieces, designId)) return pieces
  if (!countOf(pieces, designId)) return by === 1 ? [...pieces, { designId, count: 1 }] : pieces
  return pieces.map((p) => (p.designId === designId ? { ...p, count: p.count + by } : p)).filter((p) => p.count > 0)
}

/** "12" or "12,15" from the address. */
export const piecesFrom = (text: string | null): JoinPiece[] =>
  [...new Set((text ?? '').split(',').map(Number))].filter((n) => Number.isInteger(n) && n > 0).map((designId) => ({ designId, count: 1 }))

/** The copy's name: the same, or with the next free number when this customer already has a counter called so. */
export const copyName = (name: string, used: string[]): string =>
  used.some((u) => u.trim().toLowerCase() === name.trim().toLowerCase()) ? nextName(name.trim().replace(/ \d+$/, '').slice(0, 55).trim(), used) : name

/** Whose design it is, as the server takes it: a lead's design keeps its lead after the lead became a customer, and the customer counts. */
export const partyOf = (d: Pick<ShopDesign, 'customerId' | 'leadId'>) => ({ customerId: d.customerId, leadId: d.customerId ? null : d.leadId })
export const sameParty = (a: Pick<ShopDesign, 'customerId' | 'leadId'>, b: Pick<ShopDesign, 'customerId' | 'leadId'>) =>
  partyOf(a).customerId === partyOf(b).customerId && partyOf(a).leadId === partyOf(b).leadId

/** The saved design for another customer or lead: a save sends the whole design, and `...d` keeps every field of it, also the newest. */
export const movedTo = (d: ShopDesign, to: { customerId: number | null; leadId: number | null }): ShopDesignInput => ({ ...d, ...to, showroomId: null })
