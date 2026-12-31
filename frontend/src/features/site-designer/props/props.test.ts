import { describe, expect, it } from 'vitest'
import { unitParts, type SceneUnitShape } from '../scene/geometry'
import { arrange, boxOf, oneRow, countProps, placeOf, placeProps, shiftPieces, evenRows, fitWarnings, levelAt, levelsOf, maxFit, movePiece, piecesOf, removePiece, riseAt, suggestedCount, swapPiece, swapRow, withoutPiece, type Placement } from './props'

const showcase: SceneUnitShape = {
  widthMm: 1200, heightMm: 2100, depthMm: 600, baseHeightMm: 900, glassHeightMm: 900, shelfHeights: [450],
  boardCount: 0, boardLengthMm: null, boardWidthMm: null,
}
const bust = { lengthMm: 200, widthMm: 120, heightMm: 300 }
const place = (over: Partial<Placement>): Placement => ({
  id: null, propId: 1, shelf: 0, board: 0, quantity: 1, positions: null, bodyColourId: null, metalColourId: null, ...over,
})

describe('props on units', () => {
  it('finds the deck and shelves with their free height', () => {
    const [deck, shelf] = levelsOf(showcase, 'Front')
    expect(deck).toMatchObject({ label: 'Deck', x0: -582, x1: 582, z0: -282, z1: 294, y: 902, clear: 442 })
    expect(shelf).toMatchObject({ label: 'Shelf 1', x0: -580, x1: 580, z0: -262, z1: 280, y: 1356, clear: 444 })
  })

  it('puts boards on a counter as levels of their own, lying on the deck', () => {
    const counter = { ...showcase, glassHeightMm: 300, shelfHeights: [], boardCount: 2, boardLengthMm: 500, boardWidthMm: 400 }
    const levels = levelsOf(counter, 'Box')
    expect(levels.map((l) => l.label)).toEqual(['Deck', 'Board 1', 'Board 2'])
    expect(levels[1]).toMatchObject({ x0: expect.closeTo(-531.3, 1), x1: expect.closeTo(-31.3, 1), z0: -200, z1: 200, y: 922, clear: 278 })
  })

  it('puts one row on each step of a stepped deck, and props on a tilted deck rise to the back (task D.15, as DesignLayoutTests)', () => {
    const stepped = levelsOf({ ...showcase, deckStyle: 'Stepped', deckSteps: 3, deckRiseMm: 120 }, 'Front')[0]!
    expect(stepped.clear).toBe(442 - 120)
    expect(arrange(stepped, bust, 6).map((p) => riseAt(stepped, p.z))).toEqual([40, 40, 80, 80, 120, 120])
    expect(maxFit(stepped, bust)).toBe(3 * 5)
    const tilted = levelsOf({ ...showcase, deckStyle: 'Tilted', deckRiseMm: 120 }, 'Front')[0]!
    expect([riseAt(tilted, 294), riseAt(tilted, 6), riseAt(tilted, -282)]).toEqual([0, 60, 120])
    // drawn as three risers, or one tilted tray with a riser under its back
    expect(unitParts({ ...showcase, deckStyle: 'Stepped', deckSteps: 3, deckRiseMm: 120 }, 'Front').filter((p) => p.part === 'deck')).toHaveLength(4)
    expect(unitParts({ ...showcase, deckStyle: 'Tilted', deckRiseMm: 120 }, 'Front').some((p) => p.part === 'deck' && (p.tiltX ?? 0) > 0)).toBe(true)
    // a hexagon's deck stays flat
    expect(levelsOf({ ...showcase, topShape: 'Hexagon', deckStyle: 'Tilted', deckRiseMm: 120 }, 'Front')[0]!.slope).toBeNull()
  })

  it('counts what fits and suggests the default or the most that fit', () => {
    const shelf = levelsOf(showcase, 'Front')[1]!
    expect(maxFit(shelf, bust)).toBe(20)
    expect(maxFit(shelf, { ...bust, heightMm: 500 })).toBe(0)
    expect(suggestedCount(shelf, { ...bust, defaultPerUnit: 12 })).toBe(12)
    // No default: one tidy row, half a piece apart, not the shelf packed solid.
    const row = suggestedCount(shelf, { ...bust, defaultPerUnit: null })
    expect(row).toBe(oneRow(shelf, bust))
    expect(row).toBeGreaterThan(1)
    expect(row).toBeLessThan(maxFit(shelf, bust) / 4 + 1)
    expect(new Set(arrange(shelf, bust, row).map((q) => q.z)).size).toBe(1)
    expect(oneRow(shelf, { ...bust, heightMm: 500 })).toBe(0)
    // Task F.16: never more than fit; a level taken by trays (only a 450 mm gap left) counts the gap; no room = 0.
    expect(suggestedCount(shelf, { ...bust, defaultPerUnit: 500 })).toBe(maxFit(shelf, bust))
    const gap = { ...shelf, x0: shelf.x1 - 450 }
    expect(suggestedCount(gap, { ...bust, defaultPerUnit: 24 })).toBe(maxFit(gap, bust))
    expect(suggestedCount(gap, { ...bust, defaultPerUnit: null })).toBe(1)
    expect(suggestedCount({ ...shelf, x0: shelf.x1 - 100 }, { ...bust, defaultPerUnit: 24 })).toBe(0)
    expect(suggestedCount(shelf, { ...bust, heightMm: 500, defaultPerUnit: null })).toBe(0)
  })

  it('swapping a row for a bigger prop lowers the count to what fits (task F.49)', () => {
    const [deck, shelf] = levelsOf(showcase, 'Front') as [ReturnType<typeof levelsOf>[0], ReturnType<typeof levelsOf>[0]]
    const big = { id: 2, lengthMm: 300, widthMm: 300, heightMm: 300 }
    const p = place({ quantity: 10, bodyColourId: 4 })
    expect(swapRow(p, [deck, shelf], big)).toEqual({ ...p, propId: 2, quantity: 3 })
    expect(swapRow({ ...p, quantity: 2 }, [deck, shelf], big).quantity).toBe(2) // never raised
    expect(swapRow({ ...p, marginLeftMm: 500 }, [deck, shelf], big).quantity).toBe(2) // between its margins
    expect(swapRow(p, [deck, shelf], { ...big, heightMm: 900 })).toEqual({ ...p, propId: 2 }) // no room at all: the guard says why
    // Placed by hand: kept where the new ones stand clear, else spread evenly.
    const hand = (...xs: number[]) => place({ quantity: xs.length, positions: xs.map((x) => ({ x, z: 0 })) })
    expect(swapRow(hand(-300, 300), [deck, shelf], big).positions).toEqual([{ x: -300, z: 0 }, { x: 300, z: 0 }])
    expect(swapRow(hand(-300, 0, 300), [deck, shelf], big).positions).toHaveLength(3) // side by side
    expect(swapRow(hand(-150, -50, 50, 150), [deck, shelf], big)).toMatchObject({ positions: null, quantity: 3 })
    // Something else stands on the right half: spread over what is free (roomOn's margins).
    expect(swapRow(hand(-500, -380, -260), [deck, shelf], big, { marginLeftMm: 0, marginRightMm: 500 })).toMatchObject({ positions: null, quantity: 2, marginRightMm: 500 })
    expect(swapRow(hand(-150, -50), [deck, shelf], big, { marginLeftMm: 1164, marginRightMm: 0 })).toEqual({ ...hand(-150, -50), propId: 2 }) // nothing free beside: as it was, no hidden margins
    expect(swapRow(hand(-500, 0), [deck, shelf], big)).toMatchObject({ positions: null, quantity: 2 }) // would stand off the deck
  })

  it('spreads pieces evenly, front row first', () => {
    const shelf = levelsOf(showcase, 'Front')[1]!
    const pieces = arrange(shelf, bust, 7)
    expect(pieces).toHaveLength(7)
    expect(pieces.filter((p) => p.z === pieces[0]!.z)).toHaveLength(4)
    expect(pieces[0]!.z).toBeGreaterThan(pieces[6]!.z)
    expect(pieces.slice(0, 4).map((p) => p.x)).toEqual([-435, -145, 145, 435])
  })

  it('warns when props do not fit or their level is gone', () => {
    const levels = levelsOf(showcase, 'Front')
    expect(fitWarnings(place({ shelf: 1, quantity: 20 }), levels, bust)).toEqual([])
    expect(fitWarnings(place({ shelf: 1, quantity: 72 }), levels, bust)).toEqual(['Does not fit: 72 on Shelf 1, room for 20.'])
    expect(fitWarnings(place({ shelf: 1 }), levels, { ...bust, heightMm: 500 })).toEqual(['Too tall for Shelf 1: 500 mm, room for 444 mm.'])
    expect(fitWarnings(place({ shelf: 2 }), levels, bust)).toEqual(['Shelf 2 is not on this unit any more: move or remove these props.'])
    expect(fitWarnings(place({ positions: [{ x: 570, z: 0 }] }), levels, bust)).toEqual(['Some props stand off Deck.'])
    expect(piecesOf(place({ shelf: 2, quantity: 3 }), levels, bust)).toEqual([])
  })

  it('counts pieces by prop and colours, and takes single pieces out', () => {
    const rows = countProps([place({ quantity: 72 }), place({ quantity: 3, bodyColourId: 5 }), place({ quantity: 8 }), place({ propId: 2, quantity: 1 })])
    expect(rows.map((r) => [r.propId, r.bodyColourId, r.count])).toEqual([[1, null, 80], [1, 5, 3], [2, null, 1]])
    const p = place({ quantity: 3 })
    const pieces = [{ x: 1, z: 0 }, { x: 2, z: 0 }, { x: 3, z: 0 }]
    expect(withoutPiece(p, pieces, 1)).toMatchObject({ quantity: 2, positions: [{ x: 1, z: 0 }, { x: 3, z: 0 }] })
    expect(withoutPiece(place({ quantity: 1 }), pieces.slice(0, 1), 0)).toBeNull()
  })
})

describe('single pieces', () => {
  const levels = levelsOf(showcase, 'Front')
  const props = [{ id: 1, ...bust }, { id: 2, ...bust, heightMm: 230 }]
  const list = [place({ shelf: 1, quantity: 3 })]

  it('moves a piece along its level, keeping the others', () => {
    const moved = movePiece(list, levels, props, { placement: 0, piece: 1 }, levels[1]!, 60)
    expect(moved).toHaveLength(1)
    expect(moved[0]!.positions!.map((p) => p.x)).toEqual([-387, 60, 387])
  })

  it('moves a piece to another level as its own group, or into the same prop there', () => {
    const moved = movePiece(list, levels, props, { placement: 0, piece: 0 }, levels[0]!, 100)
    expect(moved.map((p) => [p.shelf, p.quantity, p.positions?.length])).toEqual([[1, 2, 2], [0, 1, 1]])
    expect(moved[1]!.positions![0]).toEqual({ x: 100, z: 234 })
    const back = movePiece(moved, levels, props, { placement: 1, piece: 0 }, levels[1]!, 0)
    expect(back.map((p) => [p.shelf, p.quantity])).toEqual([[1, 3]])
  })

  it('swaps or removes one piece', () => {
    const swapped = swapPiece(list, levels, props, { placement: 0, piece: 2 }, 2)
    expect(swapped.map((p) => [p.propId, p.quantity])).toEqual([[1, 2], [2, 1]])
    expect(swapPiece([place({ quantity: 1 })], levels, props, { placement: 0, piece: 0 }, 2)).toMatchObject([{ propId: 2, quantity: 1 }])
    expect(removePiece(list, levels, props, { placement: 0, piece: 0 })).toMatchObject([{ quantity: 2 }])
    expect(removePiece([place({ quantity: 1 })], levels, props, { placement: 0, piece: 0 })).toEqual([])
  })

  it('finds the level a piece is dropped on', () => {
    expect(levelAt(levels, 1500, levels[0]!).label).toBe('Shelf 1')
    expect(levelAt(levels, 1000, levels[1]!).label).toBe('Deck')
  })
})

describe('L-shaped counters (task D.17)', () => {
  const ell: SceneUnitShape = {
    widthMm: 2400, heightMm: 1200, depthMm: 1500, baseHeightMm: 900, glassHeightMm: 300, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null,
    topShape: 'LShape', arm1DepthMm: 600, arm2DepthMm: 600, cornerSide: 'Left',
  }
  const prop = { lengthMm: 200, widthMm: 150, heightMm: 100 }

  it('gives the deck both arms', () => {
    const deck = levelsOf(ell, 'Box')[0]!
    expect([deck.x0, deck.x1, deck.z0, deck.z1]).toEqual([-1194, 1194, 156, 744])
    expect(deck.arm2).toEqual({ x0: -1194, x1: -606, z0: -744, z1: 156, facing: -1 })
    expect(levelsOf({ ...ell, cornerSide: 'Right' }, 'Box')[0]!.arm2).toEqual({ x0: 606, x1: 1194, z0: -744, z1: 156, facing: 1 })
  })

  it('fills both arms, shared by how many fit in each, as the server does (DesignLayoutTests)', () => {
    const deck = levelsOf(ell, 'Box')[0]!
    expect(maxFit(deck, prop)).toBe(33 + 12)
    const pieces = arrange(deck, prop, 10)
    expect(pieces).toHaveLength(10)
    expect(pieces.filter((q) => q.z >= deck.z0)).toHaveLength(7)
    expect(pieces.slice(7)).toEqual([{ x: -900, z: -594 }, { x: -900, z: -294 }, { x: -900, z: 6 }])
    expect(fitWarnings({ id: null, propId: 1, shelf: 0, board: 0, quantity: 10, positions: pieces, bodyColourId: null, metalColourId: null }, [deck], prop)).toEqual([])
  })
})

describe('Dikko board rows (task E.7, as DesignLayoutTests)', () => {
  const dikko: SceneUnitShape = {
    widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, glassHeightMm: 1200, shelfHeights: evenRows(3, 150, 350),
    boardCount: 0, boardLengthMm: null, boardWidthMm: null, railGapMm: 50,
  }
  const neck = { lengthMm: 100, widthMm: 100, heightMm: 300 }

  it('turns the shelf heights into rows that hang on the rails, with no shelf drawn', () => {
    const rows = levelsOf(dikko, 'Front').filter((l) => l.hang)
    expect(rows.map((l) => [l.label, l.y, l.clear])).toEqual([['Row 1', 900, 350], ['Row 2', 1250, 350], ['Row 3', 1600, 350]])
    expect(unitParts(dikko, 'Front').filter((p) => p.part === 'shelf')).toEqual([])
    expect(levelsOf({ ...dikko, railGapMm: 0 }, 'Front')[1]!.label).toBe('Shelf 1') // no rails: shelves as before
  })

  it('lays 4 necks on each of 3 rows evenly against the back: 12 in the count', () => {
    const levels = levelsOf(dikko, 'Front')
    const list = [1, 2, 3].map((shelf) => place({ shelf, quantity: 4 }))
    expect(piecesOf(list[0]!, levels, neck)).toEqual([-545, -182, 182, 545].map((x) => ({ x, z: -216 })))
    expect(countProps(list)[0]!.count).toBe(12)
    expect(list.flatMap((p) => fitWarnings(p, levels, neck))).toEqual([])
  })

  it('moves the props when a gap or a margin is typed', () => {
    const row = levelsOf(dikko, 'Front')[1]!
    expect(arrange(row, neck, 4, { gapMm: 20 }).map((q) => q.x)).toEqual([-180, -60, 60, 180])
    expect(arrange(row, neck, 4, { marginLeftMm: 50, marginRightMm: 50 }).map((q) => q.x)).toEqual([-627, -209, 209, 627])
    expect(maxFit(row, neck, { gapMm: 20 })).toBe(12)
    expect(fitWarnings(place({ shelf: 1, quantity: 13, gapMm: 20 }), levelsOf(dikko, 'Front'), neck)).toEqual(['Does not fit: 13 on Row 1, room for 12.'])
  })

  it('uses the same spacing on a shelf and a deck', () => {
    const [deck] = levelsOf(showcase, 'Front')
    expect(arrange(deck!, bust, 2, { marginLeftMm: 0, marginRightMm: 0 }).map((q) => q.x)).toEqual([-482, 482])
  })

  it('places props Left, Centre or Right and nudges them (task F.14)', () => {
    const riser = { shelf: 0, board: 0, onBase: 1, label: 'Base 1', x0: -400, x1: 0, z0: -150, z1: 150, y: 950, clear: 500 }
    const pieces = arrange(riser, bust, 1)
    const centred = placeProps(riser, pieces, bust, 'Centre')!
    expect(centred).toEqual([{ x: -200, z: 0 }])
    expect(placeOf(riser, boxOf(centred, 200, 120), false)).toBe('Centre')
    expect(placeProps(riser, centred, bust, 'Left')).toEqual([{ x: -300, z: 0 }])
    expect(placeProps(riser, centred, bust, 'Right')).toEqual([{ x: -100, z: 0 }])
    expect(placeProps(riser, centred, bust, 'Spread')).toBeNull()
    const moved = shiftPieces(centred, 10, -10)
    expect(moved).toEqual([{ x: -190, z: -10 }])
    expect(placeOf(riser, boxOf(moved, 200, 120), false)).toBeNull() // moved by hand
    expect(fitWarnings(place({ onBase: 1, positions: shiftPieces(centred, 110, 0) }), [riser], bust)).toEqual(['Some props stand off Base 1.'])
  })
})

describe('levels with their own depth and standing panel (task K.2, as DesignLayoutTests)', () => {
  const unit: SceneUnitShape = {
    ...showcase, widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, glassHeightMm: 0, shelfHeights: [400, 800],
    shelfLooks: [
      { shelf: 1, backPanel: 'None', backColourId: null, backdropId: null, lit: null, depthMm: 400 },
      { shelf: 2, backPanel: 'Arch', backColourId: null, backdropId: null, lit: null, depthMm: null },
    ],
  }

  it('gives props the room the server gives them', () => {
    expect(levelsOf(unit, 'Front').map((l) => [l.shelf, l.z0, l.z1])).toEqual([[0, -282, 300], [1, -262, 138], [2, -232, 280]])
    // The glass in front takes its own thickness from the deck only.
    expect(levelsOf({ ...unit, glassHeightMm: 1300 }, 'Front').map((l) => [l.shelf, l.z0, l.z1])).toEqual([[0, -282, 294], [1, -262, 138], [2, -232, 280]])
  })

  it('draws the shallower shelf as deep as it is, from the back', () => {
    const [low, high] = unitParts(unit, 'Front').filter((p) => p.part === 'shelf')
    const back = (p: typeof low) => p!.position[2] - p!.size[2] / 2
    expect(low!.size[2]).toBeCloseTo(high!.size[2] - 0.142)
    expect(back(low)).toBeCloseTo(back(high))
  })
})
