import { expect, it } from 'vitest'
import type { Library } from '../scene/look'
import { contrast, newPropColour } from './newPropColour'

// Task F.40: the default palette's prop colours and the default theme (prop body = back panel = Navy velvet).
const colour = (id: number, material: string, hex: string, more = {}) => ({ id, name: `${id}`, material, hex, usedFor: ['Prop', 'Backdrop', 'Board'], isActive: true, ...more })
const colours = [
  colour(1, 'Velvet', '#1F2A44'), colour(2, 'Velvet', '#6B1E2E'), colour(3, 'Velvet', '#1E4D3A'), colour(4, 'Velvet', '#1A1A1A'), colour(5, 'Velvet', '#D8C3A5'), colour(6, 'Suede', '#EFE6D2'),
  colour(7, 'Metal', '#D4B36A'), colour(8, 'Acrylic', '#FFFFFF'), colour(9, 'Velvet', '#FFFFFF', { isActive: false }), colour(10, 'Velvet', '#FFFFFF', { usedFor: ['Board'] }),
]
const theme = (PropBody: number, BackPanel: number, Board: number, backdropId: number | null = null) => ({ id: 1, picks: { PropBody, BackPanel, Board }, backdropId })
const library = (t: object, only = colours) => ({ colours: only, themes: [t], backdrops: [{ id: 3 }] }) as unknown as Library
const unit = { boardColourId: null, backdropId: null, mirrorBack: false }
const deck = { board: 0 }

it('navy props on a navy back start in beige velvet; props that can be seen keep the theme', () => {
  expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21)
  expect(newPropColour(library(theme(1, 1, 5)), 1, unit, 'Front', deck)).toBe(5)
  expect(newPropColour(library(theme(5, 1, 5)), 1, unit, 'Front', deck)).toBeNull()
  expect(newPropColour(library(theme(1, 1, 5)), null, unit, 'Front', deck)).toBeNull() // no theme: plain colours stay plain
})

it('on a board it is the board that counts, with the unit\'s own board colour', () => {
  expect(newPropColour(library(theme(1, 1, 5)), 1, unit, 'Front', { board: 1 })).toBeNull()
  expect(newPropColour(library(theme(1, 1, 5)), 1, { ...unit, boardColourId: 4 }, 'Front', { board: 1 })).toBe(5)
})

it('another opaque material when the same one has nothing that shows; none at all = the theme', () => {
  expect(newPropColour(library(theme(1, 1, 5), colours.filter((c) => c.id !== 5)), 1, unit, 'Front', deck)).toBe(6)
  expect(newPropColour(library(theme(1, 1, 5), colours.filter((c) => c.id !== 5 && c.id !== 6)), 1, unit, 'Front', deck)).toBeNull()
})

it('leaves the theme in front of a picture or a mirror, but not on a board or a counter', () => {
  const pictured = library(theme(1, 1, 1, 3))
  expect(newPropColour(pictured, 1, unit, 'Front', deck)).toBeNull()
  expect(newPropColour(library(theme(1, 1, 1)), 1, { ...unit, mirrorBack: true }, 'Front', deck)).toBeNull()
  expect(newPropColour(pictured, 1, unit, 'Front', { board: 1 })).toBe(5)
  expect(newPropColour(pictured, 1, unit, 'Box', deck)).toBe(5)
})
