import type { ReactNode } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { Checkbox, Field, Select } from '../../shared/ui'
import { CORNER_SIDES, DECK_STYLES, MAX_DECK_STEPS, MAX_DRAWERS, MAX_NICHES, MIN_DECK_STEPS, MIN_DRAWER_BASE_MM, type DeckStyle } from './scene/geometry'

/**
 * Task D.14: drawers under the display, lit shelves and a mirror back, in the unit type box (Design library) and the
 * Site designer's unit box. `mirror` is null for counters and towers (they have no back panel); `drawers` null for a
 * round, oval or hexagon counter (task D.16: no drawers on a curved front).
 */
export function FittingFields({ drawers, drawerError, lit, mirror, spotlight }: {
  drawers: UseFormRegisterReturn | null
  drawerError?: string
  lit: UseFormRegisterReturn
  mirror: UseFormRegisterReturn | null
  /** Task D.21: wall-type units only. */
  spotlight: UseFormRegisterReturn | null
}) {
  return (
    <>
      {drawers && (
        <Field label="Drawers" hint={`On a base of ${MIN_DRAWER_BASE_MM} mm or more`} error={drawerError}>
          <Select {...drawers}>
            {Array.from({ length: MAX_DRAWERS + 1 }, (_, n) => <option key={n} value={n}>{n === 0 ? 'None' : n}</option>)}
          </Select>
        </Field>
      )}
      <Checkbox label="Lit shelves" {...lit} />
      {mirror && <Checkbox label="Mirror back" {...mirror} />}
      {spotlight && <Checkbox label="Top spotlight" {...spotlight} />}
    </>
  )
}

/**
 * Task E.6: a Dikko board's rails (`rails`, a LengthField the caller builds; 0 = none) and a niche panel's openings across ×
 * down, each with its glass and spotlight. Wall-type units only; openings only on a flat front.
 */
export function FaceFields({ rails, across, down, error, flat, locked }: {
  rails: ReactNode
  across: UseFormRegisterReturn
  down: UseFormRegisterReturn
  error?: string
  flat: boolean
  /** Why the openings cannot be changed here. */
  locked?: string
}) {
  const counts = Array.from({ length: MAX_NICHES }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)
  return (
    <>
      {rails}
      {flat && (
        <>
          <Field label="Openings across" hint={locked ?? 'More than 1 opening makes a niche panel'} error={error}>
            <Select {...across} disabled={!!locked}>{counts}</Select>
          </Field>
          <Field label="Openings down">
            <Select {...down} disabled={!!locked}>{counts}</Select>
          </Field>
        </>
      )}
    </>
  )
}

/** Task D.17: an L counter's corner side and arm depths (`arm1`, `arm2`: LengthFields the caller builds). */
export function ArmFields({ side, sideError, arm1, arm2 }: { side: UseFormRegisterReturn; sideError?: string; arm1: ReactNode; arm2: ReactNode }) {
  return (
    <>
      <Field label="Corner on" hint="The side arm 2 runs back on" error={sideError}>
        <Select {...side}>
          {CORNER_SIDES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </Field>
      {arm1}
      {arm2}
    </>
  )
}

/**
 * Task D.15: the deck props stand on: flat, tilted (a tray rising to the back) or stepped (2–4 risers), with the rise
 * (`rise`, a LengthField the caller builds). Not shown for a hexagon, whose deck is always flat.
 */
export function DeckFields({ style, styleError, steps, stepsError, deck, rise }: {
  style: UseFormRegisterReturn
  styleError?: string
  steps: UseFormRegisterReturn
  stepsError?: string
  deck: DeckStyle | undefined
  rise: ReactNode
}) {
  return (
    <>
      <Field label="Deck" hint="Tilted = a tray; Stepped = risers" error={styleError}>
        <Select {...style}>
          {DECK_STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </Field>
      {deck === 'Stepped' && (
        <Field label="Steps" error={stepsError}>
          <Select {...steps}>
            {Array.from({ length: MAX_DECK_STEPS - MIN_DECK_STEPS + 1 }, (_, i) => <option key={i} value={MIN_DECK_STEPS + i}>{MIN_DECK_STEPS + i}</option>)}
          </Select>
        </Field>
      )}
      {deck && deck !== 'Flat' && rise}
    </>
  )
}
