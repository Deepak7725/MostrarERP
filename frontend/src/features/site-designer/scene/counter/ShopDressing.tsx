import { useLayoutEffect, useMemo, useRef } from 'react'
import { Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from 'three'
import type { GlassStyle } from '../../../design-library/designLibraryApi'
import { M } from '../geometry'
import type { Look, Paint, SceneUnit } from '../look'
import { CUBE, noRaycast, type GetMaterial } from '../parts'
import { darker, dressing, type Bar } from './lines'

/** Task K.6: the gold lines, doors and plinths of every counter in a shop, all of one colour in one draw, so many counters stay quick. */
export function ShopDressing({ units, look, material }: { units: { unit: SceneUnit; glass: GlassStyle; at: { x: number; z: number; rotationY: number } }[]; look: Look; material: GetMaterial }) {
  const groups = useMemo(() => {
    const all = new Map<string, { paint: Paint; pillar: boolean; at: Matrix4[] }>()
    for (const { unit, glass, at } of units) {
      const lines = dressing(unit, glass)
      const frame = new Matrix4().compose(new Vector3(at.x, (unit.fromFloorMm ?? 0) * M, at.z), new Quaternion().setFromEuler(new Euler(0, at.rotationY, 0)), new Vector3(1, 1, 1))
      const add = (bars: Bar[], paint: Paint, pillar = false) => {
        const key = JSON.stringify([paint, pillar])
        const group = all.get(key) ?? { paint, pillar, at: [] }
        all.set(key, group)
        for (const [x, y, z, w, h, d] of bars) group.at.push(frame.clone().multiply(new Matrix4().makeScale(w * M, h * M, d * M).setPosition(x * M, y * M, z * M)))
      }
      const cabinet = look.paint('cabinet', unit.cabinetColourId)
      add(lines.gold, look.paint('pillar', unit.pillarColourId), true)
      add(lines.seams, darker(cabinet, 0.55))
      add(lines.plinth, darker(cabinet, 0.3))
    }
    return [...all].filter(([, g]) => g.at.length)
  }, [units, look])
  return groups.map(([key, g]) => <Bars key={`${key}${g.at.length}`} at={g.at} material={g.pillar ? material(g.paint, false, 'pillar') : material(g.paint)} />)
}

function Bars({ at, material }: { at: Matrix4[]; material: Material }) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    at.forEach((m, i) => ref.current!.setMatrixAt(i, m))
    ref.current!.instanceMatrix.needsUpdate = true
  }, [at])
  return <instancedMesh ref={ref} args={[CUBE, material, at.length]} raycast={noRaycast} frustumCulled={false} />
}
