import type { ReactNode } from 'react'
import { ArrowRight, CircleCheck, Hourglass } from 'lucide-react'
import { cx } from '../../lib/cx'
import styles from './NextStep.module.css'

/** The one line under a record's heading that says what happens next, worked out from its status and the person's rights. */
export type NextStepState =
  | { kind: 'next'; text: string }
  | { kind: 'waiting'; who: string; text: string }
  | { kind: 'done'; text: string }

const ICONS = { next: ArrowRight, waiting: Hourglass, done: CircleCheck }

/**
 * Design system §4 Next step (task G.1). `next`: the page's one primary button goes in `action`, nowhere else, so the words and the
 * button always name the same step. `done`: a way on, for example back to the list.
 */
export function NextStep({ state, action }: { state: NextStepState; action?: ReactNode }) {
  const Icon = ICONS[state.kind]
  const label = state.kind === 'next' ? 'Next:' : state.kind === 'waiting' ? `Waiting for ${state.who}:` : 'All done.'
  return (
    <div className={cx(styles.line, styles[state.kind])} role="status">
      <Icon className={styles.icon} size={20} aria-hidden="true" />
      <p className={styles.text}><strong>{label}</strong> {state.text}</p>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  )
}
