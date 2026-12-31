import { expect, it } from 'vitest'
import { wall } from './counter/testUnit'
import { siteDesignSchema, toInput, toValues } from './siteDesignSchema'
import type { ShopDesign, ShopUnit } from './siteDesignsApi'

// The form's check drops every field it does not know, without a word: each new field of the server must come through reading AND saving.
it('nothing the server sends is lost on the way through the form', () => {
  const at = { x: 10, z: -20, turn: 45, raiseMm: 50 }
  const { onWall: _, ...plain } = wall()
  const unit = {
    ...plain, id: 5, code: 'A', shelfHeights: [400], fromFloorMm: 900, nichesAcross: 2, nichesDown: 2, topSpotlight: true, mirrorBack: true, pillarColourId: 3, boardColourId: 4,
    nicheMerges: [{ row: 0, column: 0, rows: 1, columns: 2 }],
    shelfLooks: [{ shelf: 1, backPanel: 'Arch', backColourId: 4, backdropId: 6, lit: false, depthMm: 300 }],
    bases: [{ id: 1, baseTypeId: 5, shape: 'Rectangle', widthMm: 300, depthMm: 200, heightMm: 40, tiers: 1, stepMm: 40, shelf: 1, onBase: 0, fromLeftMm: 100, fromFrontMm: 30, turnDegrees: 15, raiseMm: 50, colourId: 7, printBackdropId: null, printOn: 'None', rate: 9 }],
    trays: [{ id: 2, trayTypeId: 6, padType: 'RingSlot', widthMm: 250, depthMm: 180, heightMm: 30, rows: 2, columns: 5, count: 1, standing: false, shelf: 0, onBase: 0, fromLeftMm: null, fromFrontMm: null, colourId: null, padColourId: null, rate: 1, positions: [at] }],
    placements: [{ id: 3, propId: 1, shelf: 1, board: 0, quantity: 1, marginLeftMm: 20, marginRightMm: 30, gapMm: 40, bodyColourId: 1, metalColourId: 2, onBase: 0, positions: [at] }],
  } as unknown as ShopUnit
  const design = { floorName: 'Bridal wall', walls: [], freeUnits: [unit], assignedToId: 2, themeId: null } as unknown as ShopDesign
  const read = toValues(design, null)
  const saved = toInput(siteDesignSchema.parse(read), { customerId: 7, leadId: null }, 1, true).freeUnits[0]!
  expect(saved).toMatchObject(unit)
})
