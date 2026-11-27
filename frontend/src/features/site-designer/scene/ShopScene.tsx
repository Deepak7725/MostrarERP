import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { CameraControls, Environment, Lightformer } from '@react-three/drei'
import { BoxGeometry, Color, Group, Material, MeshStandardMaterial, RepeatWrapping, Shape, SRGBColorSpace, Texture, TextureLoader } from 'three'
import { House, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '../../../shared/ui'
import { backdropImageUrl, type Backdrop } from '../../design-library/designLibraryApi'
import { lookOf } from '../../design-library/propLook'
import { tracePlan } from '../plan/plan'
import type { UnitTypeOption } from '../siteDesignsApi'
import {
  cornerReach, holesOf, M, placeFreeUnit, placeWallPiece, placeWallUnit, unitParts, wallPieces, type Placed, type UnitPart,
} from './geometry'
import { makeLook, type Library, type Look, type Paint, type SceneShop, type SceneUnit } from './look'
import { PropInstances } from './PropInstances'
import { scenePieces } from '../props/props'
import styles from './ShopScene.module.css'

// The 3D view of a shop design (task D.4, docs/06 §6). Loaded lazily (its own chunk with Three.js). Everything is
// generated from the mm numbers. Decided 27 Nov 2026: a "dollhouse" orbit view with no ceiling, the walls between the
// camera and the room cut low; one finger turns, two fingers zoom and pan, and every move also has a button.

export interface ShopSceneProps {
  shop: SceneShop
  library: Library
  unitTypes: UnitTypeOption[]
}

/** Walls facing the camera are cut down to this height (mm). */
const CUT_MM = 120
/** A turn button turns this much. */
const TURN = Math.PI / 8

/** One shared 1 m cube, scaled per box. */
const CUBE = new BoxGeometry(1, 1, 1)

/** A design token's colour (the background follows light and dark mode). */
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

type GetMaterial = (paint: Paint) => Material

export default function ShopScene({ shop, library, unitTypes }: ShopSceneProps) {
  const look = useMemo(() => makeLook(library, shop.themeId), [library, shop.themeId])
  const plan = useMemo(() => tracePlan(shop.walls), [shop.walls])
  const controls = useRef<CameraControls>(null)
  const material = useMaterials()
  const pieces = useMemo(() => scenePieces(shop, unitTypes, library.props), [shop, unitTypes, library.props])

  const { minX, minY, maxX, maxY } = plan.bounds
  const span = Math.max(maxX - minX, maxY - minY, 3000) * M
  const centre = { x: ((minX + maxX) / 2) * M, z: ((minY + maxY) / 2) * M }
  // Start from the front of the room (the far side from the first wall), above and a little to the side.
  const home = useMemo(() => [centre.x + span * 0.25, span * 0.75, maxY * M + span * 0.55, centre.x, 0.8, centre.z] as const, [centre.x, centre.z, span, maxY])
  const reset = useCallback(() => void controls.current?.setLookAt(...home, true), [home])

  // To the starting view when the controls first exist, and again when the room's size changes a lot (a new wall,
  // another design), not on every keystroke.
  const roomKey = `${Math.round(span)}:${Math.round(centre.x)}:${Math.round(centre.z)}`
  const framed = useRef<string | null>(null)
  const attach = useCallback((c: CameraControls | null) => {
    controls.current = c
    if (c && framed.current !== roomKey) {
      framed.current = roomKey
      void c.setLookAt(...home, false)
    }
  }, [roomKey, home])

  return (
    <div className={styles.scene}>
      <Canvas
        role="img"
        aria-label="3D view of the shop. Drag to turn, pinch or scroll to zoom, or use the buttons."
        dpr={[1, 1.75]}
        camera={{ fov: 45, near: 0.05, far: 500, position: [home[0], home[1], home[2]] }}
      >
        <color attach="background" args={[token('--sunken') || '#EEEEEE']} />
        <hemisphereLight args={['#FFFFFF', '#8A8378', 1.4]} />
        <directionalLight position={[centre.x + span, span * 1.5, centre.z + span]} intensity={1.6} />
        <directionalLight position={[centre.x - span, span, centre.z - span * 0.5]} intensity={0.5} />
        {/* A soft studio made on the spot (no download), so metal and acrylic have something to reflect. */}
        <Environment resolution={64} frames={1}>
          <color attach="background" args={['#C8C4BC']} />
          <Lightformer intensity={2} position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[10, 10, 1]} />
          <Lightformer intensity={1} position={[0, 1, -5]} scale={[10, 2, 1]} />
          <Lightformer intensity={1} position={[-5, 1, 0]} rotation={[0, Math.PI / 2, 0]} scale={[10, 2, 1]} />
        </Environment>
        <Floor shop={shop} look={look} material={material} />
        <Walls shop={shop} look={look} material={material} />
        {shop.walls.map((w, i) =>
          w.units.map((u, j) => {
            const p = placeWallUnit(plan.points[i]!, plan.points[i + 1]!, u.fromLeftMm, u.widthMm, u.depthMm)
            const pillar = u.pillarAfterMm > 0 ? placeWallUnit(plan.points[i]!, plan.points[i + 1]!, u.fromLeftMm + u.widthMm, u.pillarAfterMm, u.depthMm) : null
            return (
              <group key={`w${i}-${j}`}>
                <Unit unit={u} at={p} look={look} material={material} unitTypes={unitTypes} />
                {pillar && (
                  <mesh geometry={CUBE} position={[pillar.x, (u.heightMm * M) / 2, pillar.z]} rotation={[0, pillar.rotationY, 0]}
                    scale={[u.pillarAfterMm * M, u.heightMm * M, u.depthMm * M]} material={material(look.paint('pillar', u.pillarColourId))} />
                )}
              </group>
            )
          }),
        )}
        {shop.freeUnits.map((u, j) => (
          <Unit key={`f${j}`} unit={u} at={placeFreeUnit(u.xMm, u.yMm, u.rotationDegrees)} look={look} material={material} unitTypes={unitTypes} />
        ))}
        <PropInstances pieces={pieces} props={library.props} look={look} />
        <CameraControls ref={attach} makeDefault minDistance={0.5} maxDistance={span * 4} maxPolarAngle={Math.PI / 2 - 0.05} dollyToCursor />
      </Canvas>
      <div className={styles.controls}>
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCcw />} aria-label="Turn left" onClick={() => void controls.current?.rotate(-TURN, 0, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCw />} aria-label="Turn right" onClick={() => void controls.current?.rotate(TURN, 0, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<ZoomIn />} aria-label="Zoom in" onClick={() => void controls.current?.dolly(span * 0.15, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<ZoomOut />} aria-label="Zoom out" onClick={() => void controls.current?.dolly(-span * 0.15, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<House />} aria-label="Back to the starting view" onClick={reset} />
      </div>
    </div>
  )
}

/** One material per palette colour and material type, shared by every box that uses it, freed when the view closes. */
function useMaterials(): GetMaterial {
  const [cache] = useState(() => new Map<string, MeshStandardMaterial>())
  useEffect(() => () => cache.forEach((m) => m.dispose()), [cache])
  return useCallback((paint: Paint) => {
    const key = `${paint.hex}|${paint.material}`
    let m = cache.get(key)
    if (!m) {
      const l = lookOf(paint.material)
      m = new MeshStandardMaterial({ color: new Color(paint.hex), roughness: l.roughness, metalness: l.metalness, transparent: l.opacity < 1, opacity: l.opacity, depthWrite: l.opacity >= 1 })
      cache.set(key, m)
    }
    return m
  }, [cache])
}

function Floor({ shop, look, material }: { shop: SceneShop; look: Look; material: GetMaterial }) {
  const points = tracePlan(shop.walls).points
  const shape = useMemo(() => {
    if (points.length < 4) return null
    const s = new Shape()
    points.forEach((p, i) => (i === 0 ? s.moveTo(p.x * M, -p.y * M) : s.lineTo(p.x * M, -p.y * M)))
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redrawn when a corner moves
  }, [JSON.stringify(points)])
  if (!shape) return null
  const floor = material(look.paint('floor', shop.floorColourId))
  return (
    // Drawn on x, -y and laid flat face up, so the plan's y becomes the scene's z.
    <mesh rotation={[-Math.PI / 2, 0, 0]} material={floor}>
      <shapeGeometry args={[shape]} />
    </mesh>
  )
}

/** Every wall with its holes, and pillar openings standing in front of it. Walls between the camera and the room are cut low. */
function Walls({ shop, look, material }: { shop: SceneShop; look: Look; material: GetMaterial }) {
  const plan = tracePlan(shop.walls)
  const T = shop.wallThicknessMm
  const groups = useRef<(Group | null)[]>([])
  const walls = shop.walls.map((w, i) => {
    const [a, b] = [plan.points[i]!, plan.points[i + 1]!]
    const prev = shop.walls[(i - 1 + shop.walls.length) % shop.walls.length]!
    const closesHere = i > 0 || plan.closes
    const pieces = wallPieces(w.lengthMm, w.heightMm, holesOf(w.lengthMm, w.heightMm, w.openings)).map((r) =>
      placeWallPiece(a, b, r, T, closesHere ? cornerReach(T, prev.cornerDegrees) : 0, i < shop.walls.length - 1 || plan.closes ? cornerReach(T, w.cornerDegrees) : 0, w.lengthMm),
    )
    const pillars = w.openings.filter((o) => o.type === 'Pillar').map((o) => {
      const top = o.heightMm === null ? w.heightMm : o.fromFloorMm + o.heightMm
      const p = placeWallUnit(a, b, o.fromLeftMm, o.widthMm, T)
      return { position: [p.x, ((o.fromFloorMm + top) / 2) * M, p.z], size: [o.widthMm * M, (top - o.fromFloorMm) * M, T * M], rotationY: p.rotationY } as Placed
    })
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { wall: w, pieces, pillars, mid: { x: ((a.x + b.x) / 2) * M, z: ((a.y + b.y) / 2) * M }, out: { x: (b.y - a.y) / len, z: -(b.x - a.x) / len } }
  })

  useFrame(({ camera }) => {
    walls.forEach((w, i) => {
      const g = groups.current[i]
      if (!g) return
      const facing = (camera.position.x - w.mid.x) * w.out.x + (camera.position.z - w.mid.z) * w.out.z > 0
      g.scale.y = facing && w.wall.heightMm > CUT_MM ? CUT_MM / w.wall.heightMm : 1
    })
  })

  return walls.map((w, i) => {
    const paint = material(look.paint('wall', w.wall.colourId, shop.wallColourId))
    return (
      <group key={i} ref={(g) => void (groups.current[i] = g)}>
        {[...w.pieces, ...w.pillars].map((p, k) => (
          <mesh key={k} geometry={CUBE} position={p.position} rotation={[0, p.rotationY, 0]} scale={p.size} material={paint} />
        ))}
      </group>
    )
  })
}

function Unit({ unit, at, look, material, unitTypes }: {
  unit: SceneUnit
  at: { x: number; z: number; rotationY: number }
  look: Look
  material: GetMaterial
  unitTypes: UnitTypeOption[]
}) {
  const glass = unitTypes.find((t) => t.id === unit.unitTypeId)?.glass ?? 'Front'
  const parts = useMemo(() => unitParts(unit, glass), [unit, glass])
  const backdrop = look.backdrop(unit.backdropId)
  const panel = parts.find((p) => p.part === 'back')
  const picture = useBackdrop(backdrop, panel ? panel.size[0] / M : 0, panel ? panel.size[1] / M : 0)

  const paints: Record<UnitPart, Paint> = {
    cabinet: look.paint('cabinet', unit.cabinetColourId),
    back: look.paint('back'),
    deck: look.paint('back'),
    shelf: look.paint('shelf', unit.shelfColourId),
    glass: look.paint('glass', unit.glassColourId),
    board: look.paint('board', unit.boardColourId),
    pillar: look.paint('pillar', unit.pillarColourId),
  }
  return (
    <group position={[at.x, 0, at.z]} rotation={[0, at.rotationY, 0]}>
      {parts.map((p, k) => (
        <mesh key={k} geometry={CUBE} position={p.position} scale={p.size} material={p.part === 'back' && picture ? picture : material(paints[p.part])} renderOrder={p.part === 'glass' ? 1 : 0} />
      ))}
    </group>
  )
}

/** A backdrop picture as the back panel's material: stretched to the panel, or repeated every W × H mm. Null until loaded or if it fails. */
function useBackdrop(backdrop: Backdrop | null, panelWidthMm: number, panelHeightMm: number) {
  const url = backdrop ? backdropImageUrl(backdrop) : null
  const [texture, setTexture] = useState<{ url: string; tex: Texture } | null>(null)
  useEffect(() => {
    if (!url) return
    let alive = true
    let loaded: Texture | null = null
    new TextureLoader().load(url, (tex) => {
      loaded = tex
      tex.colorSpace = SRGBColorSpace
      if (alive) setTexture({ url, tex })
      else tex.dispose()
    }, undefined, () => alive && setTexture(null)) // no picture (missing or no right to see it): the plain back panel colour
    return () => {
      alive = false
      loaded?.dispose()
    }
  }, [url])

  const [rw, rh] = [backdrop?.repeatWidthMm ?? null, backdrop?.repeatHeightMm ?? null]
  const made = useMemo(() => {
    if (!texture || texture.url !== url) return null
    const tex = texture.tex.clone()
    if (rw && rh && panelWidthMm > 0 && panelHeightMm > 0) {
      tex.wrapS = tex.wrapT = RepeatWrapping
      tex.repeat.set(panelWidthMm / rw, panelHeightMm / rh)
    }
    tex.needsUpdate = true
    return new MeshStandardMaterial({ map: tex, roughness: 0.9 })
  }, [texture, url, rw, rh, panelWidthMm, panelHeightMm])
  useEffect(() => () => {
    made?.map?.dispose()
    made?.dispose()
  }, [made])
  return made
}
