import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Camera, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, Play, Redo2, Undo2 } from 'lucide-react'
import { Button, Card, CardBody, ChoiceChips, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '../../../shared/ui'
import { cx } from '../../../shared/lib/cx'
import type { UnitTypeOption } from '../siteDesignsApi'
import { ElevationView } from './ElevationView'
import { PresentView } from './PresentView'
import type { Library, SceneShop } from './look'
import type { Placement } from '../props/props'
import type { TakeSnapshot } from './ShopScene'
import type { GroupDrag, GroupHit } from './drag'
import type { UnitMoves } from '../useUnitMoves'
import type { DesignHistory } from '../useDesignHistory'
import styles from './DesignViews.module.css'

// Three.js stays out of every other page: the 3D view is its own chunk, loaded the first time "3D" is opened.
const ShopScene = lazy(() => import('./ShopScene'))

export type DesignView = 'plan' | '3d' | 'walk' | 'elevation'

const ALL_VIEWS: DesignView[] = ['plan', '3d', 'walk', 'elevation']
const VIEW_NAMES: Record<DesignView, string> = { plan: '2D plan', '3d': '3D', walk: 'Walk', elevation: 'Elevation' }

/**
 * The views of a shop design (task D.4, decided 27 Nov 2026): the live 2D plan, the 3D view and the wall elevation, switched
 * in one card beside the editor so a change shows at once; "Full screen" opens the same card over the whole page for
 * showing the customer (Esc or the button closes it). Task D.6 adds Walk (first person at the eye height) and, on the design
 * page, "Take snapshot" in 3D and Walk.
 */
export function DesignViews({ plan, shop, library, unitTypes, onPlacements, onMoveBase, onDrag, unitMoves, pickedUnit, onPick, onWall, face, history, eyeHeightMm, onSnapshot, views = ALL_VIEWS, fill = false, planNow = false, show3d = 0, emptyAction, behindDialog = false, alone, onAlone, presentTitle }: {
  /** The FloorPlan, drawn by the page (it may allow dragging counters); needed when the views include "plan". */
  plan?: ReactNode
  shop: SceneShop
  library: Library
  unitTypes: UnitTypeOption[]
  /** The editor: single props moved, swapped or removed on the elevation (task D.5). */
  onPlacements?: (wall: number, unit: number, next: Placement[]) => void
  /** Task E.8c: a base dragged on the elevation. */
  onMoveBase?: (wall: number, unit: number, base: number, fromLeftMm: number, placements: Placement[]) => void
  /** Task F.15: the editor's 3D view lets trays and props be dragged (not Walk). */
  onDrag?: GroupDrag
  /** Task F.30: a unit tapped in the editor's 3D view can be dragged, turned, copied and removed. */
  unitMoves?: UnitMoves
  /** Task F.18: the editor's 3D view outlines this unit and picks a unit tapped. */
  pickedUnit?: GroupHit['unit'] | null
  onPick?: (unit: GroupHit['unit'], thing: GroupHit | null) => void
  /** Task F.53: a bare wall tapped in the editor's 3D view, and the wall the view turns to. */
  onWall?: (wall: number) => void
  face?: { wall: number; n: number } | null
  /** Task F.53: Undo and Redo, in sight in every view of the editor. */
  history?: DesignHistory
  /** Walk mode eye height in mm (from the design options). */
  eyeHeightMm: number
  /** Saves a snapshot PNG to the design revision; without it there is no snapshot button. */
  onSnapshot?: (png: Blob) => Promise<void>
  /** The views offered, in order; the first opens. The customer's link has 3D and Walk only (task D.9). */
  views?: DesignView[]
  /** Fills the height it is given (the editor's Workspace preview) instead of a fixed stage height. */
  fill?: boolean
  /** Task E.10: points are being marked on the plan picture, so the 2D plan stays in front. */
  planNow?: boolean
  /** Task F.40: each new number opens the 3D view in this card (walls were just drawn); the person switches freely after. */
  show3d?: number
  /** The editor: a button on the elevation while there are no walls (the plan has its own). */
  emptyAction?: ReactNode
  /** A dialog opened from this card is up: full screen would cover it, so it steps aside until the dialog closes. */
  behindDialog?: boolean
  /** Task F.29: the editor's boxes are hidden and this card has all the room; onAlone shows the button for it. */
  alone?: boolean
  onAlone?: (alone: boolean) => void
  /** Task F.39: shows the Present button; the words on top of the picture (whose shop it is). */
  presentTitle?: string
}) {
  // Task F.39: a design with units opens on the picture people came for.
  const [picked, setView] = useState<DesignView>(() => (views.includes('3d') && (shop.freeUnits?.length || shop.walls.some((w) => w.units?.length)) ? '3d' : views[0]!))
  const [presenting, setPresenting] = useState(false)
  const view = planNow ? 'plan' : picked
  const [fullPicked, setFull] = useState(false)
  const full = fullPicked && !behindDialog
  const [shown3d, setShown3d] = useState(show3d)
  if (show3d !== shown3d) {
    setShown3d(show3d)
    setView('3d')
    setFull(false) // the page's next step is in the boxes beside this card
  }
  const [move, setMove] = useState<'one' | 'row'>('one') // task F.22
  const [snapping, setSnapping] = useState(false)
  const snapshotRef = useRef<TakeSnapshot | null>(null)
  const in3d = view === '3d' || view === 'walk'

  const snap = async () => {
    const take = snapshotRef.current
    if (!take || !onSnapshot) return
    setSnapping(true)
    try {
      const png = await take()
      if (png) await onSnapshot(png)
    } finally {
      setSnapping(false)
    }
  }

  useEffect(() => {
    if (!full) return
    const close = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && setFull(false) // a box that closed on this Esc has already used it
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [full])

  return (
    <Card className={cx(fill && styles.fill, full && styles.full)} data-full={full || undefined}>
      <CardBody className={fill ? styles.fillBody : undefined}>
        <Tabs value={view} onValueChange={(v) => setView(v as DesignView)} className={styles.tabs}>
          <div className={styles.head}>
            <TabsList aria-label="Design view">
              {views.map((v) => <TabsTrigger key={v} value={v}>{VIEW_NAMES[v]}</TabsTrigger>)}
            </TabsList>
            <div className={styles.actions}>
              {history && (
                <>
                  <Button size="sm" variant="secondary" iconOnly icon={<Undo2 />} aria-label="Undo" title="Undo" disabled={!history.undo} onClick={history.onUndo} />
                  <Button size="sm" variant="secondary" iconOnly icon={<Redo2 />} aria-label="Redo" title="Redo" disabled={!history.redo} onClick={history.onRedo} />
                </>
              )}
              {onDrag && view === '3d' && (
                <div className={styles.move}>
                  <span aria-hidden="true">Move:</span>
                  <ChoiceChips size="sm" aria-label="Move in 3D" value={move} onChange={setMove} options={[{ value: 'one', label: 'One prop' }, { value: 'row', label: 'Whole row' }]} />
                </div>
              )}
              {onSnapshot && in3d && (
                <Button size="sm" variant="secondary" icon={<Camera />} loading={snapping} onClick={() => void snap()}>Take snapshot</Button>
              )}
              {presentTitle !== undefined && shop.walls.length > 2 && (
                <Button size="sm" variant="secondary" icon={<Play />} onClick={() => setPresenting(true)}>Present</Button>
              )}
              {onAlone && !full && (
                <Button size="sm" className={alone ? undefined : styles.hideBoxes} variant={alone ? 'primary' : 'secondary'} iconOnly={!alone} icon={alone ? <PanelLeftOpen /> : <PanelLeftClose />}
                  aria-label={alone ? undefined : 'Hide the boxes'} title={alone ? undefined : 'Hide the boxes: a bigger picture'} onClick={() => onAlone(!alone)}>
                  {alone ? 'Show the boxes' : undefined}
                </Button>
              )}
              <Button size="sm" variant={fill && !full ? 'secondary' : 'ghost'} iconOnly={fill && !full} aria-label={fill && !full ? 'Full screen' : undefined} title={fill && !full ? 'Full screen' : undefined} icon={full ? <Minimize2 /> : <Maximize2 />} onClick={() => setFull(!full)}>
                {full ? 'Exit full screen' : fill ? undefined : 'Full screen'}
              </Button>
            </div>
          </div>
          {!presenting && <><TabsContent value="plan" className={cx(styles.body, styles.planBody)}>{plan}</TabsContent>
          <TabsContent value="3d" className={styles.body}>
            <div className={styles.stage}>
              <Suspense fallback={<div className={styles.loading}><Spinner /> Loading the 3D view…</div>}>
                <ShopScene shop={shop} library={library} unitTypes={unitTypes} snapshotRef={snapshotRef} drag={onDrag} unitMoves={unitMoves} wholeRow={move === 'row'} picked={pickedUnit} onPick={onPick} onWall={onWall} face={face} />
              </Suspense>
              {emptyAction && !shop.walls.length && <div className={styles.emptyAction}>{emptyAction}</div>}
            </div>
          </TabsContent>
          <TabsContent value="walk" className={styles.body}>
            <div className={styles.stage}>
              <Suspense fallback={<div className={styles.loading}><Spinner /> Loading the 3D view…</div>}>
                <ShopScene shop={shop} library={library} unitTypes={unitTypes} snapshotRef={snapshotRef} mode="walk" eyeHeightMm={eyeHeightMm} />
              </Suspense>
            </div>
          </TabsContent>
          <TabsContent value="elevation" className={styles.body}>
            <ElevationView walls={shop.walls} library={library} unitTypes={unitTypes} onPlacements={onPlacements} onMoveBase={onMoveBase} emptyAction={emptyAction} />
          </TabsContent></>}
        </Tabs>
        {presenting && <PresentView title={presentTitle ?? ''} shop={shop} library={library} unitTypes={unitTypes} eyeHeightMm={eyeHeightMm} onClose={() => setPresenting(false)} />}
      </CardBody>
    </Card>
  )
}
