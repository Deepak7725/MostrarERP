import { beforeEach, expect, it, vi } from 'vitest'
import type { Library } from '../scene/look'
import { forgetOne, freshKept, keepOne, MOST, readKept, type Kept } from './kept'
import { baseType, trayType } from './testUnit'

const one = (at: string, row = false) => ({ at, row, things: { bases: [], trays: [], placements: [] }, look: { shelf: 0, backPanel: 'None', backColourId: null, backdropId: null, lit: null, depthMm: null } }) as Kept
beforeEach(() => localStorage.clear())

it('starts from what the device holds now, so another tab loses nothing', () => {
  keepOne(2, one('a'))
  keepOne(2, one('b')) // the other tab
  expect(keepOne(2, one('c')).list.map((k) => k.at)).toEqual(['c', 'b', 'a'])
  expect(forgetOne(2, 'a').map((k) => k.at)).toEqual(['c', 'b'])
  expect(readKept(3)).toEqual([])
})

it('a full list refuses the next one and keeps the oldest; rows are counted on their own', () => {
  for (let i = 0; i < MOST; i++) keepOne(2, one(`k${i}`))
  expect(keepOne(2, one('more')).why).toMatch(/Forget one first/)
  expect(readKept(2)).toHaveLength(MOST)
  expect(readKept(2).at(-1)!.at).toBe('k0')
  expect(keepOne(2, one('row', true)).why).toBeUndefined()
})

it('a device without room says so and changes nothing', () => {
  keepOne(2, one('a'))
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  expect(keepOne(2, one('b'))).toMatchObject({ list: [{ at: 'a' }], why: 'This device has no room for it.' })
  full.mockRestore()
})

it('a base or tray that is switched off is not put back', () => {
  const library = (on: boolean) => ({ colours: [], backdrops: [], props: [], themes: [], baseTypes: [{ ...baseType, isActive: on }], trayTypes: [{ ...trayType, isActive: on }] }) as unknown as Library
  const withBase = { ...one('a'), things: { bases: [{ baseTypeId: baseType.id }], trays: [], placements: [] } } as unknown as Kept
  const withTray = { ...one('a'), things: { bases: [], trays: [{ trayTypeId: trayType.id }], placements: [] } } as unknown as Kept
  for (const k of [withBase, withTray]) {
    expect(freshKept(k, library(true))).not.toBeNull()
    expect(freshKept(k, library(false))).toBeNull()
  }
})
