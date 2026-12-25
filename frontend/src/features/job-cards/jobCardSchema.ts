import { z } from 'zod'
import { sizeText } from '../catalogue/productSchema'
import type { Order } from '../orders/ordersApi'
import { getLengthUnit, type LengthUnit } from '../../shared/length/lengthUnit'
import type { JobCard, JobCardInput } from './jobCardsApi'

const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters.`)

export const componentSchema = z.object({
  name: text(150).min(1, 'Enter the component name.'),
  size: text(60),
  quantity: z.string().trim().regex(/^[1-9]\d{0,5}$/, 'Enter a whole number of 1 or more.'),
  material: text(100),
  finish: text(100),
  notes: text(300),
  orderLineId: z.number().nullable(),
  /** The name the row had when it was linked to its order line: another name is another thing, so the link goes (task H.2). */
  linkedName: z.string(),
})

export const jobCardSchema = z.object({
  title: text(150).min(1, 'Enter a title, for example Counter 1, main showcase.'),
  targetDate: z.string().min(1, 'Enter the target date.'),
  notes: text(2000),
  components: z.array(componentSchema).min(1, 'Add at least one component.').max(100, 'A job card can have up to 100 components.'),
})

export type JobCardValues = z.infer<typeof jobCardSchema>
export type ComponentValues = z.infer<typeof componentSchema>

export const newComponent = (): ComponentValues => ({ name: '', size: '', quantity: '1', material: '', finish: '', notes: '', orderLineId: null, linkedName: '' })

/**
 * One component per ordered product line (charges are left out) with the product size in the chosen unit; a new card starts
 * with them (live walk-through, 1 Dec 2026). The workshop then adds the parts. A long description: its first line is the name, the
 * rest goes to the notes (task G.2); what does not fit there ends in "…" and is read on the order.
 */
export function componentsFromOrder(order: Order, unit: LengthUnit = getLengthUnit()): ComponentValues[] {
  return order.lines.map((l) => ({ l, ...nameAndNotes(l.description, l.variantLabel) })).map(({ l, name, notes }) => ({
    name,
    notes,
    orderLineId: l.id,
    linkedName: name,
    size: sizeText(l, unit),
    quantity: String(Math.max(1, Math.round(l.quantity))),
    material: '',
    finish: shorten([l.finish, l.colour].filter(Boolean).join(' '), 100),
  }))
}

const shorten = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1)}…`)

function nameAndNotes(description: string, variant: string | null): { name: string; notes: string } {
  const [first, ...more] = description.trim().split(/\s*\n\s*/)
  const space = first.lastIndexOf(' ', 150)
  const end = first.length <= 150 ? first.length : space > 0 ? space : 150
  return { name: first.slice(0, end), notes: shorten([variant, first.slice(end).trim(), ...more].filter(Boolean).join(' · '), 300) }
}

/** The one card "Start making" sends: the whole order, named after its customer and number. */
export function cardFromOrder(order: Order, targetDate: string): JobCardInput {
  const title = `${shorten(order.customerName, 150 - order.number.length - 3)} · ${order.number}`
  return toInput({ title, targetDate, notes: '', components: componentsFromOrder(order) })
}

export function toValues(card: JobCard | null, fallback: { targetDate: string; components: ComponentValues[] }): JobCardValues {
  return card
    ? {
        title: card.title,
        targetDate: card.targetDate,
        notes: card.notes ?? '',
        components: card.components.map((c) => ({
          name: c.name, size: c.size ?? '', quantity: String(c.quantity), material: c.material ?? '', finish: c.finish ?? '', notes: c.notes ?? '',
          orderLineId: c.orderLineId ?? null, linkedName: c.name,
        })),
      }
    : { title: '', targetDate: fallback.targetDate, notes: '', components: fallback.components.length > 0 ? fallback.components : [newComponent()] }
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export const toInput = (v: JobCardValues): JobCardInput => ({
  title: v.title,
  targetDate: v.targetDate,
  notes: v.notes || null,
  components: v.components.map((c) => ({
    name: c.name, size: c.size || null, quantity: Number(c.quantity), material: c.material || null, finish: c.finish || null, notes: c.notes || null,
    orderLineId: sameName(c.name, c.linkedName) ? c.orderLineId : null,
  })),
})
