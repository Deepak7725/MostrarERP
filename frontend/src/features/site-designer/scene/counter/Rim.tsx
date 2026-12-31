import { useLayoutEffect, useMemo, useRef } from 'react'
import { InstancedMesh, Object3D, type Material } from 'three'
import type { GlassStyle } from '../../../design-library/designLibraryApi'
import type { ScenePiece } from '../../props/props'
import { isBoxCase, M, PANEL, RAIL_D, railHeights } from '../geometry'
import type { Library, SceneUnit } from '../look'
import { CUBE, noRaycast } from '../parts'
import type { Bar } from './lines'
import { LEDGE, levelRegion } from './region'

/** Task K.2b and K.5: an open row of a Dikko board gets a ledge above and below; an open box of a niche case its own frame, so it stands there as one piece. */
export function Rim({ unit, glass, shelf, material, gold }: { unit: SceneUnit; glass: GlassStyle; shelf: number; material: Material; gold: Material }) {
  const r = levelRegion(unit, glass, shelf)
  if (!r) return null
  const [T, D, front] = [LEDGE - 2, unit.depthMm, unit.depthMm / 2] // inside the cuts
  const [mid, across] = [(r.x0 + r.x1) / 2, r.x1 - r.x0]
  const lines = (w: number, h: number, y: number): Bar[] => [[mid, y - h / 2, front + 2, w, 4, 3], [mid, y + h / 2, front + 2, w, 4, 3], [mid - w / 2, y, front + 2, 4, h, 3], [mid + w / 2, y, front + 2, 4, h, 3]]
  const [height, middle] = [r.y1 - r.y0, (r.y0 + r.y1) / 2]
  const bars: Bar[] = isBoxCase(unit, glass)
    ? [[mid, r.y0 - T / 2, 0, across + 2 * T, T, D], [mid, r.y1 + T / 2, 0, across + 2 * T, T, D], [r.x0 - T / 2, middle, 0, T, height, D], [r.x1 + T / 2, middle, 0, T, height, D]]
    : [[0, r.y0 - T / 2, front - PANEL / 2 + 1, unit.widthMm, T, PANEL], [0, r.y1 + T / 2, front - PANEL / 2 + 1, unit.widthMm, T, PANEL]]
  const thin = isBoxCase(unit, glass) ? [...lines(across, height, middle), ...lines(across + 2 * T - 5, height + 2 * T - 5, middle)] : []
  const draw = (list: Bar[], m: Material) => list.map(([x, y, z, w, h, d], i) => <mesh key={i} geometry={CUBE} raycast={noRaycast} receiveShadow position={[x * M, y * M, z * M]} scale={[w * M, h * M, d * M]} material={m} />)
  return <><group>{draw(bars, material)}</group><group>{draw(thin, gold)}</group></>
}

/** Task K.2b: what hangs on a Dikko board hangs by a gold hook from the next rail above it. */
export function Hooks({ unit, glass, pieces, props, material }: { unit: SceneUnit; glass: GlassStyle; pieces: ScenePiece[]; props: Library['props']; material: Material }) {
  const ref = useRef<InstancedMesh>(null)
  const rods = useMemo(() => {
    const rails = railHeights(unit, glass)
    const back = -unit.depthMm / 2 + PANEL + RAIL_D
    const lift = unit.fromFloorMm ?? 0
    return !rails.length ? [] : pieces.flatMap((p): Bar[] => {
      if (!unit.placements[p.hit.placement!]?.shelf) return []
      const [x, z] = [p.position[0] / M, p.position[2] / M]
      const top = p.position[1] / M + (props.find((q) => q.id === p.propId)?.heightMm ?? 0)
      const rail = rails.find((y) => y + lift > top + 8)
      return rail === undefined ? [] : [[x, (rail + lift + top) / 2, z, 5, rail + lift - top + 6, 5], [x, rail + lift + 3, (z + back) / 2, 5, 5, Math.abs(z - back) + 5]]
    })
  }, [unit, glass, pieces, props])
  useLayoutEffect(() => {
    const o = new Object3D()
    rods.forEach(([x, y, z, w, h, d], i) => {
      o.position.set(x * M, y * M, z * M)
      o.scale.set(w * M, h * M, d * M)
      o.updateMatrix()
      ref.current!.setMatrixAt(i, o.matrix)
    })
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true
  }, [rods])
  return rods.length ? <instancedMesh key={rods.length} ref={ref} args={[CUBE, material, rods.length]} raycast={noRaycast} frustumCulled={false} /> : null
}
