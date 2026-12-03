import { lazy, Suspense, type ComponentProps, type ReactNode } from 'react'
import { Spinner } from '../../../shared/ui'
import { ViewProblem } from '../../design-library/PropViewDialog'
import styles from './UnitPreviewBox.module.css'

// Three.js stays in the scene's own chunk, loaded only when a box with a preview opens.
const UnitPreview = lazy(() => import('./ShopScene').then((m) => ({ default: m.UnitPreview })))

type PreviewProps = ComponentProps<typeof UnitPreview>

/** Task D.12: the live 3D picture of one unit, beside the fields (above them on a phone). */
export function WithUnitPreview({ children, ...preview }: PreviewProps & { children?: ReactNode }) {
  return (
    <div className={children ? styles.layout : undefined}>
      <div className={styles.stage}>
        <ViewProblem message="Could not show the 3D picture on this device.">
          <Suspense fallback={<span className={styles.note}><Spinner /> Loading the 3D picture…</span>}>
            <UnitPreview {...preview} />
          </Suspense>
        </ViewProblem>
      </div>
      {children && <div className={styles.fields}>{children}</div>}
    </div>
  )
}
