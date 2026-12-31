import { apiFetch, apiUrl } from '../../../shared/api/http'
import type { DesignProp, DesignTheme, PaletteColour } from '../../design-library/designLibraryApi'
import type { SceneBackdrop, SceneFiles } from '../scene/look'
import type { ShopFloor, ShopUnit, ShopWall, UnitTypeOption } from '../siteDesignsApi'

// The customer's 3D link (task D.9). Same shapes as Application/Design/SharedDesignContracts.cs. No sign-in: the key in
// the address is the only check, and the server sends only what this design uses, without prices.

export interface SharedDesign extends ShopFloor {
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
  /** The company's phone as typed in Settings (task H.10); null or missing = no Call and WhatsApp buttons. */
  companyPhone?: string | null
  /** Task K.2: one counter, no shop round it. */
  isCounter?: boolean
  /** Task K.6: a shop joined from counters keeps their look. */
  counterLook?: boolean
}

const base = (token: string) => `/api/public/designs/${encodeURIComponent(token)}`

export const sharedDesignKey = (token: string) => ['shared-design', token] as const

/** Rejects with an ApiError whose message is the one to show (expired, replaced or not valid). */
export const getSharedDesign = (token: string, signal?: AbortSignal) => apiFetch<SharedDesign>(base(token), { signal })

/** The scene loads pictures and models through the link. */
export const sharedFiles = (token: string): SceneFiles => ({
  backdrop: (b) => apiUrl(`${base(token)}/backdrops/${b.id}/image?v=${b.version}`),
  model: (p) => apiUrl(`${base(token)}/props/${p.id}/model?v=${p.version}`),
})

/** The customer's design sheet PDF: the same link as in the message, it opens and closes with this page. */
export const sharedSheetUrl = (token: string) => apiUrl(`${base(token)}/sheet`)
