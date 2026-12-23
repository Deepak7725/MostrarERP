import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { useThree } from '@react-three/fiber'
import { Group, Material, Mesh, Object3D } from 'three'
import { redrawShadows } from './shadows'

// Task F.31: soft shadows in the shop's 3D picture. They are drawn again only when something in the shop changed, never
// while the camera only turns or walks, so a big shop turns as fast as before.

/** Everything inside takes shadows; with `cast` it throws them too, except glass and light beams. */
export function Shade({ cast = false, children }: { cast?: boolean; children: ReactNode }) {
  const root = useRef<Group>(null)
  const gl = useThree((s) => s.gl)
  useLayoutEffect(() => {
    root.current?.traverse((o) => {
      if (!(o instanceof Mesh)) return
      o.receiveShadow = true
      o.castShadow = cast && ([o.material].flat() as Material[]).every((m) => !m.transparent)
    })
    redrawShadows(gl)
  }) // after every redraw of the shop: a new unit or prop is in it
  return <group ref={root}>{children}</group>
}

/** The main light, with a shadow picture just big enough for the room. `overhead` (Walk): from the ceiling lights, almost straight down. */
export function Sun({ x, z, span, radius, overhead = false }: { x: number; z: number; span: number; radius: number; overhead?: boolean }) {
  const target = useMemo(() => new Object3D(), [])
  return (
    <>
      <primitive object={target} position={[x, 0, z]} />
      <directionalLight position={overhead ? [x - span * 0.25, span * 1.8, z + span * 0.2] : [x - span * 0.9, span * 1.6, z + span * 0.5]} target={target} color="#FFFAF3" intensity={overhead ? 1.7 : 2} castShadow
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005} shadow-normalBias={0.02} shadow-radius={3}>
        <orthographicCamera key={radius} attach="shadow-camera" args={[-radius, radius, radius, -radius, 0.1, span * 2.1 + radius]} />
      </directionalLight>
    </>
  )
}
