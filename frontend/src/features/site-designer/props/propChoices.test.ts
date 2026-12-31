import { describe, expect, it } from 'vitest'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { setLengthUnit } from '../../../shared/length/lengthUnit'
import { propChoices, propName } from './props'

const prop = (id: number, productName: string, propTypeId: number, heightMm: number, isActive = true) =>
  ({ id, productName, variantLabel: `${heightMm / 10} cm`, propTypeId, heightMm, isActive }) as DesignProp
const types = [{ id: 1, name: 'Necklace' }, { id: 2, name: 'Earring' }]

describe('propChoices (task F.20)', () => {
  it('lists the props that fit by type first and the too-tall ones last, lowest first', () => {
    const c = propChoices({ clear: 392 }, [
      prop(1, 'Jumana', 1, 480), prop(2, 'World Cup', 1, 360), prop(3, 'Stud', 2, 120),
      prop(4, 'Odd', 9, 100), prop(5, 'Tower', 1, 600), prop(6, 'Old', 2, 100, false),
    ], types)
    expect(c.groups.map((g) => [g.name, g.props.map((x) => x.id)])).toEqual([['Necklace', [2]], ['Earring', [3]], ['Other', [4]]])
    expect(c.tooTall.map((x) => x.id)).toEqual([1, 5])
  })
})

it('a size that only says the height reads in the chosen unit; any other size keeps its name', () => {
  const named = (variantLabel: string, heightMm: number) => propName({ productName: 'Bust', variantLabel, heightMm })
  expect(['H 22.8 cm', '22.8', '228 mm'].map((label) => named(label, 228))).toEqual(Array(3).fill('Bust · H 228 mm'))
  expect([named('Small', 228), named('100 mm', 10)]).toEqual(['Bust · Small', 'Bust · 100 mm']) // the second is a width
  setLengthUnit('cm')
  expect(named('228 mm', 228)).toBe('Bust · H 22.8 cm')
  setLengthUnit('mm')
})
