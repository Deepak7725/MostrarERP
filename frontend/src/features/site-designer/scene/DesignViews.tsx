import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { Button, Card, CardBody, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '../../../shared/ui'
import type { UnitTypeOption } from '../siteDesignsApi'
import { ElevationView } from './ElevationView'
import type { Library, SceneShop } from './look'
import type { Placement } from '../props/props'
import styles from './DesignViews.module.css'

// Three.js stays out of every other page: the 3D view is its own chunk, loaded the first time "3D" is opened.
const ShopScene = lazy(() => import('./ShopScene'))

export type DesignView = 'plan' | '3d' | 'elevation'

/**
 * The views of a shop design (task D.4, decided 27 Nov 2026): the live 2D plan, the 3D view and the wall elevation, switched
 * in one card beside the editor so a change shows at once; "Full screen" opens the same card over the whole page for
 * showing the customer (Esc or the button closes it).
 */
export function DesignViews({ plan, shop, library, unitTypes, onPlacements }: {
  /** The FloorPlan, drawn by the page (it may allow dragging counters). */
  plan: ReactNode
  shop: SceneShop
  library: Library
  unitTypes: UnitTypeOption[]
  /** The editor: single props moved, swapped or removed on the elevation (task D.5). */
  onPlacements?: (wall: number, unit: number, next: Placement[]) => void
}) {
  const [view, setView] = useState<DesignView>('plan')
  const [full, setFull] = useState(false)

  useEffect(() => {
    if (!full) return
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false)
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [full])

  return (
    <Card className={full ? styles.full : undefined}>
      <CardBody>
        <Tabs value={view} onValueChange={(v) => setView(v as DesignView)} className={styles.tabs}>
          <div className={styles.head}>
            <TabsList aria-label="Design view">
              <TabsTrigger value="plan">2D plan</TabsTrigger>
              <TabsTrigger value="3d">3D</TabsTrigger>
              <TabsTrigger value="elevation">Elevation</TabsTrigger>
            </TabsList>
            <Button size="sm" variant="ghost" icon={full ? <Minimize2 /> : <Maximize2 />} onClick={() => setFull(!full)}>
              {full ? 'Exit full screen' : 'Full screen'}
            </Button>
          </div>
          <TabsContent value="plan" className={styles.body}>{plan}</TabsContent>
          <TabsContent value="3d" className={styles.body}>
            <div className={styles.stage}>
              <Suspense fallback={<div className={styles.loading}><Spinner /> Loading the 3D view…</div>}>
                <ShopScene shop={shop} library={library} unitTypes={unitTypes} />
              </Suspense>
            </div>
          </TabsContent>
          <TabsContent value="elevation" className={styles.body}>
            <ElevationView walls={shop.walls} library={library} unitTypes={unitTypes} onPlacements={onPlacements} />
          </TabsContent>
        </Tabs>
      </CardBody>
    </Card>
  )
}
