import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button, Dialog } from '../../../shared/ui'
import { useLengthUnit } from '../../../shared/length/lengthUnit'
import { lostList, lostText } from './names'
import { freshKept, type Kept } from './kept'
import { clearShelf, here, lookOf, onShelf, put, withLook, type Lost, type Things } from './shelves'
import type { Edit } from './ShelfPanel'
import styles from './Counter.module.css'

const listOf = (t: Things): Lost[] => [
  ...t.placements.map((p): Lost => ({ kind: 'prop', id: p.propId, n: p.quantity })), ...t.bases.map((b): Lost => ({ kind: 'base', id: b.baseTypeId, n: 1 })), ...t.trays.map((x): Lost => ({ kind: 'tray', id: x.trayTypeId, n: x.count })),
]

/** The arrangements this person kept, each by what is in it: a tap puts one here, in the place of what is here now. */
export function KeptDialog({ edit: { unit: u, env, library, names, apply, tell }, shelf, kept, onForget, onClose }: { edit: Edit; shelf: number; kept: Kept[]; onForget: (kept: Kept) => void; onClose: () => void }) {
  const lengthUnit = useLengthUnit()
  const [full] = useState(() => onShelf(u, shelf).count > 0)
  const use = (k: Kept) => {
    const fresh = freshKept(k, library)
    if (!fresh) return
    const { unit, left } = put(withLook(clearShelf(u, shelf), shelf, { ...fresh.look, shelf, depthMm: lookOf(u, shelf).depthMm }), env, shelf, fresh.things)
    apply(unit, null)
    tell(`Put ${here(names[shelf])}`, lostText(left, library, lengthUnit))
    onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Use one you kept" description={full ? `What is ${here(names[shelf])} now goes. Undo brings it back.` : 'Tap one to put it here.'} footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <ul className={styles.kept}>
        {kept.map((k) => {
          const gone = !freshKept(k, library)
          const name = lostList(listOf(k.things), library, lengthUnit)
          return (
            <li key={k.at}>
              <Button className={styles.keptName} disabled={gone} onClick={() => use(k)}>{name}</Button>
              <Button variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Forget ${name}`} onClick={() => {
                onForget(k)
                if (kept.length === 1) onClose()
              }} />
              {gone && <p className={styles.hint}>Something in it is gone or switched off in the Design library.</p>}
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
