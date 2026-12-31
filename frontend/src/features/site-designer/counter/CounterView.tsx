import { useMemo, useState, type RefObject } from 'react'
import { ArrowLeft, Eye } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, KeyValueList } from '../../../shared/ui'
import { cx } from '../../../shared/lib/cx'
import { formatLength, formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import type { GlassStyle } from '../../design-library/designLibraryApi'
import { propName } from '../props/props'
import type { Library, SceneUnit } from '../scene/look'
import type { TakeSnapshot } from '../scene/ShopScene'
import type { ShopUnit } from '../siteDesignsApi'
import { CounterStage, ShelfPills } from './CounterStage'
import { groundShelf, isInside, levelsNamed, thisOne } from './shelves'
import { NO_DRAG } from './types'
import styles from './Counter.module.css'

/** A counter to look at: whole, or one shelf at a time. For its page and the customer's link; nothing can be changed. */
export function CounterView({ unit, glass, library, snapshotRef, fill = false }: { unit: SceneUnit; glass: GlassStyle; library: Library; snapshotRef?: RefObject<TakeSnapshot | null>; fill?: boolean }) {
  const [picked, setPicked] = useState<number | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const named = useMemo(() => levelsNamed(unit, glass), [unit, glass])
  const { names, order, whole } = named
  const only = order.length === 1
  const pick = only ? order[0]! : picked
  return (
    <div className={cx(styles.view, fill && styles.viewFill)}>
      <CounterStage unit={unit} glass={glass} library={library} themeId={null} open={open} picked={pick} levelName={(s) => names[s] ?? ''} onLevel={(s) => { if (s === pick) setOpen(s); else setPicked(s) }}
        chosen={null} onChoose={() => undefined} drag={NO_DRAG} readOnly snapshotRef={snapshotRef}>
        <div className={styles.over}>
          {open !== null ? (
            <>
              <Button className={styles.dark} icon={<ArrowLeft />} onClick={() => setOpen(null)} aria-label={`Back to the ${whole}`}><span>Back<span className={styles.toCounter}> to the {whole}</span></span></Button>
              <p className={styles.title} aria-live="polite">{!only && whole !== 'board' ? `${names[open]} of ${order.length}` : names[open]}</p>
            </>
          ) : pick !== null && <Button variant="primary" className={styles.gold} icon={<Eye />} onClick={() => setOpen(pick)}>See {thisOne(names[pick])}</Button>}
        </div>
        {open === null && <ShelfPills named={named} value={pick === null ? [] : [pick]} onPick={setPicked} />}
      </CounterStage>
    </div>
  )
}

/** Its sizes, and what stands on each shelf, the top one first as in the picture. */
export function CounterFacts({ unit: u, glass, library }: { unit: ShopUnit; glass: GlassStyle; library: Library }) {
  const lengthUnit = useLengthUnit()
  const { names, order, whole } = levelsNamed(u, glass)
  const bases = (u.bases ?? []) as Parameters<typeof groundShelf>[1]
  const lines = (shelf: number) => {
    const out = new Map<string, number>()
    const add = (name: string, n: number) => out.set(name, (out.get(name) ?? 0) + n)
    u.placements.forEach((p) => { if (groundShelf(p, bases) === shelf) add(propName(library.props.find((x) => x.id === p.propId)), p.quantity) })
    bases.forEach((b, i) => { if (groundShelf({ onBase: i + 1 }, bases) === shelf) add(library.baseTypes?.find((t) => t.id === b.baseTypeId)?.name ?? 'Base', 1) })
    ;(u.trays ?? []).forEach((t) => { if (groundShelf(t, bases) === shelf) add(library.trayTypes?.find((x) => x.id === t.trayTypeId)?.name ?? 'Tray', t.count) })
    return [...out]
  }
  return (
    <>
      <Card>
        <CardHeader title="Sizes" />
        <CardBody>
          <KeyValueList rows={[
            { label: 'Width × depth × height', value: formatSize([u.widthMm, u.depthMm, u.heightMm], lengthUnit) },
            ...(u.baseHeightMm ? [{ label: 'Cabinet height', value: formatLength(u.baseHeightMm, lengthUnit) }] : []),
            ...(u.fromFloorMm != null ? [{ label: 'Height above the floor', value: formatLength(u.fromFloorMm, lengthUnit) }] : []),
            ...(order.length > 1 ? [whole === 'board' ? { label: 'Rows', value: String(order.length - 1) } : { label: whole === 'niche counter' ? 'Boxes' : 'Shelves', value: String(order.length) }] : []),
          ]} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={whole === 'niche counter' ? 'In each box' : whole === 'niche' ? 'In the niche' : order.length === 1 ? 'On the counter' : whole === 'board' ? 'On each row' : 'On each shelf'} />
        <CardBody>
          <div className={styles.list}>
            {(whole === 'niche counter' ? order : [...order].reverse()).map((shelf) => {
              const name = names[shelf]!
              const here = lines(shelf)
              return (
                <section key={shelf} aria-label={name}>
                  <h3 className={styles.cardName}>{name}</h3>
                  {here.length ? <ul>{here.map(([what, n]) => <li key={what}>{n} × {what}</li>)}</ul> : <p className={styles.hint}>Nothing {isInside(name) ? 'in' : 'on'} it yet.</p>}
                </section>
              )
            })}
          </div>
        </CardBody>
      </Card>
    </>
  )
}
