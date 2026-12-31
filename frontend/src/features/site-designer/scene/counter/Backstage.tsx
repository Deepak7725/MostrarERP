import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { invalidate, useFrame, useThree } from '@react-three/fiber'
import { Color, Object3D, PMREMGenerator, ShaderMaterial } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { noRaycast } from '../parts'
import type { Region } from './region'
import { stageColours } from './stage'

// Task K.2a: what is round the counter, as on the website's "Plan your counter": a dark glow in the counter's own tint, a warm
// light from the upper left, a cool edge from behind and a room to reflect. The same in light and dark mode.

/** The glow behind the counter; drawn in the picture itself, so a saved picture has it too. */
export function Glow({ hex, calm }: { hex: string; calm: boolean }) {
  const to = useMemo(() => stageColours(hex).map((c) => new Color(c)), [hex])
  const material = useMemo(() => new ShaderMaterial({
    uniforms: { lit: { value: new Color() }, room: { value: new Color() }, edge: { value: new Color() } },
    vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `uniform vec3 lit; uniform vec3 room; uniform vec3 edge; varying vec2 at;
      void main() {
        float d = length((at - vec2(0.0, 0.1)) / vec2(1.2, 1.3));
        vec3 c = mix(mix(lit, room, smoothstep(0.0, 0.52, d)), edge, smoothstep(0.45, 1.15, d));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0; // no bands
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  }), [])
  useEffect(() => () => material.dispose(), [material])
  const first = useRef(true)
  useEffect(() => invalidate(), [to])
  useFrame((_, dt) => {
    const now = ['lit', 'room', 'edge'].map((k) => material.uniforms[k]!.value as Color)
    const k = first.current || calm ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 7)
    first.current = false
    now.forEach((c, i) => c.lerp(to[i]!, k))
    if (now.some((c, i) => Math.abs(c.r - to[i]!.r) + Math.abs(c.g - to[i]!.g) + Math.abs(c.b - to[i]!.b) > 0.001)) invalidate()
  })
  return <mesh material={material} frustumCulled={false} raycast={noRaycast} renderOrder={-10}><planeGeometry args={[2, 2]} /></mesh>
}

/** A small room for gold, glass and velvet to reflect, made on the spot. */
export function Room({ strength }: { strength: number }) {
  const get = useThree((s) => s.get)
  useLayoutEffect(() => {
    const { gl, scene } = get()
    const maker = new PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const cut = gl.clippingPlanes
    gl.clippingPlanes = [] // an open level cuts the counter, not its room
    const made = maker.fromScene(room, 0.04)
    gl.clippingPlanes = cut
    room.dispose()
    maker.dispose()
    scene.environment = made.texture
    return () => {
      scene.environment = null
      made.dispose()
    }
  }, [get])
  useLayoutEffect(() => { get().scene.environmentIntensity = strength }, [get, strength])
  return null
}

/** The warm light with its shadow, just big enough for what is shown (mm), and the cool one behind. */
export function Lights({ box }: { box: Region }) {
  const target = useMemo(() => new Object3D(), [])
  const [x, y, z] = [(box.x0 + box.x1) / 2000, (box.y0 + box.y1) / 2000, (box.z0 + box.z1) / 2000]
  const r = Math.ceil(Math.hypot(box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0) / 2000 * 1.25 * 4) / 4 // steps of 25 cm: a slider rarely makes a new one
  return (
    <>
      <primitive object={target} position={[x, y, z]} />
      <directionalLight position={[x - 1.9 * r, y + 2.2 * r, z + 3.6 * r]} target={target} color="#FFEACB" intensity={2.05} castShadow
        shadow-mapSize={[1024, 1024]} shadow-intensity={0.62} shadow-bias={-0.0004} shadow-normalBias={0.008 * r} shadow-radius={11}>
        <orthographicCamera key={r} attach="shadow-camera" args={[-r, r, r, -r, 0.1, 9 * r]} />
      </directionalLight>
      <directionalLight position={[x + 2.2 * r, y + 1.2 * r, z - 1.6 * r]} target={target} color="#D8DEF6" intensity={1.1} />
      <hemisphereLight args={['#FFF6E8', '#7A6A50', 0.4]} />
    </>
  )
}
