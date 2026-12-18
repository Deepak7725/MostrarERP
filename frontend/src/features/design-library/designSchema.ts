import { z } from 'zod'
import { BASE_SHAPES, MAX_BASE_HEIGHT_MM, MAX_BASE_MM, MAX_STEP_MM, MAX_TIERS, MIN_BASE_HEIGHT_MM, MIN_BASE_MM, MIN_STEP_MM, TOP_TOO_SMALL, topFits } from '../site-designer/scene/bases'
import { TOP_SHAPES } from '../site-designer/siteDesignsApi'
import { MAX_PADS, MAX_TRAY_HEIGHT_MM, MAX_TRAY_MM, MIN_TRAY_HEIGHT_MM, MIN_TRAY_MM, PAD_TYPES } from '../site-designer/scene/trays'
import { MATERIALS, parseShelves, SURFACES, THEME_SLOTS, type BackdropPricing, type BackdropSource, type Material, type Surface, type ThemeSlot } from './designLibraryApi'
import { ARM_TOO_DEEP, CORNER_SIDES, MAX_ARM_MM, MIN_ARM_MM, DECK_STYLES, DECK_TOP_MESSAGE, deckFits, DRAWER_BASE_MESSAGE, drawersFit, MAX_DECK_RISE_MM, MAX_DECK_STEPS, MAX_DRAWERS, MIN_DECK_RISE_MM, MIN_DECK_STEPS, MAX_NICHES, MAX_RAIL_GAP_MM, MIN_RAIL_GAP_MM, RAIL_GAP_MESSAGE } from '../site-designer/scene/geometry'

// Form rules of the Design library (task D.1). The server checks the same rules again.

const mm = (min: number) =>
  z.string().trim().regex(/^\d{1,6}$/, 'Enter whole mm.').refine((v) => Number(v) >= min && Number(v) <= 100_000, `Enter ${min} to 1,00,000 mm.`)

/** Task D.17: an L counter's arm depth, typed as text. */
const armMm = z.string().trim().regex(/^\d{1,5}$/, `Enter ${MIN_ARM_MM} to ${MAX_ARM_MM} mm.`)
  .refine((v) => Number(v) >= MIN_ARM_MM && Number(v) <= MAX_ARM_MM, `Enter ${MIN_ARM_MM} to ${MAX_ARM_MM} mm.`)

const money = z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter an amount with at most two decimals.')

export const colourSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(60),
  code: z.string().trim().max(20),
  material: z.enum(MATERIALS as [Material, ...Material[]]),
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Choose a colour.'),
  usedFor: z.array(z.enum(SURFACES as [Surface, ...Surface[]])).min(1, 'Tick at least one surface.'),
  catalogueOptionId: z.string(),
  isActive: z.boolean(),
})
export type ColourValues = z.infer<typeof colourSchema>

export const themeSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(60),
  /** Colour id as text per part ('' = blank). */
  picks: z.record(z.string(), z.string()),
  backdropId: z.string(),
  isActive: z.boolean(),
})
export type ThemeValues = z.infer<typeof themeSchema>

export const unitTypeSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a name.').max(60),
    widthMm: mm(1),
    heightMm: mm(1),
    depthMm: mm(1),
    baseHeightMm: mm(0),
    glassHeightMm: mm(0),
    shelfHeights: z.string().refine((v) => parseShelves(v) !== null, 'Whole mm from low to high, for example 400, 800.'),
    planColour: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Choose a colour.'),
    glass: z.enum(['None', 'Front', 'Box', 'AllRound']),
    /** Task D.11: the shape and "on the wall" height a new unit starts with. */
    shape: z.enum(TOP_SHAPES),
    onWall: z.boolean(),
    fromFloorMm: z.string().trim(),
    /** Task D.14: what a new unit starts with. */
    mirrorBack: z.boolean(),
    litShelves: z.boolean(),
    topSpotlight: z.boolean(),
    drawerCount: z.number().int().min(0).max(MAX_DRAWERS),
    /** Task D.15: the deck a new unit starts with. */
    deckStyle: z.enum(DECK_STYLES),
    deckSteps: z.number().int().min(MIN_DECK_STEPS).max(MAX_DECK_STEPS),
    deckRiseMm: z.string().trim().regex(/^\d{1,3}$/, { error: `Enter ${MIN_DECK_RISE_MM} to ${MAX_DECK_RISE_MM} mm.` })
      .refine((s) => Number(s) >= MIN_DECK_RISE_MM && Number(s) <= MAX_DECK_RISE_MM, { error: `Enter ${MIN_DECK_RISE_MM} to ${MAX_DECK_RISE_MM} mm.` }),
    /** Task D.17: the arms a new L counter starts with. */
    arm1DepthMm: armMm,
    arm2DepthMm: armMm,
    cornerSide: z.enum(CORNER_SIDES),
    /** Task E.6: the Dikko rails and niche openings a new unit starts with. */
    railGapMm: z.string().trim().refine((s) => /^\d{1,3}$/.test(s) && (Number(s) === 0 || (Number(s) >= MIN_RAIL_GAP_MM && Number(s) <= MAX_RAIL_GAP_MM)), { error: RAIL_GAP_MESSAGE }),
    nichesAcross: z.number().int().min(1).max(MAX_NICHES),
    nichesDown: z.number().int().min(1).max(MAX_NICHES),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.shape === 'LShape' && Number(v.arm1DepthMm) >= Number(v.depthMm)) ctx.addIssue({ code: 'custom', path: ['arm1DepthMm'], message: ARM_TOO_DEEP })
    if (v.shape === 'LShape' && Number(v.arm2DepthMm) >= Number(v.widthMm)) ctx.addIssue({ code: 'custom', path: ['arm2DepthMm'], message: ARM_TOO_DEEP })
    if (v.onWall && !(/^\d{1,5}$/.test(v.fromFloorMm) && Number(v.fromFloorMm) >= 1 && Number(v.fromFloorMm) <= 20_000))
      ctx.addIssue({ code: 'custom', path: ['fromFloorMm'], message: 'Enter 1 to 20,000 mm above the floor.' })
    const [height, base, glass] = [Number(v.heightMm), Number(v.baseHeightMm), Number(v.glassHeightMm)]
    if (!drawersFit(v.drawerCount, base)) ctx.addIssue({ code: 'custom', path: ['drawerCount'], message: DRAWER_BASE_MESSAGE })
    if (!deckFits(v.deckStyle, Number(v.deckRiseMm), height, base)) ctx.addIssue({ code: 'custom', path: ['deckRiseMm'], message: DECK_TOP_MESSAGE })
    if (base >= height) ctx.addIssue({ code: 'custom', path: ['baseHeightMm'], message: 'The base must be lower than the unit.' })
    else if (base + glass > height) ctx.addIssue({ code: 'custom', path: ['glassHeightMm'], message: 'Base and glass together cannot be taller than the unit.' })
    const shelves = parseShelves(v.shelfHeights)
    if (shelves && shelves.some((s) => s >= height - base))
      ctx.addIssue({ code: 'custom', path: ['shelfHeights'], message: 'Shelves are measured from the base and must be below the top.' })
  })
export type UnitTypeValues = z.infer<typeof unitTypeSchema>

export const backdropSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a name.').max(100),
    tags: z.string().trim().max(200),
    /** "stretch" or "repeat". */
    fit: z.enum(['stretch', 'repeat']),
    repeatWidthMm: z.string().trim(),
    repeatHeightMm: z.string().trim(),
    source: z.enum(['Own', 'Reference'] as [BackdropSource, BackdropSource]),
    sourceLink: z.string().trim().max(500).refine((v) => v === '' || /^https?:\/\/\S+$/i.test(v), 'Paste a web address starting with https://.'),
    pricing: z.enum(['PerPiece', 'PerSqFt', 'LumpSum'] as [BackdropPricing, ...BackdropPricing[]]),
    rate: money,
    hsnCodeId: z.string(),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.fit !== 'repeat') return
    for (const key of ['repeatWidthMm', 'repeatHeightMm'] as const) {
      const r = mm(1).safeParse(v[key])
      if (!r.success) ctx.addIssue({ code: 'custom', path: [key], message: r.error.issues[0].message })
    }
  })
export type BackdropValues = z.infer<typeof backdropSchema>

export const propSchema = z.object({
  variantId: z.string().min(1, 'Choose the product and size.'),
  propTypeId: z.string().min(1, 'Choose the prop type.'),
  defaultPerUnit: z.string().trim().refine((v) => v === '' || (/^\d{1,3}$/.test(v) && Number(v) >= 1), 'Enter 1 to 999, or leave it blank.'),
  isActive: z.boolean(),
})
export type PropValues = z.infer<typeof propSchema>

export const chargeSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a name.').max(60),
    kind: z.enum(['amount', 'percent']),
    value: z.string().trim(),
    taxRateId: z.string().min(1, 'Choose the GST rate.'),
    hsnCodeId: z.string(),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const ok = v.kind === 'amount'
      ? money.safeParse(v.value).success
      : /^\d{1,3}(\.\d{1,2})?$/.test(v.value) && Number(v.value) <= 100
    if (!ok) ctx.addIssue({ code: 'custom', path: ['value'], message: v.kind === 'amount' ? 'Enter an amount with at most two decimals.' : 'Enter a % from 0 to 100.' })
  })
export type ChargeValues = z.infer<typeof chargeSchema>

/** Task E.8b: a one-tap base and its price (sizes as text, like the unit types). */
const baseMm = (min: number, max: number) =>
  z.string().trim().regex(/^\d{1,4}$/, `Enter ${min} to ${max.toLocaleString('en-IN')} mm.`).refine((v) => Number(v) >= min && Number(v) <= max, `Enter ${min} to ${max.toLocaleString('en-IN')} mm.`)
export const baseTypeSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a name.').max(60),
    isSubBase: z.boolean(),
    shape: z.enum(BASE_SHAPES),
    widthMm: baseMm(MIN_BASE_MM, MAX_BASE_MM),
    depthMm: baseMm(MIN_BASE_MM, MAX_BASE_MM),
    heightMm: baseMm(MIN_BASE_HEIGHT_MM, MAX_BASE_HEIGHT_MM),
    tiers: z.string().trim().regex(/^[1-5]$/, `Enter 1 to ${MAX_TIERS} tiers.`),
    stepMm: baseMm(MIN_STEP_MM, MAX_STEP_MM),
    rate: money,
    hsnCodeId: z.string(),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const size = { widthMm: Number(v.widthMm), depthMm: v.shape === 'Round' ? Number(v.widthMm) : Number(v.depthMm), tiers: Number(v.tiers), stepMm: Number(v.stepMm) }
    if (!topFits(size)) ctx.addIssue({ code: 'custom', path: ['stepMm'], message: TOP_TOO_SMALL })
  })
export type BaseTypeValues = z.infer<typeof baseTypeSchema>

/** Task E.9: a tray type (sizes as typed text, like the base type box). */
export const trayTypeSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(60),
  padType: z.enum(PAD_TYPES),
  widthMm: baseMm(MIN_TRAY_MM, MAX_TRAY_MM),
  depthMm: baseMm(MIN_TRAY_MM, MAX_TRAY_MM),
  heightMm: baseMm(MIN_TRAY_HEIGHT_MM, MAX_TRAY_HEIGHT_MM),
  rows: z.string().trim().regex(/^\d{1,2}$/, `Enter 1 to ${MAX_PADS}.`).refine((v) => Number(v) >= 1 && Number(v) <= MAX_PADS, `Enter 1 to ${MAX_PADS}.`),
  columns: z.string().trim().regex(/^\d{1,2}$/, `Enter 1 to ${MAX_PADS}.`).refine((v) => Number(v) >= 1 && Number(v) <= MAX_PADS, `Enter 1 to ${MAX_PADS}.`),
  hasLid: z.boolean(),
  rate: money,
  hsnCodeId: z.string(),
  isActive: z.boolean(),
})
export type TrayTypeValues = z.infer<typeof trayTypeSchema>

/** Theme picks as the form holds them (text ids, '' = blank) → as the API takes them. */
export function picksInput(picks: Record<string, string>): Partial<Record<ThemeSlot, number | null>> {
  return Object.fromEntries(THEME_SLOTS.map(({ slot }) => [slot, picks[slot] ? Number(picks[slot]) : null]))
}

/** A charge's starting amount on a quotation: the fixed amount, or the % of the items' taxable value, to the paise. */
export function chargeAmount(charge: { defaultAmount: number | null; defaultPercent: number | null }, itemsTaxable: number): number {
  if (charge.defaultAmount !== null) return charge.defaultAmount
  return Math.round(((charge.defaultPercent ?? 0) * itemsTaxable) / 100 * 100) / 100
}

/** Walk mode eye height (task D.6): whole mm, 1,000 to 2,000. */
export const walkSchema = z.object({
  eyeHeightMm: z.string().trim().regex(/^\d{1,4}$/, 'Enter whole mm.').refine((v) => Number(v) >= 1000 && Number(v) <= 2000, 'Enter 1,000 to 2,000 mm.'),
})
export type WalkValues = z.infer<typeof walkSchema>
