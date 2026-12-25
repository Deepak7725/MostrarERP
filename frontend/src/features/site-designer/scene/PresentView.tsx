import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Dialog } from 'radix-ui'
import { Pause, Play, X } from 'lucide-react'
import { useReturnFocus } from '../../../shared/hooks/useReturnFocus'
import { Button, Spinner } from '../../../shared/ui'
import type { UnitTypeOption } from '../siteDesignsApi'
import type { Library, SceneShop } from './look'
import styles from './PresentView.module.css'

const ShopScene = lazy(() => import('./ShopScene'))

/**
 * Task F.39: Present. The shop alone on the whole screen; the camera tours it by itself until someone touches the picture,
 * who then walks from that spot. Play starts the tour again. For the customer: no sizes, prices or tabs.
 */
export function PresentView({ title, shop, library, unitTypes, eyeHeightMm, onClose }: {
  title: string
  shop: SceneShop
  library: Library
  unitTypes: UnitTypeOption[]
  eyeHeightMm: number
  onClose: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const giveFocusBack = useReturnFocus(true)
  // Someone who asked their device for less movement starts standing still.
  const [playing, setPlaying] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

  // The browser's own bars go too where it allows that (not on an iPhone); leaving that full screen closes Present.
  useEffect(() => {
    const el = box.current
    const left = () => { if (!document.fullscreenElement) onClose() }
    void el?.requestFullscreen?.().catch(() => undefined)
    document.addEventListener('fullscreenchange', left)
    return () => {
      document.removeEventListener('fullscreenchange', left)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, [])

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        {/* Stops the page behind from scrolling. */}
        <Dialog.Overlay />
        <Dialog.Content ref={box} className={styles.present} aria-describedby={undefined} onCloseAutoFocus={giveFocusBack}>
          <Suspense fallback={<div className={styles.loading}><Spinner /> Loading the shop…</div>}>
            <ShopScene shop={shop} library={library} unitTypes={unitTypes} mode="walk" eyeHeightMm={eyeHeightMm} touring={playing} onTakeOver={() => setPlaying(false)} />
          </Suspense>
          <div className={styles.top}>
            <div className={styles.words}>
              <Dialog.Title className={styles.title}>{title}</Dialog.Title>
              <p className={styles.note}>{playing && 'Touch the picture to look around yourself. '}Ceiling lights are for the picture only.</p>
            </div>
            <div className={styles.buttons}>
              <Button variant="secondary" icon={playing ? <Pause /> : <Play />} onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play tour'}</Button>
              <Button variant="secondary" iconOnly icon={<X />} aria-label="Close" title="Close" onClick={onClose} />
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
