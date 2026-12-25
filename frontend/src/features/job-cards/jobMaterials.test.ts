import { describe, expect, it } from 'vitest'
import { checkMoveRows, type MoveChoice } from './jobMaterialsRules'

const choices: MoveChoice[] = [
  { id: 1, label: 'MDF', unit: 'Nos', available: 4 },
  { id: 2, label: 'FOAM', unit: 'Nos', available: 2 },
]

describe('checkMoveRows', () => {
  it('accepts good rows', () => {
    expect(checkMoveRows([{ materialId: '1', quantity: '4' }, { materialId: '2', quantity: '1.005' }], 'return', choices)).toEqual({})
  })

  it('needs a material once, a quantity above 0 and at most three decimals', () => {
    const e = checkMoveRows([{ materialId: '', quantity: '0' }, { materialId: '1', quantity: '1.0005' }, { materialId: '1', quantity: '1' }], 'issue', choices)
    expect(e['row.0.material']).toBe('Choose the material.')
    expect(e['row.0.quantity']).toBe('Enter a quantity above 0.')
    expect(e['row.1.quantity']).toBe('Use at most three decimals.')
    expect(e['row.2.material']).toBe('Each material only once.')
  })

  it('never returns more than is on the job; an issue over stock only when negative stock is allowed', () => {
    expect(checkMoveRows([{ materialId: '1', quantity: '5' }], 'return', choices, true)['row.0.quantity']).toBe('Only 4 on this job.')
    expect(checkMoveRows([{ materialId: '1', quantity: '5' }], 'issue', choices)['row.0.quantity']).toBe('Only 4 in stock.')
    expect(checkMoveRows([{ materialId: '1', quantity: '5' }], 'issue', choices, true)).toEqual({})
  })
})
