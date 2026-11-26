import { z } from 'zod'
import { OPENING_TYPES, type ShopDesign, type ShopDesignInput } from './siteDesignsApi'

// The shop design editor (task D.2). Sizes are whole mm; the server checks again (and checks that openings fit their
// wall and do not overlap, shown beside the opening).

/** For register(…, { setValueAs }): an empty box is null, so the "Enter …" message shows instead of NaN. */
export const toNumber = (value: unknown) => (value === '' || value === null || value === undefined ? null : Number(value))

const whole = (what: string, min: number, max: number) =>
  z.number({ error: `Enter the ${what}.` }).int({ error: 'Whole mm only.' }).min(min, { error: `Enter the ${what}.` }).max(max, { error: `At most ${max.toLocaleString('en-IN')}.` })

const openingSchema = z.object({
  id: z.number().nullable(),
  type: z.enum(OPENING_TYPES, { error: 'Choose the type.' }),
  name: z.string().trim().max(60, { error: 'Keep it under 60 characters.' }),
  fromLeftMm: whole('mm from the left end', 0, 100_000),
  widthMm: whole('width', 1, 100_000),
  fromFloorMm: whole('mm from the floor', 0, 20_000),
  heightMm: z.number().int({ error: 'Whole mm only.' }).min(1, { error: 'Leave it blank for full height.' }).nullable(),
})

const wallSchema = z.object({
  id: z.number().nullable(),
  name: z.string().trim().min(1, { error: 'Enter the wall name.' }).max(60, { error: 'Keep it under 60 characters.' }),
  lengthMm: whole('length', 1, 100_000),
  heightMm: whole('height', 1, 20_000),
  cornerDegrees: z.number({ error: 'Enter the corner angle.' }).int({ error: 'Whole degrees only.' }).min(1, { error: 'From 1 to 359.' }).max(359, { error: 'From 1 to 359.' }),
  openings: z.array(openingSchema).max(30, { error: 'A wall has at most 30 openings.' }),
})

export const siteDesignSchema = z.object({
  floorName: z.string().trim().min(1, { error: 'Enter the floor, for example First floor.' }).max(60, { error: 'Keep it under 60 characters.' }),
  showroomId: z.string(),
  assignedToId: z.string(),
  notes: z.string().max(2000, { error: 'Keep it under 2000 characters.' }),
  walls: z.array(wallSchema).max(60, { error: 'A design has at most 60 walls.' }),
})

export type SiteDesignValues = z.infer<typeof siteDesignSchema>
export type WallValues = SiteDesignValues['walls'][number]
export type OpeningValues = WallValues['openings'][number]

/** A, B, C… for the n-th wall (0 = A), the way Mostrar's drawings name them. */
export const wallLetter = (index: number) => (index < 26 ? String.fromCharCode(65 + index) : `W${index + 1}`)

/** A new wall: the next letter, the previous wall's height, a normal corner. Length is left for the tape. */
export const newWall = (index: number, previous: WallValues | undefined) =>
  ({ id: null, name: wallLetter(index), lengthMm: null, heightMm: previous?.heightMm ?? null, cornerDegrees: 90, openings: [] }) as unknown as WallValues

export const newOpening = () =>
  ({ id: null, type: 'Door', name: '', fromLeftMm: null, widthMm: null, fromFloorMm: 0, heightMm: null }) as unknown as OpeningValues

export function toValues(design: ShopDesign | null, showroomId: number | null): SiteDesignValues {
  return {
    floorName: design?.floorName ?? '',
    showroomId: String(design ? (design.showroomId ?? '') : (showroomId ?? '')),
    assignedToId: design ? String(design.assignedToId) : '',
    notes: design?.notes ?? '',
    walls: (design?.walls ?? []).map((w) => ({
      id: w.id,
      name: w.name,
      lengthMm: w.lengthMm,
      heightMm: w.heightMm,
      cornerDegrees: w.cornerDegrees,
      openings: w.openings.map((o) => ({ ...o, name: o.name ?? '' })),
    })),
  }
}

export function toInput(v: SiteDesignValues, party: { customerId: number | null; leadId: number | null }, version: number | null): ShopDesignInput {
  return {
    ...party,
    showroomId: v.showroomId ? Number(v.showroomId) : null,
    floorName: v.floorName.trim(),
    assignedToId: v.assignedToId ? Number(v.assignedToId) : null,
    notes: v.notes.trim() || null,
    walls: v.walls.map((w) => ({ ...w, name: w.name.trim(), openings: w.openings.map((o) => ({ ...o, name: o.name.trim() || null })) })),
    version,
  }
}

/** Server field key ("walls[0].openings[1]" or "Walls[0].LengthMm") → form path ("walls.0.openings.1"). */
export const formPath = (key: string) =>
  key.replace(/\[(\d+)\]/g, '.$1').split('.').map((part) => part.charAt(0).toLowerCase() + part.slice(1)).join('.')
