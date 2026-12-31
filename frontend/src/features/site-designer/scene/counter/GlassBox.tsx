import { useEffect, useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute, MeshBasicMaterial } from 'three'
import type { GlassStyle } from '../../../design-library/designLibraryApi'
import { litAt, M } from '../geometry'
import type { SceneUnit } from '../look'
import { CUBE, noRaycast, WARM_LIGHT } from '../parts'
import { levelRegion } from './region'

// Task K.2a: a glass counter opened on its own. The panes themselves would lie over the props and dull them, so the glass is
// shown by its polished edges and by light lying across it.

const EDGE = new MeshBasicMaterial({ color: '#C9DDE8', transparent: true, opacity: 0.6, depthWrite: false })
const SHINE = new MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.07, depthWrite: false, side: 2 })
const [THICK, UNDER_CUT] = [5, 5]

export function GlassBox({ unit, glass, shelf }: { unit: SceneUnit; glass: GlassStyle; shelf: number }) {
  const r = levelRegion(unit, glass, shelf)
  const [w, d, y0, y1] = r ? [unit.widthMm - THICK, unit.depthMm - THICK, r.y0, r.y1 - UNDER_CUT] : [1, 1, 0, 1]
  /** Two slanting bands across the lid and down the front pane. */
  const shine = useMemo(() => {
    const at: number[] = []
    const quad = (...p: [number, number, number][]) => [0, 1, 2, 0, 2, 3].forEach((i) => at.push(...p[i]!.map((v) => v * M)))
    for (const [from, wide] of [[-0.3, 0.13], [-0.13, 0.035]] as const) {
      const [a, b, lean, foot] = [from * w, (from + wide) * w, 0.6 * d, 0.6 * (y1 - y0)]
      quad([a + lean, y1, -d / 2], [b + lean, y1, -d / 2], [b, y1, d / 2], [a, y1, d / 2])
      quad([a, y1, d / 2], [b, y1, d / 2], [b - foot, y0, d / 2], [a - foot, y0, d / 2])
    }
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(at, 3))
  }, [w, d, y0, y1])
  useEffect(() => () => shine.dispose(), [shine])
  if (!r || y1 <= y0 || unit.glassHeightMm <= 0) return null
  const bars: [number, number, number, number, number, number][] = [
    ...[-1, 1].map((s): [number, number, number, number, number, number] => [0, y1, (s * d) / 2, w, THICK, THICK]),
    ...[-1, 1].map((s): [number, number, number, number, number, number] => [(s * w) / 2, y1, 0, THICK, THICK, d]),
    ...[-1, 1].flatMap((s) => [-1, 1].map((t): [number, number, number, number, number, number] => [(s * w) / 2, (y0 + y1) / 2, (t * d) / 2, THICK, y1 - y0, THICK])),
  ]
  return (
    <group>
      {bars.map(([x, y, z, bw, bh, bd], i) => (
        <mesh key={i} geometry={CUBE} raycast={noRaycast} position={[x * M, y * M, z * M]} scale={[bw * M, bh * M, bd * M]} material={i === 1 && litAt(unit, shelf) ? WARM_LIGHT : EDGE} renderOrder={1} />
      ))}
      <mesh geometry={shine} material={SHINE} raycast={noRaycast} renderOrder={1} />
    </group>
  )
}
