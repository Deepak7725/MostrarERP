import type { Material } from 'three'
import type { GlassStyle } from '../../../design-library/designLibraryApi'
import { M } from '../geometry'
import type { Paint, SceneUnit } from '../look'
import { CUBE, noRaycast, type GetMaterial } from '../parts'
import { darker, dressing, type Bar } from './lines'

// Task K.2a: what makes the cabinet look like joinery on the dark stage: a thin gold line round the opening and along the shelves,
// quiet doors on a plain base, a plinth. Only drawn, never priced; drawers win over doors.

export function Dressing({ unit, glass, gold, cabinet, material }: { unit: SceneUnit; glass: GlassStyle; gold: Material; cabinet: Paint; material: GetMaterial }) {
  const lines = dressing(unit, glass)
  const draw = (bars: Bar[], paint: Material) => bars.map(([x, y, z, w, h, d], i) => (
    <mesh key={i} geometry={CUBE} raycast={noRaycast} receiveShadow position={[x * M, y * M, z * M]} scale={[w * M, h * M, d * M]} material={paint} />
  ))
  return (
    <group position={[0, (unit.fromFloorMm ?? 0) * M, 0]}>
      <group>{draw(lines.gold, gold)}</group>
      <group>{draw(lines.seams, material(darker(cabinet, 0.55)))}</group>
      <group>{draw(lines.plinth, material(darker(cabinet, 0.3)))}</group>
    </group>
  )
}
