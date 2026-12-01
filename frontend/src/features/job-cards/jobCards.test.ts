import { describe, expect, it } from 'vitest'
import type { Order } from '../orders/ordersApi'
import { componentsFromOrder, jobCardSchema, newComponent, toInput } from './jobCardSchema'

describe('job card form', () => {
  const valid = { title: 'Counter 1', targetDate: '2026-12-20', notes: '', components: [{ ...newComponent(), name: 'Main base', size: '86.4 × 40.4 × 1' }] }

  it('accepts a card with one component and sends blanks as null', () => {
    const parsed = jobCardSchema.parse(valid)
    expect(toInput(parsed)).toEqual({
      title: 'Counter 1',
      targetDate: '2026-12-20',
      notes: null,
      components: [{ name: 'Main base', size: '86.4 × 40.4 × 1', quantity: 1, material: null, finish: null, notes: null }],
    })
  })

  it('asks for a title, a component name and a whole quantity of 1 or more', () => {
    const bad = jobCardSchema.safeParse({ ...valid, title: ' ', components: [{ ...newComponent(), name: '', quantity: '0' }] })
    expect(bad.success).toBe(false)
    const messages = bad.error?.issues.map((i) => i.message)
    expect(messages).toContain('Enter a title, for example Counter 1, main showcase.')
    expect(messages).toContain('Enter the component name.')
    expect(messages).toContain('Enter a whole number of 1 or more.')
    expect(jobCardSchema.safeParse({ ...valid, components: [] }).success).toBe(false)
  })

  it('copies one component per ordered product, never fewer than 1 piece', () => {
    const order = { lines: [
      { description: 'Counter set', quantity: 0.4, finish: 'Matt', colour: 'Navy', variantLabel: 'Standard', lengthMm: 300, widthMm: 120, heightMm: 300 },
      { description: 'Ring block', quantity: 9, finish: null, colour: null, variantLabel: null, lengthMm: null, widthMm: null, heightMm: null },
    ] } as unknown as Order
    expect(componentsFromOrder(order, 'cm')).toEqual([
      { name: 'Counter set', size: '30 × 12 × 30 cm', quantity: '1', material: '', finish: 'Matt Navy', notes: 'Standard' },
      { name: 'Ring block', size: '', quantity: '9', material: '', finish: '', notes: '' },
    ])
  })
})
