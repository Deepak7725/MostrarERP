import { draftKey, readDraft } from '../site-designer/designDraft'
import { newCharge, newTypedLine, type QuotationValues } from './quotationSchema'

// A copy of a quotation's unsaved changes on this device, kept the same way as a shop design's (designDraft.ts).

export const quotationDraftKey = (userId: number, quotationId: number | null, party: { customerId: number | null; leadId: number | null }) =>
  draftKey(userId, quotationId, party, 'quotation')

export const readQuotationDraft = (key: string) => readDraft<QuotationValues>(key, isQuotationValues)

const HEAD = { showroomId: '', validTill: '', placeOfSupply: '', assignedToId: '', terms: '', notes: '' }

/** Every box of `like` is there with the same kind of value: text, or for its null ones a number or null. */
const looksLike = (v: unknown, like: object) =>
  typeof v === 'object' && v !== null &&
  Object.entries(like).every(([k, box]) => {
    const own = (v as Record<string, unknown>)[k]
    return box === null ? own === null || typeof own === 'number' : typeof own === 'string'
  })

/** Only the shape: half-typed boxes are fine, a copy from another version of the app is not. */
function isQuotationValues(v: unknown): boolean {
  if (!looksLike(v, HEAD)) return false
  const { lines, charges } = v as Record<string, unknown>
  return Array.isArray(lines) && lines.every((l) => looksLike(l, newTypedLine())) && Array.isArray(charges) && charges.every((c) => looksLike(c, newCharge()))
}
