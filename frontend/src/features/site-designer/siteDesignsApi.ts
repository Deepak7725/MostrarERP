import type { LengthUnit } from '../../shared/length/lengthUnit'
import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import { statusName as nameOf } from '../../shared/lib/statusName'
import type { Option } from '../crm/leadsApi'
import type { Paged } from '../settings/settingsApi'
import type { Backdrop, BaseType, TrayType, DesignProp, DesignTheme, GlassStyle, PaletteColour } from '../design-library/designLibraryApi'
import type { Placement } from './props/props'
import type { CornerSide, DeckStyle, NicheMerge } from './scene/geometry'
import type { SceneBase } from './scene/bases'
import type { SceneTray } from './scene/trays'

// API types for shop designs (task D.2). Same shapes as Application/Design/ShopDesignContracts.cs.

/** No longer shown (removed 31 Dec 2026), but sent back as it came: the server deletes a saved plan picture when a save leaves it out. */
export interface PlanPicture {
  mmPerPx: number
  xMm: number
  yMm: number
  angleDegrees: number
  shown: boolean
}

export type ShopDesignStatus = 'Draft' | 'Superseded' | 'ShownToCustomer' | 'Quoted'

export const OPENING_TYPES = ['Door', 'Entrance', 'Window', 'Pillar', 'Gap', 'Other'] as const
export type OpeningType = (typeof OPENING_TYPES)[number]

/**
 * A unit's shape. Wall showcases and niches: the front (task D.10 arches, task D.11 the rest). Task D.16: free-standing
 * counters, the outline seen from above (COUNTER_SHAPES); Oval (task D.17: and LShape) is for them only.
 */
export const TOP_SHAPES = ['Flat', 'RoundArch', 'ShallowArch', 'RoundedRectangle', 'Pill', 'Circle', 'Hexagon', 'Oval', 'LShape'] as const
export type TopShape = (typeof TOP_SHAPES)[number]
export const TOP_SHAPE_NAMES: Record<TopShape, string> = {
  Flat: 'Flat', RoundArch: 'Round arch', ShallowArch: 'Shallow arch', RoundedRectangle: 'Rounded rectangle', Pill: 'Pill', Circle: 'Circle', Hexagon: 'Hexagon', Oval: 'Oval', LShape: 'L-shape',
}
const COUNTER_SHAPE_NAMES: Partial<Record<TopShape, string>> = { Flat: 'Rectangle', Circle: 'Round', Oval: 'Oval', Hexagon: 'Hexagon', LShape: 'L-shape' }

/** The Shape box's choices: [value, label]. Counters (glass Box or All round) pick their outline; the rest their front. */
export const shapeChoices = (counter: boolean): [TopShape, string][] => counter
  ? (Object.entries(COUNTER_SHAPE_NAMES) as [TopShape, string][])
  : TOP_SHAPES.filter((s) => s !== 'Oval' && s !== 'LShape').map((s) => [s, TOP_SHAPE_NAMES[s]])

/** A shape's name for a list line (counters say Rectangle and Round). */
export const shapeName = (shape: TopShape, counter: boolean) => (counter && COUNTER_SHAPE_NAMES[shape]) || TOP_SHAPE_NAMES[shape]

export interface ShopDesignListItem {
  id: number
  number: string
  revision: string
  floorName: string
  partyName: string
  isLead: boolean
  assignedTo: string | null
  wallCount: number
  /** Task K.2. */
  isCounter?: boolean
  /** Task K.4: in the shared list (no customer: `partyName` is ""). */
  isShared?: boolean
  updatedAtUtc: string
  status: ShopDesignStatus
}

export interface ShopOpening {
  id: number
  type: OpeningType
  name: string | null
  fromLeftMm: number
  widthMm: number
  fromFloorMm: number
  heightMm: number | null
}

/** Task K.2: the panel standing against the back of one level (the website planner's backdrops). None = nothing standing there. */
export const BACK_PANELS = ['None', 'Arch', 'ThreeArches', 'Fluted'] as const
export type BackPanel = (typeof BACK_PANELS)[number]

/** Task K.2: one level's own look: the deck (shelf 0) or a shelf (1…, counted from the bottom). No row = as the whole unit. */
export interface ShelfLook {
  shelf: number
  backPanel: BackPanel
  /** The colour of the back behind this level and of its standing panel; null = the unit's. */
  backColourId: number | null
  /** A picture behind this level instead of the unit's backdrop (wall-type units only); null = the unit's. */
  backdropId: number | null
  /** The warm-white strip above this level; null = as the unit's litShelves. */
  lit: boolean | null
  /** How deep this shelf is, measured from the back (shelves only, not the deck); null = the full depth. */
  depthMm: number | null
}

/** A unit (task D.3). Wall units use fromLeftMm; free-standing ones xMm, yMm and rotationDegrees. */
export interface ShopUnit {
  id: number
  unitTypeId: number
  name: string
  code: string | null
  widthMm: number
  heightMm: number
  depthMm: number
  baseHeightMm: number
  glassHeightMm: number
  shelfHeights: number[]
  pillarAfterMm: number
  fromLeftMm: number
  xMm: number
  yMm: number
  rotationDegrees: number
  boardCount: number
  boardLengthMm: number | null
  boardWidthMm: number | null
  /** Backdrop and finishes (task D.4); null = the theme's. */
  backdropId: number | null
  cabinetColourId: number | null
  shelfColourId: number | null
  pillarColourId: number | null
  glassColourId: number | null
  boardColourId: number | null
  /** Props on its levels (task D.5). */
  placements: Placement[]
  topShape: TopShape
  /** Task D.11: hung on the wall this many mm above the floor; null = stands on the floor. */
  fromFloorMm: number | null
  /** Task D.14: a mirror instead of the backdrop (wall-type units only), warm-white strips under the shelves, drawers on the base. */
  mirrorBack: boolean
  litShelves: boolean
  /** Task D.21: one spotlight in the top of the opening (wall-type units only). */
  topSpotlight: boolean
  drawerCount: number
  /** Task D.15: flat, tilted or stepped deck; steps 2–4; the back this many mm higher. */
  deckStyle: DeckStyle
  deckSteps: number
  deckRiseMm: number
  /** Task D.17: an L counter's arm 1 depth (along the front), arm 2 depth (on the corner side) and corner side. */
  arm1DepthMm: number
  arm2DepthMm: number
  cornerSide: CornerSide
  /** Task E.6: Dikko rails this many mm apart (0 = none); niche openings across and down (1 × 1 = one plain opening). Wall units only. */
  railGapMm: number
  nichesAcross: number
  nichesDown: number
  /** Task E.8a: bases and sub-bases on the deck or a shelf (task F.36). */
  bases: ShopBase[]
  /** Task E.9: groups of trays on the deck or a shelf. */
  trays: ShopTray[]
  /** Task K.2: levels with a look of their own; missing = none. */
  shelfLooks?: ShelfLook[]
  /** Task K.5: a niche case box by box: the joined boxes ([] = none joined). null = a level is a whole row, as before. */
  nicheMerges?: NicheMerge[] | null
}

/** Task E.9: count identical trays on the deck (shelf 0) or a shelf. */
export type ShopTray = SceneTray & { id: number }

/** Task E.8a: a base on the deck or a shelf (onBase 0) or a sub-base on base number onBase of the same unit. */
export type ShopBase = SceneBase & { id: number }

export type ShopUnitInput = Omit<ShopUnit, 'id' | 'bases' | 'trays'> & { id: number | null; bases: (SceneBase & { id: number | null })[]; trays: (SceneTray & { id: number | null })[] }

/** Same shape as the Design library's unit type (starting sizes for a new unit). */
export interface UnitTypeOption {
  id: number
  name: string
  widthMm: number
  heightMm: number
  depthMm: number
  baseHeightMm: number
  glassHeightMm: number
  shelfHeights: number[]
  planColour: string
  isActive: boolean
  /** Where the glass goes in 3D (task D.4). */
  glass: GlassStyle
  /** Task F.19: the prop type "Fill empty levels" uses; null = Automatic. */
  fillPropTypeId?: number | null
  /** Task D.11: the shape and hanging height a new unit starts with. */
  shape: TopShape
  fromFloorMm: number | null
  /** Task D.14: a mirror instead of the backdrop (wall-type units only), warm-white strips under the shelves, drawers on the base. */
  mirrorBack: boolean
  litShelves: boolean
  /** Task D.21: one spotlight in the top of the opening (wall-type units only). */
  topSpotlight: boolean
  drawerCount: number
  /** Task D.15: flat, tilted or stepped deck; steps 2–4; the back this many mm higher. */
  deckStyle: DeckStyle
  deckSteps: number
  deckRiseMm: number
  /** Task D.17: an L counter's arm 1 depth (along the front), arm 2 depth (on the corner side) and corner side. */
  arm1DepthMm: number
  arm2DepthMm: number
  cornerSide: CornerSide
  /** Task E.6: Dikko rails this many mm apart (0 = none); niche openings across and down (1 × 1 = one plain opening). Wall units only. */
  railGapMm: number
  nichesAcross: number
  nichesDown: number
}

/** Task D.18: a fluted or panelled stretch of a wall, full wall height, in the wall's finish. */
export const PANEL_STYLES = ['None', 'Fluted', 'Panelled'] as const
export type PanelStyle = (typeof PANEL_STYLES)[number]
export interface WallPanel {
  panelStyle: PanelStyle
  panelFromLeftMm: number
  panelWidthMm: number
  /** The width of one flute or one panel. */
  panelSizeMm: number
}

export interface ShopWall extends WallPanel {
  id: number
  name: string
  lengthMm: number
  heightMm: number
  cornerDegrees: number
  openings: ShopOpening[]
  units: ShopUnit[]
  /** This wall's finish; null = the shop's. */
  colourId: number | null
}

/** Task D.19: tile checks (0 = plain), a border along the walls and a round centre inlay (0 = none), in a second floor colour. Drawn only. */
export interface ShopFloor {
  floorTileMm: number
  floorBorderMm: number
  floorInlayMm: number
  floorAccentColourId: number | null
}

export interface ShopDesign extends ShopFloor {
  id: number
  number: string
  revision: string
  customerId: number | null
  leadId: number | null
  partyName: string
  partyCode: string | null
  showroomId: number | null
  showroom: string | null
  floorName: string
  assignedToId: number
  assignedTo: string | null
  notes: string | null
  status: ShopDesignStatus
  themeId: number | null
  floorColourId: number | null
  ceilingColourId: number | null
  wallColourId: number | null
  wallThicknessMm: number
  walls: ShopWall[]
  freeUnits: ShopUnit[]
  revisions: { id: number; revision: string; status: ShopDesignStatus; updatedAtUtc: string }[]
  createdAtUtc: string
  createdBy: string | null
  updatedAtUtc: string
  canEdit: boolean
  canDelete: boolean
  canRevise: boolean
  version: number
  /** A Draft and the Edit right (task D.6). */
  canMarkShown: boolean
  /** The quotation made from this revision, when the person may see it (task D.7). */
  quotation: { id: number; number: string; versionNumber: number; status: string } | null
  /** Make quotation offered: no quotation yet, not superseded, and the Quotations Create right. */
  canMakeQuotation: boolean
  planPicture: PlanPicture | null
  /** Task K.2: one counter designed on its own: no walls and exactly one free unit. Never changes after it is made. */
  isCounter?: boolean
  /** Task K.4: a ready-made counter without a customer: `partyName` is "" (show "Shared list"), always a Draft. */
  isShared?: boolean
  /** The customer or lead of this Draft may still be changed (a normal save with another customerId or leadId). */
  canChangeParty?: boolean
  /** Task K.6: made by joining counters: they keep their own look where no theme or colour is chosen. */
  counterLook?: boolean
}

export interface ShopOpeningInput {
  id: number | null
  type: OpeningType
  name: string | null
  fromLeftMm: number
  widthMm: number
  fromFloorMm: number
  heightMm: number | null
}

export interface ShopWallInput extends WallPanel {
  id: number | null
  name: string
  lengthMm: number
  heightMm: number
  cornerDegrees: number
  openings: ShopOpeningInput[]
  units: ShopUnitInput[]
  colourId: number | null
}

export interface ShopDesignInput extends ShopFloor {
  customerId: number | null
  leadId: number | null
  showroomId: number | null
  floorName: string
  assignedToId: number | null
  notes: string | null
  walls: ShopWallInput[]
  freeUnits: ShopUnitInput[]
  version: number | null
  themeId: number | null
  floorColourId: number | null
  ceilingColourId: number | null
  wallColourId: number | null
  wallThicknessMm: number
  /** Task E.10: null removes the picture. */
  planPicture: PlanPicture | null
  /** Task K.2: read when the design is made; ignored afterwards. */
  isCounter?: boolean
  /** Task K.4: a new counter for the shared list: no customer, no lead. Read when the design is made. */
  isShared?: boolean
  /** Task F.33: a new design only: the same key sent again finds the design it already made. */
  clientKey?: string
}

export interface ShopDesignOptions {
  people: Option[]
  statuses: { key: ShopDesignStatus; name: string; isOpen: boolean }[]
  canAssign: boolean
  unitTypes: UnitTypeOption[]
  /** For the swatch pickers and the 3D view (switched-off rows too, for designs that still use them). */
  colours: PaletteColour[]
  themes: DesignTheme[]
  backdrops: Backdrop[]
  /** The prop library (switched-off ones too, for placements that still use them). */
  props: DesignProp[]
  propTypes: { id: number; name: string; isActive: boolean }[]
  /** Walk mode eye height in mm (task D.6). */
  eyeHeightMm: number
  /** Task E.8b: the one-tap bases and their prices (switched-off ones too). */
  baseTypes: BaseType[]
  /** Task E.9: the one-tap trays and their prices (switched-off ones too). */
  trayTypes: TrayType[]
}

export interface ShopDesignListQuery {
  sort: string
  search: string
  /** A status key, "current" (all but Superseded) or "all". */
  status: string
  assignedToId: string
  customerId?: string
  leadId?: string
  /** Task K.2: counters, shops or all; task K.4: shared = the shared list only (the others never include it). */
  kind?: string
}

export const SITE_DESIGNS_KEY = ['site-designs'] as const
export const SITE_DESIGN_OPTIONS_KEY = ['site-designs', 'options'] as const
export const siteDesignKey = (id: number) => ['site-designs', 'one', id] as const

export const getSiteDesigns = (q: ShopDesignListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<ShopDesignListItem>>(`/api/site-designs?${queryString({ ...q })}`, { signal })
export const exportSiteDesigns = (q: ShopDesignListQuery, columns: string[]) =>
  downloadFile(`/api/site-designs/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getSiteDesignOptions = (signal?: AbortSignal) => apiFetch<ShopDesignOptions>('/api/site-designs/options', { signal })
export const getSiteDesign = (id: number, signal?: AbortSignal) => apiFetch<ShopDesign>(`/api/site-designs/${id}`, { signal })
// Task F.33: the editor waits for a save, so a stalled connection must end by itself; the changes stay and Save can be pressed again.
const SAVE_MS = 60_000
export const createSiteDesign = (input: ShopDesignInput) => apiFetch<ShopDesign>('/api/site-designs', { body: input, signal: AbortSignal.timeout(SAVE_MS) })
export const updateSiteDesign = (id: number, input: ShopDesignInput) => apiFetch<ShopDesign>(`/api/site-designs/${id}`, { method: 'PUT', body: input, signal: AbortSignal.timeout(SAVE_MS) })
export const newSiteDesignRevision = (id: number, version: number) => apiFetch<ShopDesign>(`/api/site-designs/${id}/new-revision`, { body: { version } })
/** Task K.4: a counter copied as a new Draft: exactly one of customerId, leadId and isShared. */
export interface CopyCounterInput {
  customerId: number | null
  leadId: number | null
  showroomId: number | null
  floorName: string
  isShared?: boolean
  /** The same key sent again answers with the copy already made. */
  clientKey?: string
}
export const copySiteDesign = (id: number, input: CopyCounterInput) => apiFetch<ShopDesign>(`/api/site-designs/${id}/copy`, { body: input, signal: AbortSignal.timeout(SAVE_MS) })
/** Task K.6: copies of these counters, each `count` times. */
export interface JoinPiece {
  designId: number
  count: number
}
/** Task K.6: a new shop made of counters: exactly one of customerId and leadId. */
export const joinSiteDesigns = (input: { customerId: number | null; leadId: number | null; showroomId: number | null; floorName: string; clientKey?: string; pieces: JoinPiece[] }) =>
  apiFetch<ShopDesign>('/api/site-designs/join', { body: input, signal: AbortSignal.timeout(SAVE_MS) })
/** Task K.6: counters put into a Draft shop; save its changes first. */
export const joinIntoSiteDesign = (id: number, input: { version: number; pieces: JoinPiece[] }) =>
  apiFetch<ShopDesign>(`/api/site-designs/${id}/join`, { body: input, signal: AbortSignal.timeout(SAVE_MS) })
export const markSiteDesignShown = (id: number, version: number) => apiFetch<ShopDesign>(`/api/site-designs/${id}/mark-shown`, { body: { version } })
export const deleteSiteDesign = (id: number) => apiFetch<void>(`/api/site-designs/${id}`, { method: 'DELETE' })

/** Task F.8: why a revision is locked, as the API says it (ShopDesign.LockedMessage). */
export const LOCKED_REASON: Record<ShopDesignStatus, string> = {
  Draft: '',
  ShownToCustomer: 'The customer has seen it. Open the design and use New revision to make changes.',
  Quoted: 'A quotation was made from it. Open the design and use New revision to make changes.',
  Superseded: 'It is superseded by a newer revision. Open the newest one to change it.',
}

export const STATUS_BADGE: Record<ShopDesignStatus, BadgeVariant> = { Draft: 'neutral', Superseded: 'neutral', ShownToCustomer: 'accent', Quoted: 'ok' }

/** The name Settings → Workflow gives a status (the key while the options load). */
export const statusName = (options: ShopDesignOptions | undefined, key: string) => nameOf(options?.statuses, key)

/** "SD/0001 · Rev A" */
export const designNo = (d: { number: string; revision: string }) => `${d.number} · Rev ${d.revision}`

/** The printed sheets of a revision (task D.8). No prices on any of them. */
export type DesignSheet = 'WallElevation' | 'PropLayout' | 'DesignSheet'

/** The sheet is printed in the unit the person chose (Mm, Cm or Inch). */
export const downloadDesignSheet = (id: number, sheet: DesignSheet, unit: LengthUnit) =>
  downloadFile(`/api/site-designs/${id}/sheets/${sheet}?unit=${unit === 'inch' ? 'Inch' : unit === 'cm' ? 'Cm' : 'Mm'}`)
