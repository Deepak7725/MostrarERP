import { formatSize, type LengthUnit } from '../../shared/length/lengthUnit'
import { apiFetch, apiUrl, fetchFile } from '../../shared/api/http'
import type { HsnOption, ListOption } from '../catalogue/productsApi'
import type { CornerSide, DeckStyle } from '../site-designer/scene/geometry'
import type { BaseShape } from '../site-designer/scene/bases'
import type { PadType } from '../site-designer/scene/trays'
import type { TopShape } from '../site-designer/siteDesignsApi'

// The Design library (task D.1, docs/06 §5). Same shapes as Application/Design/DesignLibraryContracts.cs.

export type Material = 'Velvet' | 'Suede' | 'Leatherette' | 'Metal' | 'Acrylic' | 'Glass' | 'Wood' | 'Paint' | 'Marble' | 'Fabric' | 'Other'
export type Surface = 'Prop' | 'Backdrop' | 'Board' | 'Cabinet' | 'Wall' | 'Floor' | 'Ceiling'
export type ThemeSlot = 'PropBody' | 'PropMetal' | 'BackPanel' | 'Board' | 'Cabinet' | 'Shelf' | 'Pillar' | 'GlassTint' | 'Wall' | 'Floor' | 'Ceiling'
/** Where a unit type's glass goes in 3D (task D.4). */
export type GlassStyle = 'None' | 'Front' | 'Box' | 'AllRound'
export const GLASS_LABELS: Record<GlassStyle, string> = { Front: 'Front', Box: 'Box on top', AllRound: 'All round', None: 'No glass' }
export type BackdropPricing = 'PerPiece' | 'PerSqFt' | 'LumpSum'

export const MATERIALS: Material[] = ['Velvet', 'Suede', 'Leatherette', 'Metal', 'Acrylic', 'Glass', 'Wood', 'Paint', 'Marble', 'Fabric', 'Other']
export const SURFACES: Surface[] = ['Prop', 'Backdrop', 'Board', 'Cabinet', 'Wall', 'Floor', 'Ceiling']

/** Theme parts in screen order, with the surface whose colours each offers (same as DesignTheme.SurfaceOf). */
export const THEME_SLOTS: { slot: ThemeSlot; label: string; surface: Surface }[] = [
  { slot: 'PropBody', label: 'Prop body', surface: 'Prop' },
  { slot: 'PropMetal', label: 'Prop metal', surface: 'Prop' },
  { slot: 'BackPanel', label: 'Back panel', surface: 'Backdrop' },
  { slot: 'Board', label: 'Board', surface: 'Board' },
  { slot: 'Cabinet', label: 'Cabinet', surface: 'Cabinet' },
  { slot: 'Shelf', label: 'Shelf', surface: 'Cabinet' },
  { slot: 'Pillar', label: 'Pillar', surface: 'Cabinet' },
  { slot: 'GlassTint', label: 'Glass tint', surface: 'Cabinet' },
  { slot: 'Wall', label: 'Wall', surface: 'Wall' },
  { slot: 'Floor', label: 'Floor', surface: 'Floor' },
  { slot: 'Ceiling', label: 'Ceiling', surface: 'Ceiling' },
]

export const PRICING_LABELS: Record<BackdropPricing, string> = { PerPiece: 'Per piece', PerSqFt: 'Per sq ft', LumpSum: 'Lump sum' }

export interface PaletteColour {
  id: number
  name: string
  code: string | null
  material: Material
  /** "#RRGGBB" */
  hex: string
  usedFor: Surface[]
  catalogueOptionId: number | null
  isActive: boolean
  /** Picked in a theme: can be switched off, not deleted. */
  inUse: boolean
  version: number
}

export interface DesignTheme {
  id: number
  name: string
  /** Palette colour id per part; parts left out are blank. */
  picks: Partial<Record<ThemeSlot, number>>
  backdropId: number | null
  isActive: boolean
  version: number
}

export interface UnitType {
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
  version: number
  glass: GlassStyle
  /** Task D.11: the shape and hanging height (null = on the floor) a new unit of this type starts with. */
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
  /** Task D.17: the arms a new L counter starts with. */
  arm1DepthMm: number
  arm2DepthMm: number
  cornerSide: CornerSide
  /** Task E.6: Dikko rails this many mm apart (0 = none); niche openings across and down (1 × 1 = one plain opening). Wall units only. */
  railGapMm: number
  nichesAcross: number
  nichesDown: number
  /** Task F.19: the prop type "Fill empty levels" uses on this type; null = Automatic (by the level's height). */
  fillPropTypeId: number | null
}

export interface Backdrop {
  id: number
  name: string
  tags: string | null
  repeatWidthMm: number | null
  repeatHeightMm: number | null
  pricing: BackdropPricing
  rate: number
  /** Task F.9: brought onto design quotation lines. */
  hsnCodeId: number | null
  isActive: boolean
  inUse: boolean
  addedBy: string
  addedAtUtc: string
  version: number
}

export interface DesignProp {
  id: number
  variantId: number
  productId: number
  productCode: string
  productName: string
  variantLabel: string
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  /** The product's main photo (an attachment id). */
  photoId: number | null
  propTypeId: number
  defaultPerUnit: number | null
  /** PhotoCard = no model yet (a grey block in designs). */
  source: 'PhotoCard' | 'Uploaded'
  modelBytes: number | null
  triangles: number | null
  /** The uploaded model's own size, read from the file (task D.1b). */
  modelLengthMm: number | null
  modelWidthMm: number | null
  modelHeightMm: number | null
  /** Set when the model, scaled to the catalogue height, is more than 10% off in length or depth. */
  sizeWarning: string | null
  isActive: boolean
  /** False when the product or the size is switched off in Products. */
  sizeActive: boolean
  version: number
}

export interface ExtraCharge {
  id: number
  name: string
  defaultAmount: number | null
  defaultPercent: number | null
  taxRateId: number
  hsnCodeId: number | null
  isActive: boolean
  version: number
}

/** Task E.8b: a one-tap base for the Site designer and its selling price (₹ per piece). */
export interface BaseType {
  id: number
  name: string
  isSubBase: boolean
  shape: BaseShape
  widthMm: number
  depthMm: number
  heightMm: number
  tiers: number
  stepMm: number
  rate: number
  /** Task F.9: brought onto design quotation lines. */
  hsnCodeId: number | null
  isActive: boolean
  version: number
}

/** Task E.9: a one-tap tray (ring box, earring tray…) and its selling price (₹ per tray with its pads). */
export interface TrayType {
  id: number
  name: string
  padType: PadType
  widthMm: number
  depthMm: number
  heightMm: number
  rows: number
  columns: number
  rate: number
  /** Task F.9: brought onto design quotation lines. */
  hsnCodeId: number | null
  isActive: boolean
  version: number
}

export interface DesignLibrary {
  colours: PaletteColour[]
  themes: DesignTheme[]
  unitTypes: UnitType[]
  backdrops: Backdrop[]
  props: DesignProp[]
  charges: ExtraCharge[]
  baseTypes: BaseType[]
  trayTypes: TrayType[]
  options: {
    propTypes: ListOption[]
    /** Finishes and Colours list items, named "Finish: Velvet" / "Colour: Gold". */
    catalogueOptions: ListOption[]
    taxRates: ListOption[]
    hsnCodes: HsnOption[]
  }
  /** Walk mode (task D.6). */
  walk: { eyeHeightMm: number }
}

export const LIBRARY_KEY = ['design', 'library'] as const

export const getLibrary = (signal?: AbortSignal) => apiFetch<DesignLibrary>('/api/design/library', { signal })

const save = <T>(path: string, id: number | null, body: unknown) =>
  id === null ? apiFetch<T>(`/api/design/${path}`, { body }) : apiFetch<T>(`/api/design/${path}/${id}`, { method: 'PUT', body })

export const saveWalk = (eyeHeightMm: number) => apiFetch<{ eyeHeightMm: number }>('/api/design/walk', { method: 'PUT', body: { eyeHeightMm } })

const remove = (path: string, id: number) => apiFetch<void>(`/api/design/${path}/${id}`, { method: 'DELETE' })

export type ColourInput = Omit<PaletteColour, 'id' | 'inUse' | 'version'> & { version: number | null }
export const saveColour = (id: number | null, input: ColourInput) => save<PaletteColour>('colours', id, input)
export const deleteColour = (id: number) => remove('colours', id)

export type ThemeInput = { name: string; picks: Partial<Record<ThemeSlot, number | null>>; backdropId: number | null; isActive: boolean; version: number | null }
export const saveTheme = (id: number | null, input: ThemeInput) => save<DesignTheme>('themes', id, input)
export const deleteTheme = (id: number) => remove('themes', id)

export type UnitTypeInput = Omit<UnitType, 'id' | 'version'> & { version: number | null }
export const saveUnitType = (id: number | null, input: UnitTypeInput) => save<UnitType>('unit-types', id, input)
export const deleteUnitType = (id: number) => remove('unit-types', id)

export type BackdropInput = {
  name: string
  tags: string | null
  repeatWidthMm: number | null
  repeatHeightMm: number | null
  pricing: BackdropPricing
  rate: number
  hsnCodeId: number | null
  isActive: boolean
  version: number | null
}

/** Adding sends the fields and the picture together (multipart form). */
export function addBackdrop(input: BackdropInput, image: File) {
  const form = new FormData()
  for (const [key, value] of Object.entries(input)) if (value !== null) form.append(key, String(value))
  form.append('image', image)
  return apiFetch<Backdrop>('/api/design/backdrops', { body: form })
}

export const updateBackdrop = (id: number, input: BackdropInput) => save<Backdrop>('backdrops', id, input)

export function replaceBackdropImage(id: number, image: File) {
  const form = new FormData()
  form.append('image', image)
  return apiFetch<Backdrop>(`/api/design/backdrops/${id}/image`, { method: 'PUT', body: form })
}

export const deleteBackdrop = (id: number) => remove('backdrops', id)

/** The version makes the browser fetch a replaced picture (pictures are cached for an hour). */
export const backdropImageUrl = (b: Pick<Backdrop, 'id' | 'version'>) => apiUrl(`/api/design/backdrops/${b.id}/image?v=${b.version}`)

export type PropInput = { variantId: number; propTypeId: number; defaultPerUnit: number | null; isActive: boolean; version: number | null }
export const saveProp = (id: number | null, input: PropInput) => save<DesignProp>('props', id, input)
export const deleteProp = (id: number) => remove('props', id)

export function uploadModel(id: number, file: File) {
  const form = new FormData()
  form.append('file', file)
  return apiFetch<DesignProp>(`/api/design/props/${id}/model`, { method: 'PUT', body: form })
}

export const removeModel = (id: number) => apiFetch<DesignProp>(`/api/design/props/${id}/model`, { method: 'DELETE' })

export const modelUrl = (p: Pick<DesignProp, 'id' | 'version'>) => apiUrl(`/api/design/props/${p.id}/model?v=${p.version}`)

/** The prop's model as a file that uploadModel can send back (Undo after removing it). */
export async function getModelFile(p: Pick<DesignProp, 'id' | 'version'>) {
  const { blob } = await fetchFile(modelUrl(p))
  return new File([blob], `prop-${p.id}.glb`, { type: blob.type })
}

export type ChargeInput = Omit<ExtraCharge, 'id' | 'version'> & { version: number | null }
export const saveCharge = (id: number | null, input: ChargeInput) => save<ExtraCharge>('charges', id, input)
export const deleteCharge = (id: number) => remove('charges', id)
export type BaseTypeInput = Omit<BaseType, 'id' | 'version'> & { version: number | null }
export const saveBaseType = (id: number | null, input: BaseTypeInput) => save<BaseType>('base-types', id, input)
export const deleteBaseType = (id: number) => remove('base-types', id)

export type TrayTypeInput = Omit<TrayType, 'id' | 'version'> & { version: number | null }
export const saveTrayType = (id: number | null, input: TrayTypeInput) => save<TrayType>('tray-types', id, input)
export const deleteTrayType = (id: number) => remove('tray-types', id)

// ----- Small rules shared by the forms (and tested) -----

/** Largest .glb allowed (same as GlbFile.MaxBytes: 1.5 MB). */
export const MAX_MODEL_BYTES = 1_572_864

/** "400, 800" → [400, 800]; null unless whole mm going up (blank = no shelves). */
export function parseShelves(text: string): number[] | null {
  const parts = text.split(/[,\s]+/).filter(Boolean)
  if (parts.some((p) => !/^\d{1,6}$/.test(p))) return null
  const values = parts.map(Number)
  return values.every((v, i) => v > 0 && (i === 0 || v > values[i - 1])) ? values : null
}

/** "1.5 MB", "320 KB". */
export function fileSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** "300 × 200 × 120 mm" (H × L × D), or null when a size is missing. */
export function propSize(p: Pick<DesignProp, 'heightMm' | 'lengthMm' | 'widthMm'>, unit: LengthUnit = 'mm'): string | null {
  return p.heightMm && p.lengthMm && p.widthMm ? formatSize([p.heightMm, p.lengthMm, p.widthMm], unit) : null
}
