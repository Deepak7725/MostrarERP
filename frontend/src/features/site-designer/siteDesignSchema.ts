import { z } from 'zod'
import { ARM_TOO_DEEP, CORNER_SIDES, DEFAULT_ARM_MM, MAX_ARM_MM, MIN_ARM_MM, DECK_BOARDS_MESSAGE, DECK_STYLES, DECK_TOP_MESSAGE, deckFits, DEFAULT_DECK_RISE_MM, DEFAULT_DECK_STEPS, DRAWER_BASE_MESSAGE, drawersFit, MAX_DECK_RISE_MM, MAX_DECK_STEPS, MAX_DRAWERS, MIN_DECK_RISE_MM, MIN_DECK_STEPS, MAX_NICHES, MAX_RAIL_GAP_MM, MIN_RAIL_GAP_MM, RAIL_GAP_MESSAGE, savedShape } from './scene/geometry'
import { BASE_PRINTS, BASE_SHAPES, basesNotAllowed, MAX_BASE_HEIGHT_MM, MAX_BASE_MM, MAX_BASES, MAX_STEP_MM, MAX_TIERS, MIN_BASE_HEIGHT_MM, MIN_BASE_MM, MIN_STEP_MM, TOP_TOO_SMALL, topFits } from './scene/bases'
import { FLAT_ON_BASE, MAX_PADS, MAX_TRAY_GROUPS, MAX_TRAY_HEIGHT_MM, MAX_TRAY_MM, MAX_TRAYS, MIN_TRAY_HEIGHT_MM, MIN_TRAY_MM, PAD_TYPES } from './scene/trays'
import { BACK_PANELS, OPENING_TYPES, PANEL_STYLES, TOP_SHAPES, type ShopDesign, type ShopDesignInput, type ShopUnit, type ShopUnitInput, type UnitTypeOption } from './siteDesignsApi'

// The shop design editor (task D.2). Sizes are whole mm; the server checks again (and checks that openings fit their
// wall and do not overlap, shown beside the opening).

/** For register(…, { setValueAs }): an empty box is null, so the "Enter …" message shows instead of NaN. */
export const toNumber = (value: unknown) => (value === '' || value === null || value === undefined ? null : Number(value))

const whole = (what: string, min: number, max: number) =>
  z.number({ error: `Enter the ${what}.` }).int({ error: 'Whole mm only.' }).min(min, { error: `Enter the ${what}.` }).max(max, { error: `At most ${max.toLocaleString('en-IN')}.` })

/** Task F.33: 19.99 × 100 is 1998.9999999999998 to a computer, so "is it whole" needs a little room. */
const twoDecimals = (r: number) => Math.abs(Math.round(r * 100) - r * 100) < 1e-4

const openingSchema = z.object({
  id: z.number().nullable(),
  type: z.enum(OPENING_TYPES, { error: 'Choose the type.' }),
  name: z.string().trim().max(60, { error: 'Keep it under 60 characters.' }),
  fromLeftMm: whole('mm from the left end', 0, 100_000),
  widthMm: whole('width', 1, 100_000),
  fromFloorMm: whole('mm from the floor', 0, 20_000),
  heightMm: z.number().int({ error: 'Whole mm only.' }).min(1, { error: 'Leave it blank for full height.' }).nullable(),
})

/** "400, 800" → [400, 800]; null when it is not a list of whole numbers. */
export function parseShelves(text: string): number[] | null {
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean)
  return parts.every((p) => /^\d+$/.test(p)) ? parts.map(Number) : null
}

const spacing = z.number().int({ error: 'Whole mm only.' }).min(0, { error: 'Enter 0 or more.' }).max(5000, { error: 'At most 5,000.' }).nullable().optional()

/** Task K.3: a piece's centre, its turn (degrees) and the step it stands on. */
const positionSchema = z.object({ x: z.number().int(), z: z.number().int(), turn: z.number().int().min(0).max(359).optional(), raiseMm: z.number().int().min(0).max(1000).optional() })

const placementSchema = z.object({
  id: z.number().nullable(),
  propId: z.number(),
  shelf: z.number().int().min(0),
  board: z.number().int().min(0),
  quantity: whole('number of props', 1, 500),
  positions: z.array(positionSchema).nullable(),
  bodyColourId: z.number().nullable(),
  metalColourId: z.number().nullable(),
  // Task E.7: spacing across the level; blank = automatic.
  marginLeftMm: spacing,
  marginRightMm: spacing,
  gapMm: spacing,
  onBase: z.number().int().min(0).optional(), // task E.8c
})

/** Task E.8a: a base on the deck or (task F.36) a shelf (onBase 0) or a sub-base on base number onBase. */
const baseSchema = z
  .object({
    id: z.number().nullable(),
    onBase: z.number().int().min(0),
    shelf: z.number().int().min(0).optional(), // task F.36
    fromLeftMm: z.number({ error: 'Enter the mm from the left end, or leave it blank.' }).int({ error: 'Whole mm only.' }).min(0, { error: 'Enter 0 or more.' }).nullable().optional(), // task E.8c
    // Task K.3: moved front and back, turned and raised by hand.
    fromFrontMm: z.number().int().min(0).nullable().optional(),
    turnDegrees: z.number().int().min(0).max(359).optional(),
    raiseMm: z.number().int().min(0).max(1000).optional(),
    shape: z.enum(BASE_SHAPES, { error: 'Choose the shape.' }),
    widthMm: whole('width', MIN_BASE_MM, MAX_BASE_MM),
    depthMm: whole('depth', MIN_BASE_MM, MAX_BASE_MM),
    heightMm: whole('height', MIN_BASE_HEIGHT_MM, MAX_BASE_HEIGHT_MM),
    tiers: z.number({ error: 'Enter the tiers.' }).int().min(1, { error: 'Enter 1 to 5 tiers.' }).max(MAX_TIERS, { error: 'Enter 1 to 5 tiers.' }),
    stepMm: whole('step', MIN_STEP_MM, MAX_STEP_MM),
    colourId: z.number().nullable(),
    printBackdropId: z.number().nullable(),
    printOn: z.enum(BASE_PRINTS),
    baseTypeId: z.number().nullable(),
    rate: z.number({ error: 'Enter the price.' }).min(0, { error: 'Enter the price.' }).max(99_999_999, { error: 'Too high.' })
      .refine(twoDecimals, { error: 'The price can have at most two decimals.' }),
  })
  .superRefine((b, ctx) => {
    if (!topFits({ ...b, depthMm: b.shape === 'Round' ? b.widthMm : b.depthMm })) ctx.addIssue({ code: 'custom', path: ['stepMm'], message: TOP_TOO_SMALL })
    if (b.printOn !== 'None' && b.printBackdropId === null) ctx.addIssue({ code: 'custom', path: ['printBackdropId'], message: 'Choose the printed design.' })
  })

/** Task E.9: count identical trays on the deck (shelf 0) or a shelf. */
const traySchema = z.object({
  id: z.number().nullable(),
  shelf: z.number().int().min(0),
  count: whole('count', 1, MAX_TRAYS),
  padType: z.enum(PAD_TYPES, { error: 'Choose the pad type.' }),
  widthMm: whole('width', MIN_TRAY_MM, MAX_TRAY_MM),
  depthMm: whole('depth', MIN_TRAY_MM, MAX_TRAY_MM),
  heightMm: whole('height', MIN_TRAY_HEIGHT_MM, MAX_TRAY_HEIGHT_MM),
  rows: whole('rows', 1, MAX_PADS),
  columns: whole('columns', 1, MAX_PADS),
  /** 21 Dec 2026: on the top of base n (shelf 0); 0 = the deck or a shelf. */
  onBase: z.number().int().min(0),
  colourId: z.number().nullable(),
  padColourId: z.number().nullable(),
  trayTypeId: z.number().nullable(),
  rate: z.number({ error: 'Enter the price.' }).min(0, { error: 'Enter the price.' }).max(99_999_999, { error: 'Too high.' })
    .refine(twoDecimals, { error: 'The price can have at most two decimals.' }),
  /** 21 Dec 2026: standing against the back panel; packed from From left (null = spread across the level). */
  standing: z.boolean(),
  fromLeftMm: z.number({ error: 'Enter the mm from the left end, or leave it blank.' }).int({ error: 'Whole mm only.' }).min(0, { error: 'Enter 0 or more.' }).nullable().optional(),
  /** Task F.14: packed going back from the front edge (null = the middle). */
  fromFrontMm: z.number({ error: 'Enter the mm from the front edge, or leave it blank.' }).int({ error: 'Whole mm only.' }).min(0, { error: 'Enter 0 or more.' }).nullable().optional(),
  /** Task K.3: each tray placed by hand; null = by From left and From front. */
  positions: z.array(positionSchema).nullable().optional(),
}).refine((t) => !(t.standing && t.onBase > 0), { path: ['standing'], error: FLAT_ON_BASE })

/** Task K.2: one level's own look. */
const shelfLookSchema = z.object({
  shelf: z.number().int().min(0),
  backPanel: z.enum(BACK_PANELS),
  backColourId: z.number().nullable(),
  backdropId: z.number().nullable(),
  lit: z.boolean().nullable(),
  depthMm: whole('shelf depth', 50, 100_000).nullable(),
})

const unitSchema = z
  .object({
    id: z.number().nullable(),
    unitTypeId: z.number({ error: 'Choose the unit type.' }),
    name: z.string().trim().min(1, { error: "Enter the unit's name." }).max(60, { error: 'Keep it under 60 characters.' }),
    code: z.string().trim().max(10, { error: 'Keep it under 10 characters.' }),
    widthMm: whole('width', 1, 100_000),
    heightMm: whole('height', 1, 100_000),
    depthMm: whole('depth', 1, 100_000),
    baseHeightMm: whole('base height', 0, 100_000),
    glassHeightMm: whole('glass height', 0, 100_000),
    shelfHeights: z.string(),
    pillarAfterMm: whole('pillar (0 for none)', 0, 10_000),
    fromLeftMm: whole('mm from the left end', 0, 100_000),
    xMm: whole('position', -100_000, 100_000),
    yMm: whole('position', -100_000, 100_000),
    rotationDegrees: whole('angle', -359, 359),
    boardCount: whole('number of boards (0 for none)', 0, 20),
    boardLengthMm: z.number().int({ error: 'Whole mm only.' }).min(1, { error: 'Enter the board length.' }).nullable(),
    boardWidthMm: z.number().int({ error: 'Whole mm only.' }).min(1, { error: 'Enter the board width.' }).nullable(),
    backdropId: z.number().nullable(),
    cabinetColourId: z.number().nullable(),
    shelfColourId: z.number().nullable(),
    pillarColourId: z.number().nullable(),
    glassColourId: z.number().nullable(),
    boardColourId: z.number().nullable(),
    placements: z.array(placementSchema).max(120, { error: 'A unit holds at most 120 groups of props.' }),
    topShape: z.enum(TOP_SHAPES),
    /** Task D.11: hung on the wall at fromFloorMm (wall units only); off = stands on the floor. */
    onWall: z.boolean(),
    fromFloorMm: z.number().int({ error: 'Whole mm only.' }).min(1, { error: 'Enter the mm above the floor.' }).max(20_000, { error: 'At most 20,000.' }).nullable(),
    mirrorBack: z.boolean(),
    litShelves: z.boolean(),
    topSpotlight: z.boolean(),
    drawerCount: whole('number of drawers (0 for none)', 0, MAX_DRAWERS),
    deckStyle: z.enum(DECK_STYLES),
    deckSteps: whole('number of steps', MIN_DECK_STEPS, MAX_DECK_STEPS),
    deckRiseMm: whole('rise', MIN_DECK_RISE_MM, MAX_DECK_RISE_MM),
    /** Task D.17: an L counter's arms. */
    arm1DepthMm: whole('arm depth', MIN_ARM_MM, MAX_ARM_MM),
    arm2DepthMm: whole('arm depth', MIN_ARM_MM, MAX_ARM_MM),
    cornerSide: z.enum(CORNER_SIDES),
    /** Task E.6: Dikko rails (0 = none) and niche openings. */
    railGapMm: z.number({ error: 'Enter the gap in mm (0 for none).' }).int({ error: 'Whole mm only.' })
      .refine((g) => g === 0 || (g >= MIN_RAIL_GAP_MM && g <= MAX_RAIL_GAP_MM), { error: RAIL_GAP_MESSAGE }),
    nichesAcross: whole('openings across', 1, MAX_NICHES),
    nichesDown: whole('openings down', 1, MAX_NICHES),
    bases: z.array(baseSchema).max(MAX_BASES, { error: `A unit holds at most ${MAX_BASES} bases.` }),
    trays: z.array(traySchema).max(MAX_TRAY_GROUPS, { error: `A unit holds at most ${MAX_TRAY_GROUPS} groups of trays.` }),
    shelfLooks: z.array(shelfLookSchema).max(36).optional(),
    /** Task K.5: a niche case box by box, with the joined boxes. */
    nicheMerges: z.array(z.object({ row: z.number().int().min(0), column: z.number().int().min(0), rows: z.number().int().min(1), columns: z.number().int().min(1) })).nullable().optional(),
  })
  .superRefine((u, ctx) => {
    const noBases = u.bases.some((b) => b.onBase === 0 && !b.shelf) ? basesNotAllowed(u) : null
    if (noBases) ctx.addIssue({ code: 'custom', path: ['bases'], message: noBases })
    if (u.onWall && u.fromFloorMm === null) ctx.addIssue({ code: 'custom', path: ['fromFloorMm'], message: 'Enter the mm above the floor.' })
    if (!drawersFit(u.drawerCount, u.baseHeightMm)) ctx.addIssue({ code: 'custom', path: ['drawerCount'], message: DRAWER_BASE_MESSAGE })
    if (!deckFits(u.deckStyle, u.deckRiseMm, u.heightMm, u.baseHeightMm)) ctx.addIssue({ code: 'custom', path: ['deckRiseMm'], message: DECK_TOP_MESSAGE })
    if (u.topShape === 'LShape' && u.arm1DepthMm >= u.depthMm) ctx.addIssue({ code: 'custom', path: ['arm1DepthMm'], message: ARM_TOO_DEEP })
    if (u.topShape === 'LShape' && u.arm2DepthMm >= u.widthMm) ctx.addIssue({ code: 'custom', path: ['arm2DepthMm'], message: ARM_TOO_DEEP })
    if (u.deckStyle === 'Stepped' && u.boardCount > 0) ctx.addIssue({ code: 'custom', path: ['boardCount'], message: DECK_BOARDS_MESSAGE })
    if (u.baseHeightMm >= u.heightMm) ctx.addIssue({ code: 'custom', path: ['baseHeightMm'], message: 'The base must be lower than the unit.' })
    if (u.baseHeightMm + u.glassHeightMm > u.heightMm) ctx.addIssue({ code: 'custom', path: ['glassHeightMm'], message: 'Base and glass together cannot be taller than the unit.' })
    const shelves = parseShelves(u.shelfHeights)
    const space = u.heightMm - u.baseHeightMm
    if (!shelves || shelves.length > 20 || shelves.some((h, i) => h < 1 || h >= space || (i > 0 && h <= shelves[i - 1]!))) {
      ctx.addIssue({ code: 'custom', path: ['shelfHeights'], message: 'Low to high, above the base, separated by commas.' })
    }
    if (u.boardCount > 0 && u.boardLengthMm === null) ctx.addIssue({ code: 'custom', path: ['boardLengthMm'], message: 'Enter the board length.' })
    if (u.boardCount > 0 && u.boardWidthMm === null) ctx.addIssue({ code: 'custom', path: ['boardWidthMm'], message: 'Enter the board width.' })
  })

/** Task D.18 (same as the server's ShopWall / ShopDesign). */
export const [MIN_PANEL_MM, MAX_PANEL_MM] = [20, 3000]
export const PANEL_SIZE = { Fluted: 50, Panelled: 600 } as const
/** Task D.19 (same as the server's ShopDesign): 0 = off, else from the first number to the second. */
export const FLOOR_LIMITS = { floorTileMm: [200, 2000], floorBorderMm: [50, 3000], floorInlayMm: [300, 10_000] } as const
const floorPart = (what: string, [min, max]: readonly [number, number]) =>
  whole(what, 0, max).refine((d) => d === 0 || d >= min, { error: `0 for none, or ${min} mm or more.` })

const wallSchema = z.object({
  id: z.number().nullable(),
  name: z.string().trim().min(1, { error: 'Enter the wall name.' }).max(60, { error: 'Keep it under 60 characters.' }),
  lengthMm: whole('length', 1, 100_000),
  heightMm: whole('height', 1, 20_000),
  cornerDegrees: z.number({ error: 'Enter the corner angle.' }).int({ error: 'Whole degrees only.' }).min(1, { error: 'From 1 to 359.' }).max(359, { error: 'From 1 to 359.' }),
  openings: z.array(openingSchema).max(30, { error: 'A wall has at most 30 openings.' }),
  units: z.array(unitSchema).max(100, { error: 'A wall has at most 100 units.' }),
  colourId: z.number().nullable(),
  panelStyle: z.enum(PANEL_STYLES),
  panelFromLeftMm: whole('mm from the left end', 0, 100_000),
  panelWidthMm: whole('width', 0, 100_000),
  panelSizeMm: whole('width', 0, MAX_PANEL_MM),
}).superRefine((w, ctx) => {
  if (w.panelStyle === 'None') return
  if (w.panelWidthMm < 1 || w.panelFromLeftMm + w.panelWidthMm > w.lengthMm) ctx.addIssue({ code: 'custom', path: ['panelWidthMm'], message: 'The stretch must fit on the wall.' })
  if (w.panelSizeMm < MIN_PANEL_MM || w.panelSizeMm > w.panelWidthMm) ctx.addIssue({ code: 'custom', path: ['panelSizeMm'], message: `From ${MIN_PANEL_MM} mm, no wider than the stretch.` })
})

export const siteDesignSchema = z.object({
  floorName: z.string().trim().min(1, { error: 'Enter the floor, for example First floor.' }).max(60, { error: 'Keep it under 60 characters.' }),
  showroomId: z.string(),
  assignedToId: z.string(),
  notes: z.string().max(2000, { error: 'Keep it under 2000 characters.' }),
  walls: z.array(wallSchema).max(60, { error: 'A design has at most 60 walls.' }),
  freeUnits: z.array(unitSchema).max(200, { error: 'A design has at most 200 free-standing units.' }),
  themeId: z.string(),
  floorColourId: z.number().nullable(),
  ceilingColourId: z.number().nullable(),
  wallColourId: z.number().nullable(),
  wallThicknessMm: whole('wall thickness', 1, 1000),
  floorTileMm: floorPart('tile size', FLOOR_LIMITS.floorTileMm),
  floorBorderMm: floorPart('border width', FLOOR_LIMITS.floorBorderMm),
  floorInlayMm: floorPart('inlay width', FLOOR_LIMITS.floorInlayMm),
  floorAccentColourId: z.number().nullable(),
  /** Never shown or changed, only sent back: the server deletes a saved plan picture when it is left out. */
  planPicture: z.object({ mmPerPx: z.number(), xMm: z.number(), yMm: z.number(), angleDegrees: z.number(), shown: z.boolean() }).nullable(),
}).superRefine((v, ctx) => {
  if (v.floorAccentColourId === null && v.floorTileMm + v.floorBorderMm + v.floorInlayMm > 0) ctx.addIssue({ code: 'custom', path: ['floorAccentColourId'], message: 'Choose the second floor colour.' })
})

export type SiteDesignValues = z.infer<typeof siteDesignSchema>
export type WallValues = SiteDesignValues['walls'][number]
export type OpeningValues = WallValues['openings'][number]
export type UnitValues = WallValues['units'][number]

/** A unit with every finish left to the theme. */
export const NO_FINISHES = { backdropId: null, cabinetColourId: null, shelfColourId: null, pillarColourId: null, glassColourId: null, boardColourId: null }

/** Decided 27 Nov 2026 (task D.4): one wall thickness for the shop, starting at a 9-inch brick wall. */
export const DEFAULT_WALL_THICKNESS_MM = 230

/** A new unit with the unit type's starting sizes (task D.16: a counter's outline only when free-standing; a round one as deep as wide). */
export const newUnit = (type: UnitTypeOption, code: string, place: Partial<Pick<UnitValues, 'fromLeftMm' | 'widthMm' | 'pillarAfterMm' | 'xMm' | 'yMm' | 'rotationDegrees' | 'name'>> = {}): UnitValues => newUnitShaped(type, code, place, savedShape(type.shape ?? 'Flat', type.glass, 'xMm' in place))

const newUnitShaped = (type: UnitTypeOption, code: string, place: Partial<Pick<UnitValues, 'fromLeftMm' | 'widthMm' | 'pillarAfterMm' | 'xMm' | 'yMm' | 'rotationDegrees' | 'name'>>, topShape: UnitValues['topShape']): UnitValues => ({
  id: null,
  unitTypeId: type.id,
  name: type.name,
  code,
  widthMm: type.widthMm,
  heightMm: type.heightMm,
  depthMm: topShape === 'Circle' && (type.glass === 'Box' || type.glass === 'AllRound') ? type.widthMm : type.depthMm,
  baseHeightMm: type.baseHeightMm,
  glassHeightMm: type.glassHeightMm,
  shelfHeights: type.shelfHeights.join(', '),
  pillarAfterMm: 0,
  fromLeftMm: 0,
  xMm: 0,
  yMm: 0,
  rotationDegrees: 0,
  boardCount: 0,
  boardLengthMm: null,
  boardWidthMm: null,
  ...NO_FINISHES,
  placements: [],
  topShape,
  onWall: type.fromFloorMm != null,
  fromFloorMm: type.fromFloorMm ?? null,
  mirrorBack: type.mirrorBack ?? false,
  litShelves: type.litShelves ?? false,
  topSpotlight: type.topSpotlight ?? false,
  drawerCount: type.drawerCount ?? 0,
  deckStyle: type.deckStyle ?? 'Flat',
  deckSteps: type.deckSteps ?? DEFAULT_DECK_STEPS,
  deckRiseMm: type.deckRiseMm ?? DEFAULT_DECK_RISE_MM,
  arm1DepthMm: type.arm1DepthMm ?? DEFAULT_ARM_MM,
  arm2DepthMm: type.arm2DepthMm ?? DEFAULT_ARM_MM,
  cornerSide: type.cornerSide ?? 'Left',
  railGapMm: type.railGapMm ?? 0,
  nichesAcross: type.nichesAcross ?? 1,
  nichesDown: type.nichesDown ?? 1,
  bases: [],
  trays: [],
  ...place,
})

/** Task F.5: number boxes left empty in the unit box take the unit type's value. Width and position stay the person's (their errors show). */
export function fillBlanks(unit: UnitValues, type: UnitTypeOption | undefined): UnitValues {
  if (!type) return unit
  const fresh = newUnitShaped(type, unit.code, {}, unit.topShape) as Record<string, unknown>
  const own = new Set(['widthMm', 'fromLeftMm', 'xMm', 'yMm', 'rotationDegrees'])
  const blank = (v: unknown) => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))
  const filled = Object.entries(unit).map(([k, v]) => [k, !own.has(k) && blank(v) && typeof fresh[k] === 'number' ? fresh[k] : v])
  return Object.fromEntries(filled) as UnitValues
}

const unitValues = (u: ShopUnit): UnitValues => ({ ...u, code: u.code ?? '', shelfHeights: u.shelfHeights.join(', '), onWall: u.fromFloorMm != null, shelfLooks: u.shelfLooks ?? [], nicheMerges: u.nicheMerges ?? null, bases: (u.bases ?? []).map((b) => ({ ...b, baseTypeId: b.baseTypeId ?? null, rate: b.rate ?? 0, fromFrontMm: b.fromFrontMm ?? null })),
  trays: (u.trays ?? []).map((t) => ({ ...t, trayTypeId: t.trayTypeId ?? null, rate: t.rate ?? 0, standing: t.standing ?? false, fromLeftMm: t.fromLeftMm ?? null, fromFrontMm: t.fromFrontMm ?? null, onBase: t.onBase ?? 0, positions: t.positions ?? null })) })

const unitInput = ({ onWall, ...u }: UnitValues): ShopUnitInput => ({
  ...u,
  fromFloorMm: onWall ? u.fromFloorMm : null, // task K.2b: also when free (the server drops it for glass counters)
  name: u.name.trim(),
  code: u.code.trim() || null,
  shelfHeights: parseShelves(u.shelfHeights) ?? [],
  boardLengthMm: u.boardCount > 0 ? u.boardLengthMm : null,
  boardWidthMm: u.boardCount > 0 ? u.boardWidthMm : null,
  bases: u.bases.map((b) => ({ ...b, depthMm: b.shape === 'Round' ? b.widthMm : b.depthMm, printBackdropId: b.printOn === 'None' ? null : b.printBackdropId })),
})

/** A, B, C… for the n-th wall (0 = A), the way Mostrar's drawings name them. */
export const wallLetter = (index: number) => (index < 26 ? String.fromCharCode(65 + index) : `W${index + 1}`)

/** A new wall: the next letter, the previous wall's height, a normal corner. Length is left for the tape. */
export const newWall = (index: number, previous: WallValues | undefined) =>
  ({ id: null, name: wallLetter(index), lengthMm: null, heightMm: previous?.heightMm ?? null, cornerDegrees: 90, openings: [], units: [], colourId: null, ...NO_PANEL }) as unknown as WallValues

export const NO_PANEL = { panelStyle: 'None', panelFromLeftMm: 0, panelWidthMm: 0, panelSizeMm: 0 } as const

export const newOpening = () =>
  ({ id: null, type: 'Door', name: '', fromLeftMm: null, widthMm: null, fromFloorMm: 0, heightMm: null }) as unknown as OpeningValues

/** A new design starts with the first active theme (decided 27 Nov 2026) and the floor most shops have (task F.40). */
export function toValues(design: ShopDesign | null, showroomId: number | null, firstThemeId: number | null = null): SiteDesignValues {
  return {
    floorName: design ? design.floorName : 'Ground floor',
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
      units: w.units.map(unitValues),
      colourId: w.colourId,
      panelStyle: w.panelStyle ?? 'None',
      panelFromLeftMm: w.panelFromLeftMm ?? 0,
      panelWidthMm: w.panelWidthMm ?? 0,
      panelSizeMm: w.panelSizeMm ?? 0,
    })),
    freeUnits: (design?.freeUnits ?? []).map(unitValues),
    themeId: String(design ? (design.themeId ?? '') : (firstThemeId ?? '')),
    floorColourId: design?.floorColourId ?? null,
    ceilingColourId: design?.ceilingColourId ?? null,
    wallColourId: design?.wallColourId ?? null,
    wallThicknessMm: design?.wallThicknessMm ?? DEFAULT_WALL_THICKNESS_MM,
    floorTileMm: design?.floorTileMm ?? 0,
    floorBorderMm: design?.floorBorderMm ?? 0,
    floorInlayMm: design?.floorInlayMm ?? 0,
    floorAccentColourId: design?.floorAccentColourId ?? null,
    planPicture: design?.planPicture ?? null,
  }
}

export function toInput(v: SiteDesignValues, party: { customerId: number | null; leadId: number | null }, version: number | null, isCounter = false): ShopDesignInput {
  return {
    ...party,
    showroomId: v.showroomId ? Number(v.showroomId) : null,
    floorName: v.floorName.trim(),
    assignedToId: v.assignedToId ? Number(v.assignedToId) : null,
    notes: v.notes.trim() || null,
    walls: v.walls.map((w) => ({ ...w, ...(w.panelStyle === 'None' ? NO_PANEL : {}), name: w.name.trim(), openings: w.openings.map((o) => ({ ...o, name: o.name.trim() || null })), units: w.units.map(unitInput) })),
    freeUnits: v.freeUnits.map(unitInput),
    version,
    themeId: v.themeId ? Number(v.themeId) : null,
    floorColourId: v.floorColourId,
    ceilingColourId: v.ceilingColourId,
    wallColourId: v.wallColourId,
    wallThicknessMm: v.wallThicknessMm,
    floorTileMm: v.floorTileMm,
    floorBorderMm: v.floorBorderMm,
    floorInlayMm: v.floorInlayMm,
    floorAccentColourId: v.floorAccentColourId,
    planPicture: v.planPicture,
    ...(isCounter ? { isCounter } : {}),
  }
}

/** Server field key ("walls[0].openings[1]" or "Walls[0].LengthMm") → form path ("walls.0.openings.1"). */
export const formPath = (key: string) =>
  key.replace(/\[(\d+)\]/g, '.$1').split('.').map((part) => part.charAt(0).toLowerCase() + part.slice(1)).join('.')

/** Task F.33: the first message in react-hook-form's errors, and the box it belongs to ("freeUnits.0.trays.1.rate"). */
export function firstError(errors: unknown, path = ''): { path: string; message: string } | null {
  if (!errors || typeof errors !== 'object') return null
  const { message } = errors as { message?: unknown }
  if (typeof message === 'string' && message) return { path, message }
  for (const [k, below] of Object.entries(errors)) {
    const found = k === 'ref' ? null : firstError(below, path ? `${path}.${k}` : k) // ref = the box on the page
    if (found) return found
  }
  return null
}

/** Form values (numbers may be null while typing) → plain numbers for the maths. */
export function numeric(u: UnitValues) {
  return {
    ...u,
    fromLeftMm: Number(u.fromLeftMm) || 0,
    widthMm: Number(u.widthMm) || 0,
    depthMm: Number(u.depthMm) || 0,
    pillarAfterMm: Number(u.pillarAfterMm) || 0,
    xMm: Number(u.xMm) || 0,
    yMm: Number(u.yMm) || 0,
    rotationDegrees: Number(u.rotationDegrees) || 0,
    heightMm: Number(u.heightMm) || undefined,
    fromFloorMm: u.onWall ? Number(u.fromFloorMm) || 0 : null,
  }
}
