import type { ReactNode } from 'react'
import { ArrowRight, CircleCheck, CircleSlash, Hourglass } from 'lucide-react'
import { cx } from '../../lib/cx'
import styles from './NextStep.module.css'
import type { NextStepState } from './nextStepState'

const ICONS = { next: ArrowRight, waiting: Hourglass, done: CircleCheck, stopped: CircleSlash }

/**
 * Design system §4 Next step (task G.1). `next`: the page's one primary button goes in `action`, nowhere else, so the words and the
 * button always name the same step. `done` and `stopped`: a way on, for example back to the list.
 */
export function NextStep({ state, action }: { state: NextStepState; action?: ReactNode }) {
  const Icon = ICONS[state.kind]
  const label = state.kind === 'next' ? 'Next:' : state.kind === 'waiting' ? `Waiting for ${state.who}:` : state.kind === 'done' ? 'All done.' : 'Stopped.'
  return (
    <div className={cx(styles.line, styles[state.kind])} role="status">
      <Icon className={styles.icon} size={20} aria-hidden="true" />
      <p className={styles.text}><strong>{label}</strong> {state.text}</p>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  )
}
