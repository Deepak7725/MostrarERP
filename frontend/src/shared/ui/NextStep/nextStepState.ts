/** Nothing left to do on this record. `done`: the work finished. `stopped`: cancelled, lost, rejected or switched off. */
export interface FinishedState {
  kind: 'done' | 'stopped'
  text: string
}

/** The one line under a record's heading that says what happens next, worked out from its status and the person's rights. */
export type NextStepState =
  | { kind: 'next'; text: string }
  | { kind: 'waiting'; who: string; text: string }
  | FinishedState

export const isFinished = (state: NextStepState): state is FinishedState => state.kind === 'done' || state.kind === 'stopped'
