import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react'
import { Button, ChoiceChips, Field } from '../../../shared/ui'
import { PLACES, type Place } from './props'
import styles from '../SiteDesigns.module.css'

/** mm a nudge moves a group. */
export const NUDGE_MM = 10
const [FIRST_REPEAT_MS, REPEAT_MS] = [400, 80]

/**
 * Task F.14 (owner, 21 Dec 2026): Place (Left / Centre / Right / Spread) and ◀ ▶ ▲ ▼ for a group of trays or props, made for
 * tablets: a tap moves 10 mm, holding keeps moving. Every step goes through the stick-out guard (`check`, task E.12); a refused
 * step is undone there (with its alert) and the hold stops. ▲ = towards the back, ▼ = towards the front, as seen from above.
 */
export function PlaceControls({ place, onPlace, onNudge, check, frontBack, name }: {
  /** The Place it is at now; null = moved by hand. */
  place?: Place | null
  /** Trays only: props have the Arrange box (task F.52). */
  onPlace?: (place: Place) => void
  /** Moves the group by dx (to the right) and dz (to the front), mm, reading the latest values. */
  onNudge: (dx: number, dz: number) => void
  /** The stick-out guard: false when the step was refused (and undone). */
  check: () => boolean
  /** ▲ ▼ shown (not for standing trays, which stay against the back). */
  frontBack: boolean
  /** For the buttons' names: "Trays 1", "Bust". */
  name: string
}) {
  const step = (dx: number, dz: number) => {
    onNudge(dx, dz)
    return check()
  }
  return (
    <div className={styles.propColours}>
      {onPlace && <Field label="Place" hint={place ? undefined : 'Moved by hand'}>
        <ChoiceChips aria-label={`Place ${name}`} options={PLACES.map((p) => ({ value: p, label: p }))} value={(place ?? '') as Place} onChange={onPlace} />
      </Field>}
      <Field label="Move" hint={`${NUDGE_MM} mm a tap; hold to keep moving`}>
        <span className={styles.addUnit} role="group" aria-label={`Move ${name}`}>
          <Nudge label={`Move ${name} left`} icon={<ArrowLeft />} step={() => step(-NUDGE_MM, 0)} />
          <Nudge label={`Move ${name} right`} icon={<ArrowRight />} step={() => step(NUDGE_MM, 0)} />
          {frontBack && <Nudge label={`Move ${name} back`} icon={<ArrowUp />} step={() => step(0, -NUDGE_MM)} />}
          {frontBack && <Nudge label={`Move ${name} to the front`} icon={<ArrowDown />} step={() => step(0, NUDGE_MM)} />}
        </span>
      </Field>
    </div>
  )
}

/**
 * One arrow: a step on press, then again every 80 ms while held (until let go or refused). Keyboard: one step per Enter or Space.
 * Task F.37: `onStart` and `onEnd` come once round the whole press, however many steps it made, so a hold is one Undo.
 * Task F.52: `onCancel` comes instead of `onEnd` when the device takes the touch away.
 */
export function Nudge({ label, icon, step, onStart, onEnd, onCancel = onEnd, children }: { label: string; icon: ReactNode; step: () => boolean; onStart?: () => void; onEnd?: () => void; onCancel?: () => void; children?: ReactNode }) {
  const timer = useRef(0)
  const holding = useRef(false)
  const begin = () => {
    holding.current = true
    onStart?.()
  }
  const stop = (then = onEnd) => {
    window.clearTimeout(timer.current)
    if (!holding.current) return
    holding.current = false
    then?.()
  }
  const gone = useEffectEvent(() => stop()) // the bar closed under the finger
  useEffect(() => () => gone(), [])
  const run = (wait: number) => {
    if (step()) timer.current = window.setTimeout(() => run(REPEAT_MS), wait)
    else stop()
  }
  return (
    <Button variant="secondary" iconOnly={!children} icon={icon} aria-label={label} title={children ? label : undefined} // md: big enough for a finger on a tablet
      onPointerDown={(e) => { if (e.button === 0) { stop(); begin(); run(FIRST_REPEAT_MS) } }}
      onPointerUp={() => stop()} onPointerLeave={() => stop()} onPointerCancel={() => stop(onCancel)}
      onKeyDown={(e) => { if (onEnd && e.repeat) e.preventDefault() }} // a held Enter would be one message a step
      onClick={(e) => { if (e.detail === 0) { begin(); step(); stop() } }} // keyboard only: a pointer press already stepped
      onContextMenu={(e) => e.preventDefault()}>{children}</Button>
  )
}
