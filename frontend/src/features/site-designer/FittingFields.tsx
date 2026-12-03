import type { UseFormRegisterReturn } from 'react-hook-form'
import { Checkbox, Field, Select } from '../../shared/ui'
import { MAX_DRAWERS, MIN_DRAWER_BASE_MM } from './scene/geometry'

/**
 * Task D.14: drawers under the display, lit shelves and a mirror back, in the unit type box (Design library) and the
 * Site designer's unit box. `mirror` is null for counters and towers (they have no back panel).
 */
export function FittingFields({ drawers, drawerError, lit, mirror }: {
  drawers: UseFormRegisterReturn
  drawerError?: string
  lit: UseFormRegisterReturn
  mirror: UseFormRegisterReturn | null
}) {
  return (
    <>
      <Field label="Drawers" hint={`On a base of ${MIN_DRAWER_BASE_MM} mm or more`} error={drawerError}>
        <Select {...drawers}>
          {Array.from({ length: MAX_DRAWERS + 1 }, (_, n) => <option key={n} value={n}>{n === 0 ? 'None' : n}</option>)}
        </Select>
      </Field>
      <Checkbox label="Lit shelves" {...lit} />
      {mirror && <Checkbox label="Mirror back" {...mirror} />}
    </>
  )
}
