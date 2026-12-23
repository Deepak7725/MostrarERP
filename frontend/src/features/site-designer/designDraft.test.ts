import { beforeEach, describe, expect, it } from 'vitest'
import { draftKey, dropDraft, keepDraft, newKey, ownKey, readDraft, withKnownIds } from './designDraft'
import type { ShopDesign, ShopDesignInput } from './siteDesignsApi'
import type { SiteDesignValues } from './siteDesignSchema'

const values = { floorName: 'Ground', walls: [], freeUnits: [] } as unknown as SiteDesignValues

describe('the copy of unsaved work', () => {
  beforeEach(() => localStorage.clear())

  it('belongs to one person and one design, or one new design per customer or lead', () => {
    const lead = { customerId: null, leadId: 4 }
    expect(new Set([draftKey(1, 9, lead), draftKey(2, 9, lead), draftKey(1, null, lead), draftKey(1, null, { customerId: 4, leadId: null })]).size).toBe(4)
  })

  it('comes back as kept, and is gone once dropped', () => {
    const draft = { at: '2026-12-23T05:12:00.000Z', version: 3, values }
    expect(keepDraft('k', draft)).toBe(true)
    expect(readDraft('k')).toEqual({ ...draft, key: 'k' })
    dropDraft('k')
    expect(readDraft('k')).toBeNull()
  })

  it('is one per tab: the newest is offered first and dropping it leaves the other (task F.33)', () => {
    const [mine, theirs] = [ownKey('d.9', newKey()), ownKey('d.9', newKey())]
    keepDraft(mine, { at: '2026-12-23T05:12:00.000Z', version: 3, values })
    keepDraft(theirs, { at: '2026-12-23T05:13:00.000Z', version: 3, values })
    keepDraft(ownKey('d.91', 'x'), { at: '2026-12-23T09:00:00.000Z', version: 3, values }) // another design
    expect(readDraft('d.9')!.key).toBe(theirs)
    dropDraft(theirs)
    expect(readDraft('d.9')!.key).toBe(mine)
  })

  it('makes keys the API can read', () => {
    expect(newKey()).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    expect(newKey()).not.toBe(newKey())
  })

  it('ignores a broken copy', () => {
    localStorage.setItem('k', '{not json')
    expect(readDraft('k')).toBeNull()
    localStorage.setItem('k', '{"at":"x","values":{}}')
    expect(readDraft('k')).toBeNull()
  })
})

describe('withKnownIds', () => {
  const unit = (id: number | null, trays: (number | null)[]) => ({ id, trays: trays.map((t) => ({ id: t })), placements: [], bases: [] })
  const design = (walls: unknown[], freeUnits: unknown[]) => ({ walls, freeUnits })
  const saved = design([{ id: 1, openings: [{ id: 5 }], units: [unit(10, [20])] }], [unit(11, [21])]) as unknown as ShopDesign

  it('keeps ids the server has, also for a unit moved to another wall', () => {
    const input = design([{ id: 1, openings: [{ id: 5 }], units: [] }, { id: null, openings: [], units: [unit(10, [20])] }], [unit(11, [21])])
    expect(withKnownIds(input as unknown as ShopDesignInput, saved)).toEqual(input)
  })

  it('sends rows the server does not have as new, also a tray copied to another unit', () => {
    const input = design([{ id: 2, openings: [{ id: 5 }], units: [unit(99, [20])] }], [unit(null, [21])])
    expect(withKnownIds(input as unknown as ShopDesignInput, saved)).toEqual(design([{ id: null, openings: [{ id: null }], units: [unit(null, [null])] }], [unit(null, [null])]))
    expect(withKnownIds(input as unknown as ShopDesignInput, null).walls[0]!.id).toBeNull()
  })

  it('sends a second row with the same id as new, so a save never writes one over the other (review of F.37)', () => {
    const input = design([{ id: 1, openings: [], units: [unit(10, [20, 20])] }], [])
    expect(withKnownIds(input as unknown as ShopDesignInput, saved).walls[0]!.units[0]!.trays!.map((t) => t.id)).toEqual([20, null])
  })
})
