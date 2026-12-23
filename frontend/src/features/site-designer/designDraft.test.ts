import { beforeEach, describe, expect, it } from 'vitest'
import { draftKey, dropDraft, keepDraft, readDraft, withKnownIds } from './designDraft'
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
    expect(readDraft('k')).toEqual(draft)
    dropDraft('k', '2026-12-23T05:00:00.000Z') // another tab's copy stays
    dropDraft('k', null)
    expect(readDraft('k')).toEqual(draft)
    dropDraft('k', draft.at)
    expect(readDraft('k')).toBeNull()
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
})
