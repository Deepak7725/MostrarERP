import type { BaseType, DesignProp, TrayType } from '../../design-library/designLibraryApi'
import { newUnit } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'

// The same small library for the counter's tests: Mostrar's own wall showcase and counter, two props, a base and a tray.

const type = (more: Partial<UnitTypeOption>): UnitTypeOption => ({
  id: 1, name: 'Wall showcase', widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, glassHeightMm: 1200, shelfHeights: [400, 800], planColour: '#C9A227', isActive: true, glass: 'Front',
  shape: 'Flat', fromFloorMm: null, mirrorBack: false, litShelves: false, topSpotlight: false, drawerCount: 0, deckStyle: 'Flat', deckSteps: 3, deckRiseMm: 60, arm1DepthMm: 600, arm2DepthMm: 600,
  cornerSide: 'Left', railGapMm: 0, nichesAcross: 1, nichesDown: 1, ...more,
})
export const wallType = type({})
export const boardType = type({ id: 11, name: 'Dikko board', shelfHeights: [150, 500, 850], railGapMm: 50 })
export const nicheType = type({ id: 12, name: 'Niche', widthMm: 600, heightMm: 600, depthMm: 450, baseHeightMm: 0, glassHeightMm: 600, shelfHeights: [], fromFloorMm: 900 })
export const caseType = type({ id: 13, name: 'Niche counter', widthMm: 1200, heightMm: 1200, depthMm: 450, baseHeightMm: 0, glassHeightMm: 1200, shelfHeights: [], fromFloorMm: 900, nichesAcross: 2, nichesDown: 2 })
export const boxType = type({ id: 2, name: 'Counter', widthMm: 2000, heightMm: 1050, depthMm: 500, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: [], glass: 'Box' })

const prop = (id: number, productName: string, lengthMm: number, widthMm: number, heightMm: number) =>
  ({ id, productName, variantLabel: 'Std', productCode: `P${id}`, lengthMm, widthMm, heightMm, photoId: null, propTypeId: 1, isActive: true, defaultPerUnit: null }) as unknown as DesignProp
export const bust = prop(1, 'Bust', 200, 150, 380)
export const ring = prop(2, 'Ring stand', 40, 40, 60)
export const neck = prop(3, 'Neck', 120, 80, 160)
export const wallEnv = { glass: 'Front' as const, props: [bust, ring, neck] }
export const boxEnv = { glass: 'Box' as const, props: [bust, ring, neck] }
export const baseType = { id: 5, name: 'Low base', shape: 'Rectangle', widthMm: 600, depthMm: 300, heightMm: 40, tiers: 1, stepMm: 40, isSubBase: false, isActive: true, rate: 0 } as unknown as BaseType
export const trayType = { id: 6, name: 'Ring tray', padType: 'RingSlot', widthMm: 250, depthMm: 180, heightMm: 30, rows: 2, columns: 5, isActive: true, rate: 0 } as unknown as TrayType

/** An empty wall showcase with these shelves (mm over the base). */
export const wall = (...shelves: number[]) => ({ ...newUnit(wallType, '', { xMm: 0, yMm: 0 }), shelfHeights: shelves.join(', ') })
export const box = () => newUnit(boxType, '', { xMm: 0, yMm: 0 })
