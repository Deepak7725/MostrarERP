import { useEffect, useRef, useState } from 'react'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { usePropThumb } from '../scene/counter/thumbs'
import type { Library } from '../scene/look'
import { attachmentUrl } from '../../../shared/records/recordsApi'
import type { SceneBase } from '../scene/bases'
import type { SceneTray } from '../scene/trays'
import type { BackPanel } from '../siteDesignsApi'
import styles from './Counter.module.css'

// The small pictures on the counter's tiles (task K.2a): the product's own photo, else one made from its 3D model; till that is there (and for bases and trays) a drawing in its real proportions.

/** Sizes (mm) into a 60 × 44 box, never bigger than a big bust would be. */
const scaled = (w: number, h: number, most = 0) => Math.min(48 / Math.max(w, most), 36 / Math.max(h, most))

export function PropPicture({ prop, library }: { prop: DesignProp; library: Library }) {
  const [lost, setLost] = useState(false) // the photo's file is gone
  return prop.photoId && !lost ? <img src={attachmentUrl(prop.photoId)} alt="" loading="lazy" onError={() => setLost(true)} /> : <PropThumb prop={prop} library={library} />
}

function PropThumb({ prop, library }: { prop: DesignProp; library: Library }) {
  const [seen, setSeen] = useState(() => !('IntersectionObserver' in window))
  const spot = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (seen || !spot.current) return
    const watch = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) setSeen(true) }, { rootMargin: '200px' })
    watch.observe(spot.current)
    return () => watch.disconnect()
  }, [seen])
  const thumb = usePropThumb(prop, library, seen) // the models of the tiles further down wait till they are scrolled to
  if (thumb) return <img src={thumb} alt="" />
  const [w, h] = [prop.lengthMm ?? 100, prop.heightMm ?? 100]
  const s = scaled(w, h)
  const [x, y] = [(w * s) / 2, h * s]
  return (
    <svg ref={spot} viewBox="-30 -40 60 44">
      {h > w * 0.9 ? <path className={styles.drawn} d={`M${-x} 0 L${-x} ${-y * 0.35} L${-x * 0.35} ${-y * 0.65} L${-x * 0.35} ${-y} L${x * 0.35} ${-y} L${x * 0.35} ${-y * 0.65} L${x} ${-y * 0.35} L${x} 0 Z`} /> : <rect className={styles.drawn} x={-x} y={-y} width={2 * x} height={y} rx="2" />}
    </svg>
  )
}

export function BasePicture({ base: b }: { base: Pick<SceneBase, 'shape' | 'widthMm' | 'heightMm' | 'tiers' | 'stepMm'> }) {
  const s = scaled(b.widthMm, b.heightMm, 500)
  const h = Math.max(5, b.heightMm * s) / b.tiers
  const rx = b.shape === 'Rectangle' ? 0 : 3
  return (
    <svg viewBox="-30 -30 60 34">
      {Array.from({ length: b.tiers }, (_, t) => { const w = Math.max(6, (b.widthMm - 2 * b.stepMm * t) * s); return <rect key={t} className={styles.drawn} x={-w / 2} y={-(t + 1) * h} width={w} height={h} rx={rx} /> })}
    </svg>
  )
}

export function TrayPicture({ tray: t }: { tray: Pick<SceneTray, 'widthMm' | 'depthMm' | 'rows' | 'columns'> }) {
  const s = scaled(t.widthMm, t.depthMm)
  const [w, h] = [t.widthMm * s, t.depthMm * s]
  return (
    <svg viewBox="-30 -22 60 44">
      <rect className={styles.drawn} x={-w / 2} y={-h / 2} width={w} height={h} rx="1.5" />
      {Array.from({ length: t.rows * t.columns }, (_, i) => (
        <rect key={i} className={styles.pad} x={-w / 2 + ((i % t.columns) + 0.15) * (w / t.columns)} y={-h / 2 + (Math.floor(i / t.columns) + 0.15) * (h / t.rows)} width={(w / t.columns) * 0.7} height={(h / t.rows) * 0.7} rx="0.5" />
      ))}
    </svg>
  )
}

const arch = (x: number, w: number, h: number) => `M${x - w / 2} 20 V${20 - h + w / 2} A${w / 2} ${w / 2} 0 0 1 ${x + w / 2} ${20 - h + w / 2} V20 Z`
export function PanelPicture({ panel }: { panel: BackPanel }) {
  return (
    <svg viewBox="-30 -22 60 44">
      <path className={styles.floorLine} d="M-28 20 H28" />
      {panel === 'Arch' && <path className={styles.drawn} d={arch(0, 28, 36)} />}
      {panel === 'ThreeArches' && [-17, 0, 17].map((x) => <path key={x} className={styles.drawn} d={arch(x, 15, x ? 28 : 36)} />)}
      {panel === 'Fluted' && Array.from({ length: 9 }, (_, i) => <rect key={i} className={styles.drawn} x={-24 + i * 5.4} y="-14" width="4" height="34" rx="2" />)}
      {panel === 'None' && <path className={styles.floorLine} d="M-8 -8 L8 8 M8 -8 L-8 8" />}
    </svg>
  )
}
