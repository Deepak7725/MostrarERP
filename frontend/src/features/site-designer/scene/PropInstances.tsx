import { Component, Suspense, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { Box3, BoxGeometry, BufferGeometry, Color, InstancedMesh, Material, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { finishMaterial } from '../../design-library/finish'
import { fitScale, partOf } from '../../design-library/propLook'
import type { ScenePiece } from '../props/props'
import type { Look, Paint } from './look'
import { MotionContext } from './pieceMotion'
import { patient } from './patient'
import { redrawShadows } from './shadows'

// Props in the 3D view (task D.5, docs/06 §6): every piece of the same prop and colours is drawn as one instanced mesh per
// model part, so 72 busts cost about the same as one. A prop without a model (or whose model cannot be loaded, for example
// without the library's View right) is a grey block of its real size.

const DRACO_PATH = '/draco/'
const CUBE = new BoxGeometry(1, 1, 1)
const BLOCK = new MeshStandardMaterial({ color: new Color('#9A9A9A'), roughness: 0.8 })

interface Group {
  key: string
  prop: DesignProp
  body: Paint
  metal: Paint
  /** Where each piece stands (its base centre) and which way it faces. */
  matrices: Matrix4[]
  /** Task F.15: each piece's group, in the same order (read from the pressed instance when dragging). */
  hits: ScenePiece['hit'][]
  shadows: boolean
}

/** `shadows` off: the see-through copy of what is dragged (task F.52), or every step would draw all shadows again. */
export function PropInstances({ pieces, props, look, shadows = true }: { pieces: ScenePiece[]; props: DesignProp[]; look: Look; shadows?: boolean }) {
  const groups = useMemo(() => {
    const map = new Map<string, Group>()
    const up = new Vector3(0, 1, 0)
    for (const p of pieces) {
      const prop = props.find((x) => x.id === p.propId)
      if (!prop) continue
      const body = look.paint('propBody', p.bodyColourId)
      const metal = look.paint('propMetal', p.metalColourId)
      const key = `${prop.id}|${prop.version}|${body.hex}|${body.material}|${metal.hex}|${metal.material}`
      const g = map.get(key) ?? { key, prop, body, metal, matrices: [], hits: [], shadows }
      g.matrices.push(new Matrix4().compose(new Vector3(...p.position), new Quaternion().setFromAxisAngle(up, p.rotationY), new Vector3(1, 1, 1)))
      g.hits.push(p.hit)
      map.set(key, g)
    }
    return [...map.values()]
  }, [pieces, props, look, shadows])

  return groups.map((g) => {
    const block = <Block group={g} />
    return g.prop.source === 'Uploaded'
      ? (
        <Fallback key={g.key} fallback={block} again={g.matrices.length} forget={() => useGLTF.clear(look.files.model(g.prop))}>
          <Suspense fallback={<Block group={g} waiting />}>
            <Model group={g} url={look.files.model(g.prop)} />
          </Suspense>
        </Fallback>
      )
      : <Block key={g.key} group={g} />
  })
}

/** A grey block of the prop's real size (L × H × W), standing on its spot. `waiting`: only until its model is here. */
function Block({ group, waiting }: { group: Group; waiting?: boolean }) {
  const { lengthMm, widthMm, heightMm } = group.prop
  const part = useMemo(() => new Matrix4().compose(
    new Vector3(0, (heightMm ?? 100) / 2000, 0), new Quaternion(),
    new Vector3((lengthMm ?? 100) / 1000, (heightMm ?? 100) / 1000, (widthMm ?? 100) / 1000)), [lengthMm, widthMm, heightMm])
  return <Instances geometry={CUBE} material={BLOCK} matrices={group.matrices} part={part} hits={group.hits} shadows={group.shadows} waiting={waiting} />
}

/** The prop's model, scaled evenly to its catalogue height; parts named body / metal take the colours. */
function Model({ group, url }: { group: Group; url: string }) {
  const { scene } = useGLTF(url, DRACO_PATH, true, (loader) => { patient(loader).setWithCredentials(true) }) // cookies also reach a split API address
  const { body, metal, prop } = group
  const motion = useContext(MotionContext)
  const parts = useMemo(() => {
    scene.updateMatrixWorld(true)
    const box = new Box3().setFromObject(scene)
    const size = box.getSize(new Vector3())
    const centre = box.getCenter(new Vector3())
    const s = fitScale(size.y, prop.heightMm)
    // Model → standing on the floor, centred, at the catalogue height.
    const fit = new Matrix4().makeScale(s, s, s).premultiply(new Matrix4().makeTranslation(-centre.x * s, -box.min.y * s, -centre.z * s))
    const paints: MeshStandardMaterial[] = []
    const turned: BufferGeometry[] = []
    const paint = (p: Paint) => {
      const m = finishMaterial(p)
      paints.push(m)
      return m
    }
    const [bodyPaint, metalPaint] = [paint(body), paint(metal)]
    const out: { geometry: BufferGeometry; material: Material; part: Matrix4 }[] = []
    scene.traverse((o: Object3D) => {
      if (!(o instanceof Mesh)) return
      const own = Array.isArray(o.material) ? o.material[0] : o.material
      const which = partOf(o.name, own?.name, o.parent?.name)
      // three.js turns a mirrored mesh the right way round by its own matrix, not by an instance's: seen inside out without this.
      const geometry = o.matrixWorld.determinant() < 0 ? mirrored(o.geometry) : o.geometry
      if (geometry !== o.geometry) turned.push(geometry)
      out.push({ geometry, material: which === 'body' ? bodyPaint : which === 'metal' ? metalPaint : own, part: fit.clone().multiply(o.matrixWorld) })
    })
    return { out, made: [...paints, ...turned], paints }
  }, [scene, body, metal, prop.heightMm])
  useLayoutEffect(() => () => parts.made.forEach((m) => m.dispose()), [parts])
  const row = group.hits[0]?.placement
  useLayoutEffect(() => parts.paints.forEach((m, k) => motion?.wear(`prop${row}.${k}`, m)), [parts, motion, row])
  return parts.out.map((p, k) => <Instances key={k} geometry={p.geometry} material={p.material} matrices={group.matrices} part={p.part} hits={group.hits} shadows={group.shadows} />)
}

/** The same shape with its triangles turned round. */
function mirrored(g: BufferGeometry) {
  const turned = g.clone()
  const index = turned.index
  if (index) for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i)
    index.setX(i, index.getX(i + 1))
    index.setX(i + 1, a)
  }
  return turned
}

/** One instanced mesh: each piece's spot × the part's own place in the model. */
function Instances({ geometry, material, matrices, part, hits, shadows, waiting = false }: { geometry: BufferGeometry; material: Material; matrices: Matrix4[]; part: Matrix4; hits: ScenePiece['hit'][]; shadows: boolean; waiting?: boolean }) {
  const ref = useRef<InstancedMesh>(null)
  const gl = useThree((s) => s.gl)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const m = new Matrix4()
    matrices.forEach((spot, i) => mesh.setMatrixAt(i, m.multiplyMatrices(spot, part)))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    if (shadows) redrawShadows(gl) // a model that has just loaded (task F.31)
  }, [matrices, part, gl, shadows])
  // Task K.2a: while something is on its way, and once more when all of it has arrived.
  const motion = useContext(MotionContext)
  const moved = useRef(false)
  const [m] = useState(() => new Matrix4())
  useFrame(() => {
    const mesh = ref.current
    const moving = !!motion?.moving()
    if (!mesh || !(moving || moved.current)) return
    moved.current = moving
    matrices.forEach((spot, i) => mesh.setMatrixAt(i, m.multiplyMatrices(motion!.at(hits[i]!, spot, !waiting), part)))
    mesh.instanceMatrix.needsUpdate = true
  })
  // A new mesh when the count changes (an instanced mesh's size is fixed).
  return <instancedMesh key={matrices.length} castShadow={!material.transparent} receiveShadow ref={ref} args={[geometry, material, matrices.length]} userData={{ grab: hits }} />
}

/** A model that fails to load (after every try of patient.ts) shows the grey block instead of breaking the 3D view. The failure is not kept: it is asked for again when the browser is back online, when one more is added and at the next visit. */
export class Fallback extends Component<{ fallback: ReactNode; children: ReactNode; again: number; forget: () => void }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  retry = () => { if (this.state.failed) this.setState({ failed: false }) }

  componentDidMount() {
    window.addEventListener('online', this.retry)
  }

  componentWillUnmount() {
    window.removeEventListener('online', this.retry)
  }

  componentDidCatch() {
    this.props.forget()
  }

  componentDidUpdate(before: { again: number }) {
    if (before.again !== this.props.again) this.retry()
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
