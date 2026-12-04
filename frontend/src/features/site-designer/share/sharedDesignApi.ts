import { apiFetch } from '../../../shared/api/http'
import type { DesignProp, DesignTheme, PaletteColour } from '../../design-library/designLibraryApi'
import type { SceneBackdrop, SceneFiles } from '../scene/look'
import type { ShopCeiling, ShopFloor, ShopUnit, ShopWall, UnitTypeOption } from '../siteDesignsApi'

// The customer's 3D link (task D.9). Same shapes as Application/Design/SharedDesignContracts.cs. No sign-in: the key in
// the address is the only check, and the server sends only what this design uses, without prices.

export interface SharedDesign extends ShopCeiling, ShopFloor {
  companyName: string
  /** The company logo as a data address. */
  logo: string | null
  partyName: string
  showroom: string | null
  floorName: string
  number: string
  revision: string
  validTill: string
  themeId: number | null
  floorColourId: number | null
  ceilingColourId: number | null
  wallColourId: number | null
  wallThicknessMm: number
  walls: ShopWall[]
  freeUnits: ShopUnit[]
  unitTypes: UnitTypeOption[]
  colours: PaletteColour[]
  themes: DesignTheme[]
  backdrops: SceneBackdrop[]
  props: DesignProp[]
  eyeHeightMm: number
}

const base = (token: string) => `/api/public/designs/${encodeURIComponent(token)}`

export const sharedDesignKey = (token: string) => ['shared-design', token] as const

/** Rejects with an ApiError whose message is the one to show (expired, replaced or not valid). */
export const getSharedDesign = (token: string, signal?: AbortSignal) => apiFetch<SharedDesign>(base(token), { signal })

/** The scene loads pictures and models through the link, and marks Reference backdrops. */
export const sharedFiles = (token: string): SceneFiles => ({
  backdrop: (b) => `${base(token)}/backdrops/${b.id}/image?v=${b.version}`,
  model: (p) => `${base(token)}/props/${p.id}/model?v=${p.version}`,
  markReferences: true,
})
