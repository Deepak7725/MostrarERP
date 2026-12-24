import { describe, expect, it } from 'vitest'
import { ApiError } from '../../shared/api/http'
import { rowErrors, saveProblem } from './saveProblem'

// Task F.48: a failed save always says why.
describe('saveProblem', () => {
  it('names the refused fields, each text once, also when their box is not on the screen', () => {
    const problem = saveProblem(new ApiError(400, { title: 'Some fields need attention.', errors: { version: ['Open it again.'], name: ['Type a name.'], code: ['Type a name.'] } }), 'lead')
    expect(problem.message).toBe('Open it again. Type a name.')
    expect(problem.fields).toEqual({ version: 'Open it again.', name: 'Type a name.', code: 'Type a name.' })
  })

  it('never leaves an empty message', () => {
    expect(saveProblem(new ApiError(400, { title: 'Some fields need attention.', errors: { name: [''] } }), 'lead').message).toBe('Some fields need attention.')
    expect(saveProblem(new Error('x'), 'lead').message).toBe('Something went wrong. Try again.')
  })

  it("keeps the server's own reason for a clash", () => {
    expect(saveProblem(new ApiError(409, { detail: 'This order already has an installation.' }), 'installation').message).toBe('This order already has an installation.')
  })

  it('a record changed by someone else: says to copy what was typed first', () => {
    expect(saveProblem(new ApiError(409, { detail: 'This record was changed by someone else after you opened it.', code: 'stale' }), 'invoice').message)
      .toBe('This record was changed by someone else after you opened it. Copy anything you typed, then open the invoice again.')
  })
})

describe('rowErrors', () => {
  it('names a refused row by its record, not by its place among the sent rows', () => {
    expect(rowErrors({ 'allocations[1].amount': 'Too much.', amount: 'Check.' }, 'allocations', [4, 9])).toEqual({ 'allocations[9]': 'Too much.', amount: 'Check.' })
    expect(rowErrors({ 'allocations[7].amount': 'Too much.' }, 'allocations', [4])).toEqual({ 'allocations[7].amount': 'Too much.' })
  })
})
