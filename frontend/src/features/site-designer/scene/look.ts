import { backdropImageUrl, modelUrl, type Backdrop, type DesignTheme, type Material, type PaletteColour, type Surface, type ThemeSlot } from '../../design-library/designLibraryApi'
import { parseShelves, type SiteDesignValues, type UnitValues } from '../siteDesignSchema'
import type { ShopDesign, ShopFloor, ShopUnit, WallPanel } from '../siteDesignsApi'
import type { Placement } from '../props/props'
import type { SceneBase } from './bases'
import type { SceneTray } from './trays'
import type { DesignProp, BaseType, TrayType } from '../../design-library/designLibraryApi'
import type { NicheMerge, SceneOpening, SceneUnitShape } from './geometry'

// What the 3D view draws and with which colours (task D.4). Decided 27 Nov 2026: plain palette colours with the look of
// their material type (no texture images except backdrop pictures); a pick on a unit or wall beats the shop's, which
// beats the theme's; nothing picked anywhere = the neutral stand-ins below.

export interface Paint {
  hex: string
  material: Material
}

export type ScenePart = 'wall' | 'floor' | 'ceiling' | 'cabinet' | 'shelf' | 'pillar' | 'glass' | 'board' | 'back' | 'deck' | 'lining' | 'rail' | 'base' | 'tray' | 'pad' | 'propBody' | 'propMetal'

/** Stand-in colours when nothing is picked. Scene data for Three.js, not page styling, so not design tokens. */
const NEUTRAL: Record<ScenePart, Paint> = {
  wall: { hex: '#F1EEE8', material: 'Paint' },
  floor: { hex: '#D8D3CA', material: 'Marble' },
  ceiling: { hex: '#FAF9F6', material: 'Paint' },
  cabinet: { hex: '#B9B3A8', material: 'Wood' },
  shelf: { hex: '#D0CABF', material: 'Wood' },
  pillar: { hex: '#C4BEB3', material: 'Paint' },
  glass: { hex: '#DCEAEE', material: 'Glass' },
  board: { hex: '#E6DFD1', material: 'Velvet' },
  back: { hex: '#ECE5D7', material: 'Velvet' },
  rail: { hex: '#E6DFD1', material: 'Velvet' }, // a Dikko board's rails: as its boards
  deck: { hex: '#ECE5D7', material: 'Velvet' },
  lining: { hex: '#ECE5D7', material: 'Velvet' }, // the floor under a counter's glass
  base: { hex: '#E6DFD1', material: 'Velvet' },
  tray: { hex: '#E6DFD1', material: 'Velvet' },
  pad: { hex: '#E9DFCB', material: 'Velvet' },
  propBody: { hex: '#E9DFCB', material: 'Velvet' },
  propMetal: { hex: '#C9A45C', material: 'Metal' },
}

/** Task K.2a: the same for one counter on its dark stage, after the website: midnight velvet, a cream cabinet with gold, ivory props. */
export const COUNTER_LOOK: Record<ScenePart, Paint> = {
  ...NEUTRAL,
  cabinet: { hex: '#EFE4CF', material: 'Paint' },
  shelf: { hex: '#E4D4B6', material: 'Paint' },
  deck: { hex: '#E4D4B6', material: 'Paint' },
  lining: { hex: '#2A4688', material: 'Velvet' },
  pillar: { hex: '#DCAE55', material: 'Metal' },
  back: { hex: '#2A4688', material: 'Velvet' },
  rail: { hex: '#A08C66', material: 'Paint' },
  base: { hex: '#F3E8D2', material: 'Velvet' },
  tray: { hex: '#2A4688', material: 'Velvet' },
  board: { hex: '#2A4688', material: 'Velvet' },
  pad: { hex: '#F3E8D2', material: 'Velvet' },
  propBody: { hex: '#F5ECDA', material: 'Velvet' },
  propMetal: { hex: '#DCAE55', material: 'Metal' },
}

/** The theme slot each part falls back to. */
const SLOT: Record<ScenePart, ThemeSlot> = {
  wall: 'Wall', floor: 'Floor', ceiling: 'Ceiling', cabinet: 'Cabinet', shelf: 'Shelf', pillar: 'Pillar', glass: 'GlassTint', board: 'Board', back: 'BackPanel', rail: 'Board', deck: 'BackPanel', lining: 'BackPanel', base: 'Board', tray: 'Board', pad: 'PropBody', propBody: 'PropBody', propMetal: 'PropMetal',
}

/** What the scene needs of a backdrop (the customer's link sends no price, task D.9). */
export type SceneBackdrop = Pick<Backdrop, 'id' | 'name' | 'version' | 'repeatWidthMm' | 'repeatHeightMm' | 'isActive'>

/** Where the scene loads pictures and models from: the library's own addresses, or the customer's link (task D.9). */
export interface SceneFiles {
  backdrop: (b: SceneBackdrop) => string
  model: (p: DesignProp) => string
}

const LIBRARY_FILES: SceneFiles = { backdrop: backdropImageUrl, model: modelUrl }

export interface Library {
  colours: PaletteColour[]
  themes: DesignTheme[]
  backdrops: SceneBackdrop[]
  /** The prop library (task D.5); sizes and models for the props on units. */
  props: DesignProp[]
  /** Task E.8b: the one-tap bases and their prices (signed-in screens only). */
  baseTypes?: BaseType[]
  /** Task E.9: the one-tap trays and their prices (signed-in screens only). */
  trayTypes?: TrayType[]
  /** Leave out for the signed-in screens. */
  files?: SceneFiles
  /** Task K.6: this shop was joined from counters: where nothing is picked it has their colours, gold lines and doors. */
  counterLook?: boolean
}

/** Resolves picks to paints for one design's theme; `standIns` where nothing is picked. */
export function makeLook(library: Library, themeId: number | null, standIns = library.counterLook ? COUNTER_LOOK : NEUTRAL) {
  const theme = library.themes.find((t) => t.id === themeId) ?? null
  const colour = (id: number | null | undefined) => (id ? library.colours.find((c) => c.id === id) ?? null : null)
  return {
    files: library.files ?? LIBRARY_FILES,
    /** The prop library, for the sizes of what stands on a step (task K.3). */
    props: library.props,
    /** The colour the theme gives a part (for the swatch pickers' "Theme" swatch). */
    themeColour: (part: ScenePart) => colour(theme?.picks[SLOT[part]]),
    /** The first pick that is set wins; then the theme; then the neutral stand-in. */
    paint(part: ScenePart, ...picks: (number | null | undefined)[]): Paint {
      // Task F.49: the colour itself, not a copy: a new object each time made every model on screen new materials.
      return picks.map(colour).find(Boolean) ?? colour(theme?.picks[SLOT[part]]) ?? standIns[part]
    },
    /** The unit's backdrop, else the theme's default; null = the plain back panel colour. */
    backdrop: (id: number | null | undefined) => library.backdrops.find((b) => b.id === (id ?? theme?.backdropId)) ?? null,
  }
}

export type Look = ReturnType<typeof makeLook>

/** Palette colours offered for a surface: active ones, plus the one already picked even if switched off since. */
export const coloursFor = (colours: PaletteColour[], surface: Surface, picked: number | null) =>
  colours.filter((c) => c.usedFor.includes(surface) && (c.isActive || c.id === picked))

// ----- One shape for the scene, from a saved design or from the editor's form values -----

export interface SceneUnit extends SceneUnitShape {
  unitTypeId: number
  name: string
  code: string | null
  pillarAfterMm: number
  fromLeftMm: number
  xMm: number
  yMm: number
  rotationDegrees: number
  backdropId: number | null
  cabinetColourId: number | null
  shelfColourId: number | null
  pillarColourId: number | null
  glassColourId: number | null
  boardColourId: number | null
  placements: Placement[]
  /** Task E.8a; missing = none. */
  bases?: SceneBase[]
  /** Task E.9; missing = none. */
  trays?: SceneTray[]
}

export interface SceneWall extends Partial<WallPanel> {
  name: string
  lengthMm: number
  heightMm: number
  cornerDegrees: number
  colourId: number | null
  openings: (SceneOpening & { name: string | null })[]
  units: SceneUnit[]
}

export interface SceneShop extends Partial<ShopFloor> {
  walls: SceneWall[]
  freeUnits: SceneUnit[]
  themeId: number | null
  floorColourId: number | null
  ceilingColourId: number | null
  wallColourId: number | null
  wallThicknessMm: number
}

const toSceneUnit = (u: ShopUnit): SceneUnit => ({ ...u })

/** A unit free in a shop stands on the floor; the height it has stored is for the wall it may go on later. */
export const onFloor = (u: SceneUnit): SceneUnit => ({ ...u, fromFloorMm: null })

export function fromDesign(d: Pick<ShopDesign, 'walls' | 'freeUnits' | 'themeId' | 'floorColourId' | 'ceilingColourId' | 'wallColourId' | 'wallThicknessMm' | 'isCounter'> & Partial<ShopFloor>): SceneShop {
  return {
    floorTileMm: d.floorTileMm,
    floorBorderMm: d.floorBorderMm,
    floorInlayMm: d.floorInlayMm,
    floorAccentColourId: d.floorAccentColourId,
    walls: d.walls.map((w) => ({ ...w, units: w.units.map(toSceneUnit) })),
    freeUnits: d.freeUnits.map((u) => (d.isCounter ? toSceneUnit(u) : onFloor(toSceneUnit(u)))),
    themeId: d.themeId,
    floorColourId: d.floorColourId,
    ceilingColourId: d.ceilingColourId,
    wallColourId: d.wallColourId,
    wallThicknessMm: d.wallThicknessMm,
  }
}

/** Form values while typing: blank boxes count as 0 so the view keeps drawing. */
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

const id = (v: number | null | undefined) => v ?? null

export function unitFromValues(u: UnitValues): SceneUnit {
  return {
    unitTypeId: n(u.unitTypeId),
    name: u.name ?? '',
    code: u.code || null,
    widthMm: n(u.widthMm),
    heightMm: n(u.heightMm),
    depthMm: n(u.depthMm),
    baseHeightMm: n(u.baseHeightMm),
    glassHeightMm: n(u.glassHeightMm),
    shelfHeights: parseShelves(u.shelfHeights ?? '') ?? [],
    pillarAfterMm: n(u.pillarAfterMm),
    fromLeftMm: n(u.fromLeftMm),
    xMm: n(u.xMm),
    yMm: n(u.yMm),
    rotationDegrees: n(u.rotationDegrees),
    boardCount: n(u.boardCount),
    boardLengthMm: id(u.boardLengthMm),
    boardWidthMm: id(u.boardWidthMm),
    backdropId: id(u.backdropId),
    cabinetColourId: id(u.cabinetColourId),
    shelfColourId: id(u.shelfColourId),
    pillarColourId: id(u.pillarColourId),
    glassColourId: id(u.glassColourId),
    boardColourId: id(u.boardColourId),
    placements: (u.placements ?? []).map((p) => ({ ...p, quantity: n(p.quantity) })),
    topShape: u.topShape ?? 'Flat',
    fromFloorMm: u.onWall ? n(u.fromFloorMm) : null,
    mirrorBack: !!u.mirrorBack,
    litShelves: !!u.litShelves,
    topSpotlight: !!u.topSpotlight,
    drawerCount: n(u.drawerCount),
    deckStyle: u.deckStyle ?? 'Flat',
    deckSteps: n(u.deckSteps),
    deckRiseMm: n(u.deckRiseMm),
    arm1DepthMm: n(u.arm1DepthMm),
    arm2DepthMm: n(u.arm2DepthMm),
    cornerSide: u.cornerSide ?? 'Left',
    railGapMm: n(u.railGapMm),
    nichesAcross: n(u.nichesAcross) || 1,
    nichesDown: n(u.nichesDown) || 1,
    nicheMerges: (u as { nicheMerges?: NicheMerge[] | null }).nicheMerges ?? null,
    bases: (u.bases ?? []).map((b) => ({ ...b, shelf: n(b.shelf), widthMm: n(b.widthMm), depthMm: b.shape === 'Round' ? n(b.widthMm) : n(b.depthMm), heightMm: n(b.heightMm), tiers: n(b.tiers) || 1, stepMm: n(b.stepMm) })),
    trays: (u.trays ?? []).map((t) => ({ ...t, onBase: n(t.onBase), shelf: n(t.shelf), count: n(t.count), widthMm: n(t.widthMm), depthMm: n(t.depthMm), heightMm: n(t.heightMm), rows: n(t.rows) || 1, columns: n(t.columns) || 1 })),
    shelfLooks: (u.shelfLooks ?? []).map((l) => ({ ...l, depthMm: n(l.depthMm) || null })),
  }
}

/** What the unit type box holds (Design library, task D.12); numbers as typed text. */
export interface UnitTypeShape {
  widthMm: string
  heightMm: string
  depthMm: string
  baseHeightMm: string
  glassHeightMm: string
  shelfHeights: string
  shape: SceneUnitShape['topShape']
  onWall: boolean
  fromFloorMm: string
  mirrorBack: boolean
  litShelves: boolean
  topSpotlight: boolean
  drawerCount: number
  deckStyle: SceneUnitShape['deckStyle']
  deckSteps: number
  deckRiseMm: string
  arm1DepthMm: string
  arm2DepthMm: string
  cornerSide: SceneUnitShape['cornerSide']
  railGapMm: string
  nichesAcross: number
  nichesDown: number
}

/** Task D.12: a unit type's box values as one unit for the preview: nothing picked, so the neutral colours. */
export function unitFromType(t: UnitTypeShape): SceneUnit {
  return {
    ...unitFromValues({ placements: [] } as unknown as UnitValues),
    widthMm: n(t.widthMm),
    heightMm: n(t.heightMm),
    depthMm: n(t.depthMm),
    baseHeightMm: n(t.baseHeightMm),
    glassHeightMm: n(t.glassHeightMm),
    shelfHeights: parseShelves(t.shelfHeights) ?? [],
    topShape: t.shape,
    fromFloorMm: t.onWall ? n(t.fromFloorMm) : null,
    mirrorBack: t.mirrorBack,
    litShelves: t.litShelves,
    topSpotlight: t.topSpotlight,
    drawerCount: n(t.drawerCount),
    deckStyle: t.deckStyle,
    deckSteps: n(t.deckSteps),
    deckRiseMm: n(t.deckRiseMm),
    arm1DepthMm: n(t.arm1DepthMm),
    arm2DepthMm: n(t.arm2DepthMm),
    cornerSide: t.cornerSide,
    railGapMm: n(t.railGapMm),
    nichesAcross: n(t.nichesAcross) || 1,
    nichesDown: n(t.nichesDown) || 1,
  }
}

/** The form's values are complete (every field has a default); number boxes may be blank while typing. `counter`: one counter on its own, which may hang. */
export function fromValues(v: SiteDesignValues, counter = false): SceneShop {
  return {
    walls: (v.walls ?? []).map((w) => ({
      name: w.name ?? '',
      lengthMm: n(w.lengthMm),
      heightMm: n(w.heightMm),
      cornerDegrees: Number(w.cornerDegrees) || 90,
      colourId: w.colourId ?? null,
      openings: (w.openings ?? []).map((o) => ({ type: o.type ?? 'Other', name: o.name || null, fromLeftMm: n(o.fromLeftMm), widthMm: n(o.widthMm), fromFloorMm: n(o.fromFloorMm), heightMm: o.heightMm ? n(o.heightMm) : null })),
      units: (w.units ?? []).map(unitFromValues),
      panelStyle: w.panelStyle ?? 'None',
      panelFromLeftMm: n(w.panelFromLeftMm),
      panelWidthMm: n(w.panelWidthMm),
      panelSizeMm: n(w.panelSizeMm),
    })),
    freeUnits: (v.freeUnits ?? []).map((u) => (counter ? unitFromValues(u) : onFloor(unitFromValues(u)))),
    themeId: v.themeId ? Number(v.themeId) : null,
    floorColourId: v.floorColourId ?? null,
    ceilingColourId: v.ceilingColourId ?? null,
    wallColourId: v.wallColourId ?? null,
    wallThicknessMm: n(v.wallThicknessMm) || 230,
    floorTileMm: n(v.floorTileMm),
    floorBorderMm: n(v.floorBorderMm),
    floorInlayMm: n(v.floorInlayMm),
    floorAccentColourId: v.floorAccentColourId ?? null,
  }
}
