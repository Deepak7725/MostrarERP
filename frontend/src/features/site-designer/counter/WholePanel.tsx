import type { ReactNode } from 'react'
import { AlignVerticalSpaceAround, Minus, Plus } from 'lucide-react'
import { Button, Checkbox } from '../../../shared/ui'
import { LengthUnitSelect } from '../../../shared/length/LengthField'
import { formatLength, useLengthUnit } from '../../../shared/length/lengthUnit'
import { isWallType } from '../scene/geometry'
import { BoxGrid, HangHeight, ShapeTiles } from './NichePanel'
import { addShelf, backColourOf, evenShelves, isBoard, isEven, MIN_GAP_MM, roomOf, setSize, shelvesOf, sizeLimits, withBackColour, type SizeField } from './shelves'
import { Colours, type Edit } from './ShelfPanel'
import { SizeSlider } from './SizeSlider'
import styles from './Counter.module.css'

const SIZES: { field: SizeField; label: string }[] = [
  { field: 'widthMm', label: 'Width' }, { field: 'heightMm', label: 'Height' }, { field: 'depthMm', label: 'Depth' }, { field: 'baseHeightMm', label: 'Cabinet height' },
]
/** Under this a glass top is for rings and trays; busts need more, so the panel says how. */
const LOW_MM = 250

/** The whole counter: its name, sizes, shelves, lights and colours. */
export function WholePanel({ edit, name, picks, onPicks, onRemoveShelf }: { edit: Edit; name: ReactNode; picks: number[]; onPicks: (shelves: number[]) => void; onRemoveShelf: () => void }) {
  const { unit: u, env, library, whole, order, words, apply, onDraft, refuse } = edit
  const lengthUnit = useLengthUnit()
  const wall = isWallType(env.glass)
  const [shelves, room] = [shelvesOf(u), roomOf(u, env)]
  const levels = order.length
  const board = isBoard(u)
  const [Many, one] = board ? ['Rows', 'row'] : ['Shelves', 'shelf']
  const boxed = whole === 'niche' || whole === 'niche counter' // one opening, or boxes: no shelves of its own, and no cabinet under it
  const mayHaveShelves = !boxed && (wall || shelves.length > 0 || room >= 2 * MIN_GAP_MM + 200)
  return (
    <div className={styles.panel}>
      <section className={styles.sizes} aria-label="Sizes">
        {name}
        {whole === 'niche counter' && <BoxGrid edit={edit} picks={picks} onPicks={onPicks} />}
        {whole === 'niche' && <ShapeTiles edit={edit} />}
        {SIZES.filter(({ field }) => field !== 'baseHeightMm' || !boxed || u.baseHeightMm > 0).map(({ field, label }) => {
          const [min, max] = sizeLimits(u, field)
          return <SizeSlider key={field} label={label} value={u[field]} min={min} max={max} fit={(mm) => setSize(u, env, field, mm)} unit={u} words={words} onDraft={onDraft} onApply={apply} />
        })}
        {boxed && <HangHeight edit={edit} />}
        {!wall && room < LOW_MM && <p className={styles.hint}>There is {formatLength(room, lengthUnit)} under the glass. For taller props, make the counter higher.</p>}
      </section>
      <section className={styles.sizes} aria-label={boxed ? 'Lights' : `${Many} and lights`}>
        {mayHaveShelves && (
          <div className={styles.shelves}>
            <span className={styles.shelvesName} id="counter-shelves">{Many}</span>
            <span className={styles.stepper} role="group" aria-labelledby="counter-shelves">
              <Button variant="secondary" iconOnly icon={<Minus />} aria-label={`One ${one} less`} disabled={!shelves.length} onClick={onRemoveShelf} />
              <output aria-label={Many}>{wall && !board ? levels : shelves.length}</output>
              <Button variant="secondary" iconOnly icon={<Plus />} aria-label={`One ${one} more`} onClick={() => {
                const next = addShelf(u, env)
                if (!next.unit) return refuse(next.why, `No ${one} added`)
                apply(next.unit)
                onPicks([next.shelf!])
              }} />
            </span>
            {shelves.length > 0 && (
              <Button icon={<AlignVerticalSpaceAround />} disabled={isEven(u, env)} onClick={() => {
                const next = evenShelves(u, env)
                if (next.unit) apply(next.unit)
                else refuse(next.why, `${Many} not moved`)
              }}>Space {Many.toLowerCase()} evenly</Button>
            )}
          </div>
        )}
        <Checkbox label={boxed || !wall ? 'Light inside' : board ? 'Lights' : 'Shelf lights'} checked={u.litShelves} onChange={(e) => apply({ ...u, litShelves: e.target.checked, shelfLooks: (u.shelfLooks ?? []).map((l) => ({ ...l, lit: null })) })} />
        {(boxed || board) && <Checkbox label="Spotlight in the top" checked={u.topSpotlight} onChange={(e) => apply({ ...u, topSpotlight: e.target.checked })} />}
        {wall && <Checkbox label="Mirror back" checked={u.mirrorBack} onChange={(e) => apply(e.target.checked ? { ...withBackColour(u, order, null), mirrorBack: true } : { ...u, mirrorBack: false })} />}
        <LengthUnitSelect />
      </section>
      <section className={styles.looks} aria-label="Colours">
        <Colours label={boxed ? 'Frame colour' : 'Cabinet colour'} surface="Cabinet" part="cabinet" library={library} value={u.cabinetColourId} onChange={(cabinetColourId) => apply({ ...u, cabinetColourId })} />
        {board
          ? <Colours label="Board colour" surface="Board" part="rail" library={library} value={u.boardColourId} onChange={(boardColourId) => apply({ ...u, boardColourId })} />
          : <Colours label="Backdrop colour" surface="Backdrop" part={wall ? 'back' : 'lining'} library={library} value={backColourOf(u, order)} onChange={(id) => apply(withBackColour(u, order, id))} />}
        <Colours label={boxed ? 'Gold lines' : 'Gold lines and handles'} surface="Cabinet" part="pillar" library={library} value={u.pillarColourId} onChange={(pillarColourId) => apply({ ...u, pillarColourId })} />
        {levels > 1 && !boxed && !board && <Colours label="Shelf colour" surface="Cabinet" part="shelf" library={library} value={u.shelfColourId} onChange={(shelfColourId) => apply({ ...u, shelfColourId })} />}
        <Colours label="Glass colour" surface="Cabinet" part="glass" library={library} value={u.glassColourId} onChange={(glassColourId) => apply({ ...u, glassColourId })} />
      </section>
    </div>
  )
}
