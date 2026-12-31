import { lazy, Suspense, useCallback, useState, type ReactNode } from 'react'
import { Spinner } from '../../../shared/ui'
import type { CounterSceneProps } from '../scene/counter/CounterScene'
import { Guard } from '../share/Guard'
import { has3d } from '../share/has3d'
import type { Named } from './shelves'
import styles from './Counter.module.css'

const CounterScene = lazy(() => import('./ReadyScene'))

/** The dark 3D stage, with what floats on it. Without 3D the controls beside it still work. */
export function CounterStage({ children, ...scene }: CounterSceneProps & { children?: ReactNode }) {
  const [possible] = useState(has3d)
  const [ready, setReady] = useState(false)
  const show = useCallback(() => setReady(true), [])
  const instead = <p className={styles.wait}>The 3D view does not open in this browser. Please try another browser or phone.</p>
  return (
    <div className={styles.stage}>
      <div className={styles.scene}>
        {possible ? (
          <Guard instead={instead}>
            <Suspense fallback={null}><CounterScene {...scene} onReady={show} /></Suspense>
            {!ready && <div className={`${styles.wait} ${styles.opening}`} role="status"><Spinner size={40} /><p>Opening the 3D view…</p></div>}
          </Guard>
        ) : instead}
      </div>
      {children}
    </div>
  )
}

/** The shelves as buttons beside the cabinet, the top one first, as they stand; boxes as one reads them: for people who would rather press a word than the picture. */
export function ShelfPills({ named: { names, order, whole }, value, onPick }: { named: Named; value: readonly number[]; onPick: (shelf: number) => void }) {
  if (order.length < 2) return null
  const boxes = whole === 'niche counter'
  return (
    <div className={styles.pills} role="group" aria-label={boxes ? 'Boxes' : whole === 'board' ? 'Rows' : 'Shelves'} data-boxes={boxes || undefined}>
      {(boxes ? order : [...order].reverse()).map((shelf) => <button key={shelf} type="button" className={styles.pill} aria-pressed={value.includes(shelf)} onClick={() => onPick(shelf)}>{names[shelf]}</button>)}
    </div>
  )
}
