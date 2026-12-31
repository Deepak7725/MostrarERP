import { useState } from 'react'
import { Combine, Minus, Plus, SplitSquareHorizontal } from 'lucide-react'
import { Button, ChoiceChips, Dialog, Field, PictureTiles } from '../../../shared/ui'
import { formatLength, useLengthUnit } from '../../../shared/length/lengthUnit'
import { MAX_NICHES } from '../scene/geometry'
import type { UnitValues } from '../siteDesignSchema'
import { shapeChoices } from '../siteDesignsApi'
import { lostList, lostText } from './names'
import { boxesIn, joinThese, onShelf, setGrid, setShape, splitBox, type Lost } from './shelves'
import type { Edit } from './ShelfPanel'
import { SizeSlider } from './SizeSlider'
import { NichePicture } from './typePictures'
import styles from './Counter.module.css'

// Tasks K.2b and K.5: what only a niche has: its shape, how high it hangs, and the boxes of a niche counter.

type Change = { title: string; unit: UnitValues; left: Lost[]; housed?: { unit: UnitValues; left: Lost[] }; then?: () => void }

/** Changes at once, or asks first when things would go with it. */
function useAskLoss({ library, apply, tell }: Edit) {
  const lengthUnit = useLengthUnit()
  const [asked, setAsked] = useState<Change | null>(null)
  const make = ({ title, unit, then }: Change, told = false, left: Lost[] = []) => {
    apply(unit, null)
    if (told) tell(title, lostText(left, library, lengthUnit))
    then?.()
    setAsked(null)
  }
  return {
    ask: (c: Change) => (c.left.length ? setAsked(c) : make(c)),
    dialog: asked && (
      <Dialog open onOpenChange={(o) => !o && setAsked(null)} title={`${asked.title}?`} description={`${asked.housed ? 'This takes away' : 'There is no room for'} ${lostList(asked.left, library, lengthUnit)}.`}
        footer={
          <>
            <Button variant="danger" onClick={() => make(asked, true)}>Remove and go on</Button>
            <Button variant={asked.housed ? 'secondary' : 'primary'} data-first={!asked.housed || undefined} onClick={() => setAsked(null)}>Keep it as it is</Button>
            {asked.housed && <Button variant="primary" data-first onClick={() => make({ ...asked, ...asked.housed }, true, asked.housed!.left)}>Put in an empty box</Button>}
          </>
        } />
    ),
  }
}

/** The seven shapes by their picture; the props stay. */
export function ShapeTiles({ edit }: { edit: Edit }) {
  const { unit: u, env, start } = edit
  const { ask, dialog } = useAskLoss(edit)
  return (
    <Field label="Shape">
      <PictureTiles aria-label="Shape" value={u.topShape} options={shapeChoices(false).map(([value, label]) => ({ value, label: value === 'RoundedRectangle' ? 'Rounded' : label, picture: <NichePicture shape={value} /> }))}
        onChange={(shape) => ask({ title: 'Change the shape', ...setShape(u, env, shape, start) })} />
      {dialog}
    </Field>
  )
}

const HEIGHTS = [{ mm: 500, label: 'Low' }, { mm: 900, label: 'Usual' }, { mm: 1200, label: 'High' }]
/** How high its lower edge hangs. */
export function HangHeight({ edit: { unit: u, words, apply, onDraft } }: { edit: Edit }) {
  const lengthUnit = useLengthUnit()
  const at = (fromFloorMm: number): UnitValues => ({ ...u, onWall: true, fromFloorMm })
  const now = u.fromFloorMm ?? 0
  return (
    <>
      <SizeSlider label="Height above the floor" value={now} min={Math.min(100, now || 100)} max={Math.max(2000, now)} fit={(mm) => ({ unit: at(mm), value: mm, why: null })} unit={u} words={words} onDraft={onDraft} onApply={apply} />
      <ChoiceChips aria-label="Usual heights" size="sm" value={String(now)} onChange={(mm) => apply(at(Number(mm)))} options={HEIGHTS.map(({ mm, label }) => ({ value: String(mm), label: `${label} · ${formatLength(mm, lengthUnit)}` }))} />
    </>
  )
}

/** Columns and rows of a niche counter; boxes tapped in the picture merge, and a big one splits. */
export function BoxGrid({ edit, picks, onPicks }: { edit: Edit; picks: number[]; onPicks: (shelves: number[]) => void }) {
  const { unit: u, env, names, refuse } = edit
  const { ask, dialog } = useAskLoss(edit)
  const [splitting, setSplitting] = useState<number | null>(null)
  const grid = (across: number, down: number, title: string) => {
    const next = setGrid(u, env, across, down)
    if (next.why !== undefined) refuse(next.why)
    else ask({ title, unit: next.unit, left: next.left, housed: next.housed, then: () => onPicks([]) })
  }
  const join = () => {
    const next = joinThese(u, env, picks)
    if (next.why !== undefined) refuse(next.why, 'Not merged')
    else ask({ title: 'Merge these boxes', unit: next.unit, left: next.left, then: () => onPicks([next.shelf]) })
  }
  const split = (shelf: number, things: 'left' | 'remove') => {
    setSplitting(null)
    ask({ title: `Split ${names[shelf]}`, ...splitBox(u, env, shelf, things), then: () => onPicks([shelf]) })
  }
  const only = picks.length === 1 ? boxesIn(u).find((b) => b.shelf === picks[0]) : undefined
  const joined = only && only.rows * only.columns > 1 ? only.shelf : null
  const [across, down] = [u.nichesAcross, u.nichesDown]
  return (
    <>
      <Steps label="Columns" one="column" n={across} less={across > 1 && (across - 1) * down > 1} onLess={() => grid(across - 1, down, 'Remove the right column')} onMore={() => grid(across + 1, down, 'Add a column')} />
      <Steps label="Rows" one="row" n={down} less={down > 1 && across * (down - 1) > 1} onLess={() => grid(across, down - 1, 'Remove the top row')} onMore={() => grid(across, down + 1, 'Add a row')} />
      <div className={styles.buttons}>
        <Button icon={<Combine />} disabled={picks.length < 2} onClick={join}>Merge these boxes</Button>
        {joined !== null && <Button icon={<SplitSquareHorizontal />} onClick={() => (onShelf(u, joined).count ? setSplitting(joined) : split(joined, 'remove'))}>Split this box</Button>}
      </div>
      <p className={styles.hint}>{picks.length < 2 ? 'Tap a box in the picture to choose it. Tap two or more to merge them.' : `${picks.length} boxes chosen.`}</p>
      {splitting !== null && (
        <Dialog open onOpenChange={(o) => !o && setSplitting(null)} title={`Split ${names[splitting]}?`} description="There are things in it."
          footer={
            <>
              <Button variant="danger" onClick={() => split(splitting, 'remove')}>Remove all</Button>
              <Button variant="primary" data-first onClick={() => split(splitting, 'left')}>Put them in the left box</Button>
            </>
          } />
      )}
      {dialog}
    </>
  )
}

function Steps({ label, one, n, less, onLess, onMore }: { label: string; one: string; n: number; less: boolean; onLess: () => void; onMore: () => void }) {
  return (
    <div className={styles.shelves}>
      <span className={styles.shelvesName} aria-hidden="true">{label}</span>
      <span className={styles.stepper} role="group" aria-label={label}>
        <Button variant="secondary" iconOnly icon={<Minus />} aria-label={`One ${one} less`} disabled={!less} onClick={onLess} />
        <output aria-label={label}>{n}</output>
        <Button variant="secondary" iconOnly icon={<Plus />} aria-label={`One ${one} more`} disabled={n >= MAX_NICHES} onClick={onMore} />
      </span>
    </div>
  )
}
