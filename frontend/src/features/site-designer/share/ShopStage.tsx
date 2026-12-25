import { Component, lazy, Suspense, useState, type ReactNode } from 'react'
import { Box, Footprints, Play } from 'lucide-react'
import { Button, Spinner } from '../../../shared/ui'
import { PresentView } from '../scene/PresentView'
import type { Library, SceneShop } from '../scene/look'
import type { UnitTypeOption } from '../siteDesignsApi'
import styles from './SharedDesignPage.module.css'

const ShopScene = lazy(() => import('../scene/ShopScene'))

/** Three.js needs WebGL 2; an old phone, or a browser with it switched off, has none. */
function has3d(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return gl !== null && gl !== undefined
  } catch {
    return false
  }
}

/** The 3D part did not start (no WebGL after all, or the download failed): kind words in place of the app's crash page. */
class Guard extends Component<{ children: ReactNode; instead: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override render = () => (this.state.failed ? this.props.instead : this.props.children)
}

export function StageLoader({ words }: { words: string }) {
  return <div className={styles.wait} role="status"><Spinner size={48} /><p>{words}</p></div>
}

/** The large 3D view of the customer's page, with Walk and Present (task H.10). `heading` stands beside the buttons. */
export function ShopStage({ heading, presentTitle, shop, library, unitTypes, eyeHeightMm }: {
  heading: ReactNode
  presentTitle: string
  shop: SceneShop
  library: Library
  unitTypes: UnitTypeOption[]
  eyeHeightMm: number
}) {
  const [possible] = useState(has3d)
  const [walking, setWalking] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const instead = (
    <div className={styles.wait}>
      <p className={styles.waitTitle}>The 3D view does not open in this browser</p>
      <p>Please try another browser or phone. The design sheet below opens everywhere.</p>
    </div>
  )
  return (
    <>
      <div className={styles.bar}>
        {heading}
        {possible && (
          <div className={styles.views}>
            <Button className={styles.wide} variant="secondary" icon={walking ? <Box /> : <Footprints />} onClick={() => setWalking(!walking)}>{walking ? '3D view' : 'Walk'}</Button>
            {shop.walls.length > 2 && <Button className={`${styles.wide} ${styles.gold}`} icon={<Play />} onClick={() => setPresenting(true)}>Present</Button>}
          </div>
        )}
      </div>
      <div className={styles.stage}>
        {possible ? (
          <Guard instead={instead}>
            {presenting
              ? <PresentView title={presentTitle} shop={shop} library={library} unitTypes={unitTypes} eyeHeightMm={eyeHeightMm} onClose={() => setPresenting(false)} />
              : (
                <Suspense fallback={<StageLoader words="Preparing your shop in 3D…" />}>
                  <ShopScene shop={shop} library={library} unitTypes={unitTypes} mode={walking ? 'walk' : 'orbit'} eyeHeightMm={eyeHeightMm} />
                </Suspense>
              )}
          </Guard>
        ) : instead}
      </div>
    </>
  )
}
