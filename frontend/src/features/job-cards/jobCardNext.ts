import type { NextStepState } from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import type { JobCard } from './jobCardsApi'

/** `move`: the real move button (JobMoves). `openOrder`: the step waits on the order's own page. */
export type JobCardStep = 'move' | 'openOrder'

type Facts = Pick<JobCard, 'status' | 'orderStatus' | 'onHold' | 'canMove' | 'stages'>

/** Statuses of an order whose jobs can still move (JobCardService.EnsureCanMove), and On hold, which waits. */
const LIVE = ['Confirmed', 'InProduction', 'Ready', 'OnHold']

/** The job itself has nothing left to do: its line is the order's (OrderNextStep) after this sentence. Null while there is work. */
export function jobCardDone(j: Facts): string | null {
  if (j.status === 'Done') return 'The job is sent.'
  if (j.status === 'Packed') return 'The job is packed.'
  return LIVE.includes(j.orderStatus) ? null : 'Work on this job has stopped.'
}

/**
 * The job card's next-step line and its main button while there is work (task G.6). `advanceDue`: what still stops the start, 0 when
 * the person may not see the order (the server says it then).
 */
export function jobCardNext(
  j: Facts, may: { editOrder: boolean; receive: boolean }, who: { editOrder: string; receive: string; move: string }, advanceDue: number,
): { state: NextStepState; main: JobCardStep | null } {
  const step = (can: boolean, doer: string, text: string, main: JobCardStep) =>
    can ? { state: { kind: 'next', text } as const, main } : { state: { kind: 'waiting', who: doer, text } as const, main: null }
  if (j.onHold) return step(may.editOrder, who.editOrder, 'resume the order; it is on hold', 'openOrder')
  if (j.stages.length === 0) return { state: { kind: 'waiting', who: 'the Owner', text: 'add production stages in Settings → Workflow, then make this job card again' }, main: null }
  const stage = j.stages.find((s) => s.status === 'InProgress')?.name ?? 'the stage'
  switch (j.status) {
    case 'Open':
      return advanceDue > 0
        ? step(may.receive, who.receive, `receive the advance of ${formatINR(advanceDue)}; the work can start after that`, 'openOrder')
        : step(j.canMove, who.move, 'start the work', 'move')
    case 'QC':
      return step(j.canMove, who.move, 'check the quality, then pass it or send it back', 'move')
    case 'Rework':
      return step(j.canMove, who.move, `finish ${stage} again`, 'move')
    case 'InProduction':
    case 'OnHold':
    case 'Packed':
    case 'Done': // the last three never get here: jobCardDone and onHold come first
      return step(j.canMove, who.move, `finish ${stage}`, 'move')
  }
}
