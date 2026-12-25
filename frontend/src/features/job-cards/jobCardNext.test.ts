import { describe, expect, it } from 'vitest'
import { jobCardDone, jobCardNext } from './jobCardNext'
import type { JobCard, JobCardStatus } from './jobCardsApi'

const STATUSES = Object.keys({ Open: 1, InProduction: 1, QC: 1, Packed: 1, Done: 1, OnHold: 1, Rework: 1, Cancelled: 1 } satisfies Record<JobCardStatus, 1>) as JobCardStatus[]
const who = { editOrder: 'Salesperson', receive: 'Accounts', move: 'the Owner' }
const stages = [{ name: 'Cutting', status: 'InProgress' }] as JobCard['stages']
const job = (status: JobCardStatus, more: Partial<JobCard> = {}) => ({ status, orderStatus: 'InProduction', onHold: false, canMove: true, stages, ...more })

/** "main button | the line" */
const sees = (j: ReturnType<typeof job>, right = true, advance = 0) => {
  const { state, main } = jobCardNext(j, { editOrder: right, receive: right }, who, advance)
  return `${main ?? '-'} | ${state.kind === 'waiting' ? `Waiting for ${state.who}` : state.kind}: ${state.text}`
}

describe('what is next on a job card (task G.6)', () => {
  it('says it for every status', () => {
    expect(sees(job('Open'))).toBe('move | next: start the work')
    expect(sees(job('Open'), true, 500)).toBe('openOrder | next: receive the advance of ₹500.00; the work can start after that')
    expect(sees(job('Open'), false, 500)).toBe('- | Waiting for Accounts: receive the advance of ₹500.00; the work can start after that')
    expect(jobCardNext(job('Open'), { editOrder: true, receive: true }, who, 500, 800).state.text).toBe("use the customer's credit for the advance of ₹500.00; the work can start after that")
    expect(jobCardDone(job('Cancelled'))).toEqual({ kind: 'stopped', text: 'The job was cancelled: the customer did not take these goods.' })
    expect(sees(job('InProduction'))).toBe('move | next: finish Cutting')
    expect(sees(job('QC', { canMove: false }))).toBe('- | Waiting for the Owner: check the quality, then pass it or send it back')
    expect(sees(job('Rework'))).toBe('move | next: finish Cutting again')
    expect(sees(job('InProduction', { onHold: true, orderStatus: 'OnHold' }), false)).toBe('- | Waiting for Salesperson: resume the order; it is on hold')
    expect(sees(job('Open', { stages: [] }))).toMatch(/^- \| Waiting for the Owner: add production stages/)
    expect(['Packed', 'Done'].map((s) => jobCardDone(job(s as JobCardStatus, { orderStatus: 'OnHold' }))?.text)).toEqual(['The job is packed.', 'The job is sent.'])
    expect(STATUSES.map((s) => jobCardDone(job(s, { orderStatus: 'Cancelled' }))?.kind)).toEqual(STATUSES.map((s) => (s === 'Packed' || s === 'Done' ? 'done' : 'stopped')))
  })

  it.each(STATUSES)('%s: always a line, and a button whenever it says Next', (status) => {
    for (const canMove of [true, false]) for (const right of [true, false]) for (const onHold of [true, false]) for (const advance of [0, 500]) {
      const j = job(status, { canMove, onHold })
      if (jobCardDone(j)) continue
      const { state, main } = jobCardNext(j, { editOrder: right, receive: right }, who, advance)
      expect(state.text).not.toBe('')
      expect(main !== null).toBe(state.kind === 'next')
    }
  })
})
