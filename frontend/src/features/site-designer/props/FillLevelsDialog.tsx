import { useMemo, useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { Button, ChoiceChips, Dialog, useToast } from '../../../shared/ui'
import { count } from '../../../shared/lib/count'
import { WithShopPreview } from '../scene/UnitPreviewBox'
import { fromValues, type Library } from '../scene/look'
import type { SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { stickOuts } from '../stickOut'
import { putBackOnUnits } from '../unitByCode'
import { unitAt } from './copyProps'
import { fillEmptyLevels } from './fillLevels'
import { unitChoices, type UnitPath } from './props'
import styles from '../SiteDesigns.module.css'

/**
 * Task F.19: "Fill empty levels". Whole design or the picked unit's wall; the 3D picture shows the result before it is made and
 * the line under it says how many levels get props and which stay empty. One message with Undo after.
 */
export function FillLevelsDialog({ form, at, unitTypes, library, propTypes, onClose }: {
  form: UseFormReturn<SiteDesignValues>
  /** The unit picked on the Props tab: its wall is the "This wall" choice. */
  at: UnitPath
  unitTypes: UnitTypeOption[]
  library: Library
  propTypes: { id: number; name: string }[]
  onClose: () => void
}) {
  const toast = useToast()
  const [values] = useState(() => structuredClone(form.getValues()))
  const wall = at.startsWith('walls') ? Number(at.split('.')[1]) : null
  const wallName = wall !== null ? values.walls?.[wall]?.name || `Wall ${wall + 1}` : null
  const [scope, setScope] = useState<'all' | 'wall'>('all')
  const { props, colours, themes, backdrops } = library // the library itself is a new object at each render of the page
  const result = useMemo(() => {
    const paths = unitChoices(values).map((c) => c.path).filter((p) => scope === 'all' || p.startsWith(`walls.${wall}.`))
    return fillEmptyLevels(values, paths, unitTypes, { props, colours, themes, backdrops }, propTypes, (v) => stickOuts(fromValues(v), unitTypes, props))
  }, [values, scope, wall, unitTypes, props, colours, themes, backdrops, propTypes])
  const empty = result.leftEmpty
  const named = empty.length > 4 ? `${empty.slice(0, 4).join(', ')} and ${empty.length - 4} more` : empty.join(', ')

  const fill = () => {
    const before = result.units.map((path) => {
      const { code, placements } = structuredClone(unitAt(form.getValues(), path)!)
      return { path, code, old: { placements } }
    })
    result.units.forEach((p) => form.setValue(`${p}.placements` as `freeUnits.0.placements`, structuredClone(unitAt(result.values, p)!.placements), { shouldDirty: true }))
    toast({
      tone: empty.length ? 'info' : 'success',
      title: `Props on ${count(result.filled, 'empty level')}`,
      description: empty.length ? `Left empty: ${named}.` : undefined,
      action: { label: 'Undo', onClick: () => putBackOnUnits(form, toast, before) },
    })
    onClose()
  }

  return (
    <Dialog open wide onOpenChange={(open) => !open && onClose()} title="Fill empty levels"
      description="One tidy row on every empty deck, shelf, board row and base top: necks on tall levels, small stands on low ones (Design library → Unit types can set the prop type). Levels with props stay as they are."
      onSubmit={() => result.filled && fill()}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!result.filled}>Fill</Button>
        </>
      }>
      <div className={styles.templateLayout}>
        <div className={styles.templatePreview}>
          <WithShopPreview shop={fromValues(result.values)} library={library} unitTypes={unitTypes} />
        </div>
        <div className={styles.templateChoices}>
          {wallName && (
            <ChoiceChips aria-label="Where" value={scope} onChange={setScope}
              options={[{ value: 'all', label: 'Whole design' }, { value: 'wall', label: `This wall (${wallName})` }]} />
          )}
        </div>
      </div>
      <p className={styles.fillResult} role="status">
        {result.filled === 0 && empty.length === 0
          ? 'No empty levels here.'
          : `${count(result.filled, 'level')} on ${count(result.units.length, 'unit')} ${result.filled === 1 ? 'gets' : 'get'} props${empty.length ? ` · left empty (no prop fits or it would stick out): ${named}` : ''}`}
      </p>
    </Dialog>
  )
}
