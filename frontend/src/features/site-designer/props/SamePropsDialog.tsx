import { useMemo, useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { Button, Checkbox, Dialog, useToast } from '../../../shared/ui'
import { WithShopPreview } from '../scene/UnitPreviewBox'
import { fromValues, type Library } from '../scene/look'
import type { SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { stickOuts } from '../stickOut'
import { putBackOnUnits } from '../unitByCode'
import { copyProps, unitAt } from './copyProps'
import { unitChoices, type UnitPath } from './props'
import styles from '../SiteDesigns.module.css'

const PARTS = ['placements', 'trays', 'bases'] as const

/**
 * Task F.17: "Same props on…". Tick units (or every unit of this type); the 3D picture shows the copy before it is made and
 * the line under it names the units with no room. One message with Undo after.
 */
export function SamePropsDialog({ form, from, unitTypes, library, onClose }: {
  form: UseFormReturn<SiteDesignValues>
  from: UnitPath
  unitTypes: UnitTypeOption[]
  library: Library
  onClose: () => void
}) {
  const toast = useToast()
  const [values] = useState(() => structuredClone(form.getValues()))
  const [ticked, setTicked] = useState<UnitPath[]>([])
  const [withTrays, setWithTrays] = useState(false)
  const choices = unitChoices(values)
  const label = (p: UnitPath) => unitAt(values, p)?.code || choices.find((c) => c.path === p)?.label || p
  const name = label(from)
  const type = unitAt(values, from)?.unitTypeId
  const typeName = unitTypes.find((t) => t.id === Number(type))?.name ?? 'this type'
  const isSame = (p: UnitPath) => unitAt(values, p)?.unitTypeId === type
  // Units of the same type first: those are the ones usually filled alike.
  const others = choices.filter((c) => c.path !== from).sort((a, b) => Number(isSame(b.path)) - Number(isSame(a.path)))
  const sameType = others.filter((c) => isSame(c.path)).map((c) => c.path)
  const result = useMemo(() => copyProps(values, from, ticked, withTrays, (v) => stickOuts(fromValues(v), unitTypes, library.props)),
    [values, from, ticked, withTrays, unitTypes, library.props])
  const toggle = (p: UnitPath, on: boolean) => setTicked(on ? [...ticked, p] : ticked.filter((x) => x !== p))
  const parts = withTrays ? PARTS : PARTS.slice(0, 1)

  const copy = () => {
    const before = result.took.map((path) => {
      const unit = structuredClone(unitAt(form.getValues(), path)!)
      return { path, code: unit.code, old: Object.fromEntries(parts.map((k) => [k, unit[k]])) }
    })
    result.took.forEach((p) => parts.forEach((k) => form.setValue(`${p}.${k}` as `freeUnits.0.placements`, structuredClone(unitAt(result.values, p)![k]) as never, { shouldDirty: true })))
    toast({
      tone: result.noRoom.length ? 'info' : 'success',
      title: `${name}'s props copied to ${result.took.map(label).join(', ')}`,
      description: result.noRoom.length ? `No room on ${result.noRoom.map(label).join(', ')}: left as it was.` : undefined,
      action: { label: 'Undo', onClick: () => putBackOnUnits(form, toast, before) },
    })
    onClose()
  }

  return (
    <Dialog open wide onOpenChange={(open) => !open && onClose()} title="Same props on…"
      description={`${name}'s props (every level, counts, colours, places) replace the props on the units you tick.`}
      onSubmit={() => result.took.length && copy()}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!result.took.length}>Copy props</Button>
        </>
      }>
      <div className={styles.templateLayout}>
        <div className={styles.templatePreview}>
          <WithShopPreview shop={fromValues(result.values)} library={library} unitTypes={unitTypes} />
        </div>
        <div className={styles.templateChoices}>
          {sameType.length > 0 && (
            <Button size="sm" variant="secondary" onClick={() => setTicked(sameType)}>Every {typeName} ({sameType.length})</Button>
          )}
          <div role="group" aria-label="Units" className={styles.copyUnits}>
            {others.map((c) => (
              <Checkbox key={c.path} label={c.label} checked={ticked.includes(c.path)} onChange={(e) => toggle(c.path, e.target.checked)}
                hint={result.noRoom.includes(c.path) ? 'No room: stays as it is' : undefined} />
            ))}
          </div>
          <Checkbox label="Also copy trays and bases" hint="Off: each unit keeps its own" checked={withTrays} onChange={(e) => setWithTrays(e.target.checked)} />
        </div>
      </div>
      <p className={styles.fillResult} role="status">
        {ticked.length === 0
          ? 'Tick the units to copy to.'
          : `Fits on ${result.took.length} of ${ticked.length}${result.noRoom.length ? ` · no room on ${result.noRoom.map(label).join(', ')}` : ''}`}
      </p>
    </Dialog>
  )
}
