import { lazy, Suspense, type ComponentProps, type ReactNode } from 'react'
import { Spinner } from '../../../shared/ui'
import { ViewProblem } from '../../design-library/PropViewDialog'
import styles from './UnitPreviewBox.module.css'

// Three.js stays in the scene's own chunk, loaded only when a box with a preview opens.
const UnitPreview = lazy(() => import('./ShopScene').then((m) => ({ default: m.UnitPreview })))
const ShopScene = lazy(() => import('./ShopScene'))

type PreviewProps = ComponentProps<typeof UnitPreview>

/** Task D.12: the live 3D picture of one unit, beside the fields (above them on a phone). */
export function WithUnitPreview({ children, ...preview }: PreviewProps & { children?: ReactNode }) {
  return <PreviewLayout picture={<UnitPreview {...preview} />}>{children}</PreviewLayout>
}

/** Task F.7: the live 3D picture of the whole shop as it will be, in a box that changes the design (Fill wall, template). */
export function WithShopPreview({ children, ...scene }: ComponentProps<typeof ShopScene> & { children?: ReactNode }) {
  return <PreviewLayout shop picture={<ShopScene {...scene} />}>{children}</PreviewLayout>
}

function PreviewLayout({ picture, children, shop = false }: { picture: ReactNode; children?: ReactNode; shop?: boolean }) {
  return (
    <div className={children ? `${styles.layout} ${shop ? styles.shop : ''}` : undefined}>
      <div className={shop ? `${styles.stage} ${styles.shopStage}` : styles.stage}>
        <ViewProblem message="Could not show the 3D picture on this device.">
          <Suspense fallback={<span className={styles.note}><Spinner /> Loading the 3D picture…</span>}>
            {picture}
          </Suspense>
        </ViewProblem>
      </div>
      {children && <div className={styles.fields}>{children}</div>}
    </div>
  )
}
