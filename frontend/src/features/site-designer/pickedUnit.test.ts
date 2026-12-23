import { describe, expect, it } from 'vitest'
import { followUnit, pickUnit } from './pickedUnit'
import type { SiteDesignValues } from './siteDesignSchema'

// A unit is "code" or "code#id"; the first list is wall 1, the second the floor.
const units = (list: string[]) => list.map((t) => ({ code: t.split('#')[0]!, id: Number(t.split('#')[1]) || null, name: 'Shelf' }))
const design = (wall: string[], free: string[] = []) => ({ walls: [{ name: 'Back', units: units(wall) }], freeUnits: units(free) }) as unknown as SiteDesignValues
const at = (k: number) => `walls.0.units.${k}` as const
const after = (from: string[], k: number, to: string[]) => followUnit(design(to), pickUnit(design(from), at(k)))?.path ?? null

describe('the picked unit after a change (task F.41)', () => {
  it.each([
    ['nothing changed', ['A1', 'A2'], 1, ['A1', 'A2'], at(1)],
    ['one before it removed', ['A1', 'A2', 'A3'], 1, ['A2', 'A3'], at(0)],
    ['itself removed', ['A1', 'A2', 'A3'], 1, ['A1', 'A3'], null],
    ['the last one, itself removed', ['A1'], 0, [], null],
    ['a copy put before it', ['A1', 'A2'], 1, ['A1', 'A3', 'A2'], at(2)],
    ['moved to another place', ['A1', 'A2'], 0, ['A2', 'A1'], at(1)],
    ['renamed', ['A1', 'A2'], 0, ['B7', 'A2'], at(0)],
    ['renamed to a code in use', ['A1', 'A2'], 0, ['A2', 'A2'], at(0)],
    ['renamed away from a shared code', ['A1', 'A1'], 1, ['A1', 'B7'], at(1)],
    ['no codes, itself removed: not the next one', ['', '', ''], 1, ['', ''], null],
    ['shared code, itself removed: not its twin', ['A1', 'A1'], 0, ['A1'], null],
    ['no codes but saved: told apart by their ids', ['#1', '#2', '#3'], 2, ['#1', '#3'], at(1)],
    ['no codes but saved, itself removed', ['#1', '#2', '#3'], 1, ['#1', '#3'], null],
    ['saved: new units get their ids', ['A1', ''], 1, ['A1#1', '#2'], at(1)],
  ] as [string, string[], number, string[], string | null][])('%s', (_, from, k, to, want) => expect(after(from, k, to)).toBe(want))

  it('one added first, then itself removed: it does not look renamed', () => {
    const added = followUnit(design(['A1', 'A2'], ['C1']), pickUnit(design(['A1', 'A2']), at(1)))!
    expect(followUnit(design(['A1'], ['C1']), added)).toBeNull()
  })
})

it("someone else's version with another saved unit in its place: nothing is picked", () => {
  expect(after(['A1#1', 'A2#2'], 1, ['A1#1', 'Z9#9'])).toBeNull()
})
