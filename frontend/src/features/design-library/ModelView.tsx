import { useEffect, useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { Bounds, Grid, OrbitControls, useGLTF } from '@react-three/drei'
import { Box3, Color, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import type { Material } from './designLibraryApi'
import { fitScale, lookOf, partOf } from './propLook'

// The 3D view of one prop (task D.1b, docs/06 §5.2). Loaded lazily, so Three.js stays out of the other pages.

export interface PartColour {
  hex: string
  material: Material
}

export interface ModelViewProps {
  /** The prop's .glb; null draws the grey block that stands in until it has a model. */
  url: string | null
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  body?: PartColour
  metal?: PartColour
}

/** Draco-compressed models are decoded with the copy in public/draco (no outside CDN). */
const DRACO_PATH = '/draco/'

/** A design token's colour, so the 3D view follows light and dark mode. */
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

export default function ModelView({ url, lengthMm, widthMm, heightMm, body, metal }: ModelViewProps) {
  return (
    <Canvas camera={{ position: [0.5, 0.45, 0.8], fov: 35 }} dpr={[1, 2]}>
      <hemisphereLight intensity={1.2} />
      <directionalLight position={[2, 4, 3]} intensity={2} />
      <directionalLight position={[-3, 2, -2]} intensity={0.6} />
      <Bounds fit clip observe margin={1.3}>
        {url ? (
          <Model url={url} heightMm={heightMm} body={body} metal={metal} />
        ) : (
          <mesh position={[0, (heightMm ?? 100) / 2000, 0]}>
            <boxGeometry args={[(lengthMm ?? 100) / 1000, (heightMm ?? 100) / 1000, (widthMm ?? 100) / 1000]} />
            <meshStandardMaterial color={token('--neutral')} roughness={0.9} />
          </mesh>
        )}
      </Bounds>
      {/* 1 cm squares with a stronger line every 10 cm, to judge the real size. */}
      <Grid infiniteGrid cellSize={0.01} sectionSize={0.1} cellColor={token('--line')} sectionColor={token('--line-strong')} fadeDistance={2} />
      <OrbitControls makeDefault />
    </Canvas>
  )
}

function Model({ url, heightMm, body, metal }: Omit<ModelViewProps, 'lengthMm' | 'widthMm' | 'url'> & { url: string }) {
  const { scene } = useGLTF(url, DRACO_PATH, true, (loader) => { loader.setWithCredentials(true) }) // cookies also reach a split API address
  const [bodyHex, bodyMaterial, metalHex, metalMaterial] = [body?.hex, body?.material, metal?.hex, metal?.material]

  const { object, made } = useMemo(() => {
    const copy = scene.clone(true)
    const created: MeshStandardMaterial[] = []
    const paint = (hex: string | undefined, material: Material | undefined) => {
      if (!hex || !material) return null
      const look = lookOf(material)
      const m = new MeshStandardMaterial({ color: new Color(hex), roughness: look.roughness, metalness: look.metalness, transparent: look.opacity < 1, opacity: look.opacity })
      created.push(m)
      return m
    }

    copy.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const list = Array.isArray(o.material) ? o.material : [o.material]
      const next = list.map((m) => {
        const part = partOf(o.name, m.name, o.parent?.name)
        return (part === 'body' ? paint(bodyHex, bodyMaterial) : part === 'metal' ? paint(metalHex, metalMaterial) : null) ?? m
      })
      o.material = Array.isArray(o.material) ? next : next[0]
    })

    // Scaled evenly to the catalogue height, standing on the floor in the middle.
    const box = new Box3().setFromObject(copy)
    const size = box.getSize(new Vector3())
    const centre = box.getCenter(new Vector3())
    const s = fitScale(size.y, heightMm)
    copy.scale.setScalar(s)
    copy.position.set(-centre.x * s, -box.min.y * s, -centre.z * s)
    return { object: copy, made: created }
  }, [scene, heightMm, bodyHex, bodyMaterial, metalHex, metalMaterial])

  useEffect(() => () => made.forEach((m) => m.dispose()), [made])
  return <primitive object={object} />
}
