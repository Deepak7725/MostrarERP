import { AmbientLight, Box3, DirectionalLight, Mesh, NeutralToneMapping, PerspectiveCamera, Scene, Sphere, WebGLRenderer, type Material, type Object3D } from 'three'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { DesignProp } from '../../../design-library/designLibraryApi'
import { finishMaterial } from '../../../design-library/finish'
import { partOf } from '../../../design-library/propLook'
import { patient } from '../patient'
import { COUNTER_LOOK, makeLook, type Library } from '../look'

const SIZE_PX = 144
export interface ThumbMaker {
  make: (prop: DesignProp, library: Library) => Promise<string>
  dispose: () => void
}

/** One hidden renderer that draws props one after another, each filling its picture, ivory with gold, from the front right. */
export function thumbMaker(): ThumbMaker {
  const gl = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  gl.setSize(SIZE_PX, SIZE_PX, false)
  gl.toneMapping = NeutralToneMapping
  const draco = new DRACOLoader().setDecoderPath('/draco/')
  const loader = patient(new GLTFLoader()).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder).setWithCredentials(true)
  const paints = { body: finishMaterial(COUNTER_LOOK.propBody), metal: finishMaterial({ ...COUNTER_LOOK.propMetal, material: 'Paint' }) } // gold without a room to reflect is black
  const scene = new Scene()
  const [key, edge] = [new DirectionalLight('#FFF4E4', 3), new DirectionalLight('#C3D0FF', 0.8)]
  key.position.set(-3, 3.5, 3)
  edge.position.set(3, 1, -1)
  scene.add(new AmbientLight('#FFFFFF', 1.35), key, edge)
  const camera = new PerspectiveCamera(24, 1, 0.01, 50)
  return {
    make: async (prop, library) => {
      const { scene: model } = await loader.loadAsync(makeLook(library, null).files.model(prop))
      const own: Material[] = []
      model.traverse((o: Object3D) => {
        if (!(o instanceof Mesh)) return
        const material = o.material as Material | Material[]
        own.push(...[material].flat())
        const part = partOf(o.name, [material].flat()[0]?.name, o.parent?.name)
        if (part) o.material = paints[part]
      })
      scene.add(model)
      try {
        const ball = new Box3().setFromObject(model).getBoundingSphere(new Sphere())
        const far = (ball.radius / Math.sin((12 * Math.PI) / 180)) * 0.92 // a prop is slimmer than the ball round it
        camera.position.set(0.42, 0.24, 0.87).normalize().multiplyScalar(far).add(ball.center)
        camera.lookAt(ball.center)
        gl.render(scene, camera)
        return gl.domElement.toDataURL('image/png')
      } finally {
        scene.remove(model)
        model.traverse((o) => { if (o instanceof Mesh) (o.geometry as { dispose: () => void }).dispose() })
        for (const m of own) {
          for (const v of Object.values(m)) if (v && typeof v === 'object' && 'isTexture' in v) (v as unknown as { dispose: () => void }).dispose()
          m.dispose()
        }
      }
    },
    dispose: () => {
      paints.body.dispose()
      paints.metal.dispose()
      draco.dispose()
      gl.dispose()
      gl.forceContextLoss() // at once, so the big picture never has to share its place with an old one
    },
  }
}
