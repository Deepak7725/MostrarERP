import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bounds, CameraControls, Environment, Grid, Lightformer, OrbitControls } from '@react-three/drei'
import { BackSide, BoxGeometry, CanvasTexture, Color, DoubleSide, ExtrudeGeometry, FrontSide, Group, InstancedMesh, Material, Matrix4, MeshStandardMaterial, NearestFilter, Path, RepeatWrapping, Shape, SphereGeometry, SRGBColorSpace, Texture, TextureLoader, Vector2 } from 'three'
import type { GlassStyle } from '../../design-library/designLibraryApi'
import { House, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '../../../shared/ui'
import { lookOf } from '../../design-library/propLook'
import { floorPattern, tracePlan, type Point } from '../plan/plan'
import type { UnitTypeOption } from '../siteDesignsApi'
import {
  ARCH_TRIM, archOf, cornerReach, GLASS, headingOf, hexInner, hexPoints, holeOf, holesOf, insetCorners, isWallType, M, openingOf, outlineSlabs, PANEL, panelGrid, placeFreeUnit, placeWallPiece, placeWallUnit, unitParts, wallPieces,
  type Arch, type Placed, type SceneUnitShape, type UnitPart,
} from './geometry'
import { makeLook, type Library, type Look, type Paint, type SceneBackdrop, type SceneFiles, type SceneShop, type SceneUnit } from './look'
import { markReference } from './watermark'
import { PropInstances } from './PropInstances'
import { scenePieces } from '../props/props'
import { WalkControls, WalkPad } from './WalkControls'
import { useWalkInput } from './useWalkInput'
import styles from './ShopScene.module.css'

// The 3D view of a shop design (task D.4, docs/06 §6). Loaded lazily (its own chunk with Three.js). Everything is
// generated from the mm numbers. Decided 27 Nov 2026: a "dollhouse" orbit view with no ceiling, the walls between the
// camera and the room cut low; one finger turns, two fingers zoom and pan, and every move also has a button.
// Task D.6 adds walk mode (first person at the eye height, ceiling on, see WalkControls) and snapshots.

/** Draws the current view and returns it as a PNG (task D.6). */
export type TakeSnapshot = () => Promise<Blob | null>

export interface ShopSceneProps {
  shop: SceneShop
  library: Library
  unitTypes: UnitTypeOption[]
  /** "orbit" (the dollhouse, default) or "walk" (first person). */
  mode?: 'orbit' | 'walk'
  /** Walk mode eye height (Design library, default 1600). */
  eyeHeightMm?: number
  /** Filled with a function that takes a snapshot of this view. */
  snapshotRef?: RefObject<TakeSnapshot | null>
}

/** Walls facing the camera are cut down to this height (mm). */
const CUT_MM = 120
/** A turn button turns this much. */
const TURN = Math.PI / 8

/** One shared 1 m cube, scaled per box. */
const CUBE = new BoxGeometry(1, 1, 1)
/** Task D.14: one shared mirror (a shiny silver that picks up the room's light, not a true reflection) and one warm-white light strip. */
const MIRROR = new MeshStandardMaterial({ color: new Color('#F2F5F7'), metalness: 1, roughness: 0.02 })
const LIGHT = new MeshStandardMaterial({ color: new Color('#FFD27A'), emissive: new Color('#FFB547'), emissiveIntensity: 1.2, toneMapped: false })
const GAP = new MeshStandardMaterial({ color: new Color('#2A2622'), roughness: 0.9 })
/** Task D.18: pendant shades (brass, seen from inside too), their bulbs and cords; one dome and one ball shared by all. */
const BRASS = new MeshStandardMaterial({ color: new Color('#B8893B'), metalness: 0.9, roughness: 0.3, side: DoubleSide })
const CORD = new MeshStandardMaterial({ color: new Color('#2A2622'), roughness: 0.8 })
const DOME = new SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2)
const BALL = new SphereGeometry(1, 16, 12)
/** Pendant shade radius and height, cove strip width and thickness (mm). */
const [SHADE, COVE] = [160, 40]

/** A design token's colour (the background follows light and dark mode). */
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

type GetMaterial = (paint: Paint, back?: boolean) => Material

export default function ShopScene({ shop, library, unitTypes, mode = 'orbit', eyeHeightMm = 1600, snapshotRef }: ShopSceneProps) {
  const walking = mode === 'walk'
  const walk = useWalkInput()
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
    <div className={styles.scene} {...(walking ? walk.surface : {})}>
      <Canvas
        role="img"
        aria-label={walking
          ? 'Walk through the shop. Move with the stick or the W A S D and arrow keys; drag to look around.'
          : '3D view of the shop. Drag to turn, pinch or scroll to zoom, or use the buttons.'}
        dpr={[1, 1.75]}
        camera={walking ? { fov: 70, near: 0.05, far: 500 } : { fov: 45, near: 0.05, far: 500, position: [home[0], home[1], home[2]] }}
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
        {walking && <Floor shop={shop} look={look} material={material} ceiling />}
        <Walls shop={shop} look={look} material={material} cut={!walking} />
        <Pendants shop={shop} />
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
        {walking
          ? <WalkControls walls={shop.walls} eyeHeightMm={eyeHeightMm} inputRef={walk.inputRef} />
          : <CameraControls ref={attach} makeDefault minDistance={0.5} maxDistance={span * 4} maxPolarAngle={Math.PI / 2 - 0.05} dollyToCursor />}
        {snapshotRef && <Snapshotter targetRef={snapshotRef} />}
      </Canvas>
      {walking ? <WalkPad inputRef={walk.inputRef} /> : <div className={styles.controls}>
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCcw />} aria-label="Turn left" onClick={() => void controls.current?.rotate(-TURN, 0, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCw />} aria-label="Turn right" onClick={() => void controls.current?.rotate(TURN, 0, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<ZoomIn />} aria-label="Zoom in" onClick={() => void controls.current?.dolly(span * 0.15, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<ZoomOut />} aria-label="Zoom out" onClick={() => void controls.current?.dolly(-span * 0.15, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<House />} aria-label="Back to the starting view" onClick={reset} />
      </div>}
    </div>
  )
}

/**
 * Task D.12: one unit on its own, redrawn as its box changes (unit type box, list View, Site designer unit box).
 * Drawn by the same Unit as the shop, so every shape and glass style matches the design exactly.
 */
export function UnitPreview({ unit, glass, library, themeId = null }: { unit: SceneUnit; glass: GlassStyle; library: Library; themeId?: number | null }) {
  const look = useMemo(() => makeLook(library, themeId), [library, themeId])
  const material = useMaterials()
  const types = useMemo(() => [{ id: unit.unitTypeId, glass }] as UnitTypeOption[], [unit.unitTypeId, glass])
  const ok = unit.widthMm > 0 && unit.heightMm > 0 && unit.depthMm > 0
  return (
    <Canvas role="img" aria-label="3D picture of the unit. Drag to turn, pinch or scroll to zoom." dpr={[1, 1.75]} camera={{ fov: 35, position: [1.6, 1.4, 3.2] }}>
      <color attach="background" args={[token('--sunken') || '#EEEEEE']} />
      <hemisphereLight args={['#FFFFFF', '#8A8378', 1.4]} />
      <directionalLight position={[3, 5, 4]} intensity={1.6} />
      <directionalLight position={[-3, 3, -2]} intensity={0.5} />
      <Environment resolution={64} frames={1}>
        <color attach="background" args={['#C8C4BC']} />
        <Lightformer intensity={2} position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[10, 10, 1]} />
        <Lightformer intensity={1} position={[0, 1, 5]} scale={[10, 2, 1]} />
      </Environment>
      {/* Refits when the size changes; a blank or 0 size draws nothing until it is typed. */}
      <Bounds fit clip observe margin={1.15}>
        {ok && <Unit unit={unit} at={{ x: 0, z: 0, rotationY: 0 }} look={look} material={material} unitTypes={types} />}
      </Bounds>
      {/* 10 cm squares, a stronger line every metre, on the floor. */}
      <Grid infiniteGrid cellSize={0.1} sectionSize={1} cellColor={token('--line')} sectionColor={token('--line-strong')} fadeDistance={12} />
      <OrbitControls makeDefault maxPolarAngle={Math.PI / 2 - 0.05} />
    </Canvas>
  )
}

/** Hands the page a function that draws one frame and reads it back as a PNG (the buffer is not kept between frames). */
function Snapshotter({ targetRef }: { targetRef: RefObject<TakeSnapshot | null> }) {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    targetRef.current = () => {
      gl.render(scene, camera)
      return new Promise((resolve) => gl.domElement.toBlob(resolve, 'image/png'))
    }
    return () => void (targetRef.current = null)
  }, [gl, scene, camera, targetRef])
  return null
}

/** One material per palette colour and material type, shared by every box that uses it, freed when the view closes. */
function useMaterials(): GetMaterial {
  const [cache] = useState(() => new Map<string, MeshStandardMaterial>())
  useEffect(() => () => cache.forEach((m) => m.dispose()), [cache])
  return useCallback((paint: Paint, back = false) => {
    const key = `${paint.hex}|${paint.material}|${back ? 'back' : 'front'}`
    let m = cache.get(key)
    if (!m) {
      const l = lookOf(paint.material)
      m = new MeshStandardMaterial({
        color: new Color(paint.hex), roughness: l.roughness, metalness: l.metalness, transparent: l.opacity < 1, opacity: l.opacity, depthWrite: l.opacity >= 1,
        side: back ? BackSide : FrontSide,
      })
      cache.set(key, m)
    }
    return m
  }, [cache])
}

/** The floor; with `ceiling`, the same outline at the tallest wall's height, seen from below (walk mode only). */
function Floor({ shop, look, material, ceiling = false }: { shop: SceneShop; look: Look; material: GetMaterial; ceiling?: boolean }) {
  const points = tracePlan(shop.walls).points
  const toShape = (pts: Point[]) => {
    const s = new Shape()
    pts.forEach((p, i) => (i === 0 ? s.moveTo(p.x * M, -p.y * M) : s.lineTo(p.x * M, -p.y * M)))
    return s
  }
  const shape = useMemo(() => (points.length < 4 ? null : toShape(points)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redrawn when a corner moves
    [JSON.stringify(points)])
  if (!shape) return null
  const paint = ceiling ? material(look.paint('ceiling', shop.ceilingColourId), true) : material(look.paint('floor', shop.floorColourId))
  const height = ceiling ? Math.max(...shop.walls.map((w) => w.heightMm)) * M : 0
  return (
    // Drawn on x, -y and laid flat face up, so the plan's y becomes the scene's z.
    <group rotation={[-Math.PI / 2, 0, 0]} position={[0, height, 0]}>
      <mesh material={paint}>
        <shapeGeometry args={[shape]} />
      </mesh>
      {!ceiling && <FloorPattern shop={shop} look={look} material={material} points={points} toShape={toShape} />}
    </group>
  )
}

/**
 * Task D.19: two-colour tile checks (a repeating picture over the whole floor), a border band along the walls and a round
 * inlay in the middle of the plan, in the second floor colour, a hair above the floor so they never flicker.
 */
function FloorPattern({ shop, look, material, points, toShape }: { shop: SceneShop; look: Look; material: GetMaterial; points: Point[]; toShape: (pts: Point[]) => Shape }) {
  const base = look.paint('floor', shop.floorColourId)
  const accent = look.paint('floor', shop.floorAccentColourId)
  const tile = shop.floorTileMm ?? 0
  const { room, border, inlay } = floorPattern(points, shop.walls.length, shop)
  const checks = useMemo(() => {
    if (!(tile > 0)) return null
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 2
    const g = canvas.getContext('2d')!
    g.fillStyle = base.hex
    g.fillRect(0, 0, 2, 2)
    g.fillStyle = accent.hex
    g.fillRect(0, 0, 1, 1)
    g.fillRect(1, 1, 1, 1)
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    map.wrapS = map.wrapT = RepeatWrapping
    map.magFilter = map.minFilter = NearestFilter
    map.generateMipmaps = false
    map.repeat.set(1 / (2 * tile * M), 1 / (2 * tile * M)) // the floor's texture places are in metres
    const l = lookOf(base.material)
    return new MeshStandardMaterial({ map, roughness: l.roughness, metalness: l.metalness })
  }, [tile, base.hex, base.material, accent.hex])
  useEffect(() => () => { checks?.map?.dispose(); checks?.dispose() }, [checks])
  const band = useMemo(() => {
    if (!border) return null
    const s = toShape(room)
    s.holes.push(new Path(border.map((p) => new Vector2(p.x * M, -p.y * M))))
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redrawn when the outline or width changes
  }, [JSON.stringify(room), JSON.stringify(border)])
  const paint = material(accent)
  return (
    <>
      {checks && (
        <mesh material={checks} position={[0, 0, 0.002]}>
          <shapeGeometry args={[toShape(room)]} />
        </mesh>
      )}
      {band && (
        <mesh material={paint} position={[0, 0, 0.004]}>
          <shapeGeometry args={[band]} />
        </mesh>
      )}
      {inlay && (
        <mesh material={paint} position={[inlay.x * M, -inlay.y * M, 0.006]}>
          <circleGeometry args={[inlay.r * M, 64]} />
        </mesh>
      )}
    </>
  )
}

/** Every wall with its holes, and pillar openings standing in front of it. Walls between the camera and the room are cut low. */
function Walls({ shop, look, material, cut }: { shop: SceneShop; look: Look; material: GetMaterial; cut: boolean }) {
  const plan = tracePlan(shop.walls)
  const T = shop.wallThicknessMm
  const groups = useRef<(Group | null)[]>([])
  const bands = useRef<(Group | null)[]>([])
  const ceilingMm = Math.max(0, ...shop.walls.map((w) => w.heightMm))
  const drop = shop.ceilingDropMm ?? 0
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
      const facing = cut && (camera.position.x - w.mid.x) * w.out.x + (camera.position.z - w.mid.z) * w.out.z > 0
      g.scale.y = facing && w.wall.heightMm > CUT_MM ? CUT_MM / w.wall.heightMm : 1
      const band = bands.current[i]
      if (band) band.visible = !facing // the dollhouse keeps its open side open
    })
  })

  return walls.map((w, i) => {
    const paint = material(look.paint('wall', w.wall.colourId, shop.wallColourId))
    const [a, b] = [plan.points[i]!, plan.points[i + 1]!]
    return (
      <group key={i}>
        <group ref={(g) => void (groups.current[i] = g)}>
          {[...w.pieces, ...w.pillars].map((p, k) => (
            <mesh key={k} geometry={CUBE} position={p.position} rotation={[0, p.rotationY, 0]} scale={p.size} material={paint} />
          ))}
          <WallFinish wall={w.wall} a={a} b={b} topMm={drop > 0 ? Math.min(w.wall.heightMm, ceilingMm - drop) : w.wall.heightMm} paint={paint} />
        </group>
        {drop > 0 && (
          <group ref={(g) => void (bands.current[i] = g)}>
            <CeilingStrip shop={shop} index={i} fromMm={0} toMm={shop.ceilingBandMm ?? 600} bottomMm={ceilingMm - drop} heightMm={drop} material={material(look.paint('ceiling', shop.ceilingColourId))} />
            {shop.coveLight && <CeilingStrip shop={shop} index={i} fromMm={(shop.ceilingBandMm ?? 600) - COVE} toMm={shop.ceilingBandMm ?? 600} bottomMm={ceilingMm - drop - COVE / 2} heightMm={COVE / 2} material={LIGHT} />}
          </group>
        )}
      </group>
    )
  })
}

/**
 * Task D.18: one wall's piece of a band round the room, `fromMm` to `toMm` in from the wall (mitred at the corners), as a
 * slab from `bottomMm` up by `heightMm`: the false ceiling, or the cove light's glowing strip under its inner edge.
 */
function CeilingStrip({ shop, index: i, fromMm, toMm, bottomMm, heightMm, material }: {
  shop: SceneShop; index: number; fromMm: number; toMm: number; bottomMm: number; heightMm: number; material: Material
}) {
  const key = `${JSON.stringify(shop.walls.map((w) => [w.lengthMm, w.cornerDegrees]))}|${i}|${fromMm}|${toMm}|${heightMm}`
  const geometry = useMemo(() => {
    const plan = tracePlan(shop.walls)
    const [outer, inner] = [insetCorners(plan.points, plan.closes, fromMm), insetCorners(plan.points, plan.closes, toMm)]
    const quad = [outer[i]!, outer[i + 1]!, inner[i + 1]!, inner[i]!]
    return new ExtrudeGeometry(new Shape(quad.map((p) => new Vector2(p.x, -p.y))), { bevelEnabled: false, curveSegments: 1, depth: heightMm })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds every number the strip uses
  }, [key])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, bottomMm * M, 0]} scale={M} material={material} />
}

/**
 * Task D.18: a fluted (half-round ribs, one extruded shape) or panelled (raised panels, one instanced mesh) stretch on
 * the wall's inside face, from the floor up to `topMm`, in the wall's own finish. Drawn in the wall's frame: x along the
 * wall from its left end, z into the room.
 */
function WallFinish({ wall, a, b, topMm, paint }: { wall: SceneShop['walls'][number]; a: { x: number; y: number }; b: { x: number; y: number }; topMm: number; paint: Material }) {
  const style = wall.panelStyle ?? 'None'
  const [from, width, size] = [wall.panelFromLeftMm ?? 0, wall.panelWidthMm ?? 0, wall.panelSizeMm ?? 0]
  const { columns, rows } = panelGrid(style, width, topMm, size)
  const w = columns > 0 ? width / columns : 0
  const flutes = useMemo(() => {
    if (style !== 'Fluted' || columns === 0 || topMm <= 0) return null
    const depth = Math.min(w * 0.35, 25)
    const pts: Vector2[] = [new Vector2(0, 0)]
    for (let c = 0; c < columns; c++) for (let s = 1; s <= 8; s++) pts.push(new Vector2((c + s / 8) * w, -depth * Math.sin((Math.PI * s) / 8)))
    return new ExtrudeGeometry(new Shape(pts), { bevelEnabled: false, curveSegments: 1, depth: topMm })
  }, [style, columns, w, topMm])
  useEffect(() => () => flutes?.dispose(), [flutes])
  const panels = useCallback((mesh: InstancedMesh | null) => {
    if (!mesh) return
    const h = topMm / rows
    const gap = Math.min(w, h) * 0.12
    const m = new Matrix4()
    for (let c = 0, k = 0; c < columns; c++) for (let r = 0; r < rows; r++, k++) {
      mesh.setMatrixAt(k, m.makeScale((w - 2 * gap) * M, (h - 2 * gap) * M, 15 * M).setPosition((c + 0.5) * w * M, (r + 0.5) * h * M, 7.5 * M))
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [columns, rows, w, topMm])
  if (columns === 0 || width <= 0 || topMm <= 0) return null
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const start = { x: a.x + ((b.x - a.x) * from) / len, y: a.y + ((b.y - a.y) * from) / len }
  return (
    <group position={[start.x * M, 0, start.y * M]} rotation={[0, headingOf(b.x - a.x, b.y - a.y), 0]}>
      {flutes && <mesh geometry={flutes} rotation={[-Math.PI / 2, 0, 0]} scale={M} material={paint} />}
      {style === 'Panelled' && <instancedMesh key={`${columns}x${rows}`} ref={panels} args={[CUBE, paint, columns * rows]} />}
    </group>
  )
}

/** Task D.18: pendant lights hanging from the ceiling (the tallest wall) at their plan points: a cord, a brass dome and a glowing bulb. */
function Pendants({ shop }: { shop: SceneShop }) {
  const ceilingMm = Math.max(0, ...shop.walls.map((w) => w.heightMm))
  const hang = Math.min(shop.pendantDropMm ?? 800, ceilingMm)
  return (shop.pendants ?? []).map((p, k) => (
    <group key={k} position={[p.xMm * M, (ceilingMm - hang) * M, p.yMm * M]}>
      <mesh geometry={CUBE} position={[0, ((hang + SHADE * 0.6) / 2) * M, 0]} scale={[8 * M, Math.max(1, hang - SHADE * 0.6) * M, 8 * M]} material={CORD} />
      <mesh geometry={DOME} scale={[SHADE * M, SHADE * 0.6 * M, SHADE * M]} material={BRASS} />
      <mesh geometry={BALL} position={[0, SHADE * 0.2 * M, 0]} scale={45 * M} material={LIGHT} />
    </group>
  ))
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
  const arch = useMemo(() => archOf(unit, glass), [unit, glass])
  const archMeshes = useArch(arch)
  const shapeMeshes = useShape(unit, glass)
  const slabs = useSlabs(unit, glass)
  const backdrop = look.backdrop(unit.backdropId)
  const panel = parts.find((p) => p.part === 'back')
  const picture = useBackdrop(backdrop, look.files, panel ? panel.size[0] / M : shapeMeshes?.hexBack ? unit.widthMm : 0, panel ? panel.size[1] / M : shapeMeshes?.hexBack ? unit.heightMm : 0)

  const paints: Record<UnitPart, Paint> = {
    cabinet: look.paint('cabinet', unit.cabinetColourId),
    back: look.paint('back'),
    deck: look.paint('back'),
    shelf: look.paint('shelf', unit.shelfColourId),
    glass: look.paint('glass', unit.glassColourId),
    board: look.paint('board', unit.boardColourId),
    pillar: look.paint('pillar', unit.pillarColourId),
    light: look.paint('back'), // drawn with LIGHT
    drawer: look.paint('cabinet', unit.cabinetColourId),
    handle: look.paint('pillar', unit.pillarColourId),
    gap: look.paint('cabinet'), // drawn with GAP
  }
  const back = unit.mirrorBack ? MIRROR : picture
  const partMaterial = (part: UnitPart) => (part === 'light' ? LIGHT : part === 'gap' ? GAP : part === 'back' && back ? back : material(paints[part]))
  return (
    <group position={[at.x, (unit.fromFloorMm ?? 0) * M, at.z]} rotation={[0, at.rotationY, 0]}>
      {shapeMeshes?.frame && (
        <>
          <mesh geometry={shapeMeshes.frame} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH - PANEL) * M]} scale={M} material={material(paints.cabinet)} />
          <mesh geometry={shapeMeshes.trim} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH) * M]} scale={M} material={material(paints.pillar)} />
        </>
      )}
      {shapeMeshes?.hexBody && (
        <>
          <mesh geometry={shapeMeshes.hexBody} position={[0, 0, -unit.depthMm / 2 * M]} scale={M} material={material(paints.cabinet)} />
          <mesh geometry={shapeMeshes.hexBack!} position={[0, 0, -unit.depthMm / 2 * M]} scale={M} material={back ?? material(paints.back)} />
          <mesh geometry={shapeMeshes.trim} position={[0, 0, (unit.depthMm / 2 - TRIM_DEPTH) * M]} scale={M} material={material(paints.pillar)} />
          {glass === 'Front' && unit.glassHeightMm > 0 && (
            <mesh geometry={shapeMeshes.hexGlass!} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH) * M]} scale={M} material={material(paints.glass)} renderOrder={1} />
          )}
        </>
      )}
      {slabs.map((sl, k) => (
        <mesh key={`s${k}`} geometry={sl.geometry} position={[0, sl.bottom * M, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={M} material={partMaterial(sl.part)} renderOrder={sl.part === 'glass' ? 1 : 0} />
      ))}
      {parts.map((p, k) => (
        <mesh key={k} geometry={CUBE} position={p.position} rotation={[p.tiltX ?? 0, 0, 0]} scale={p.size} material={partMaterial(p.part)} renderOrder={p.part === 'glass' ? 1 : 0} />
      ))}
      {archMeshes && (
        <>
          <mesh geometry={archMeshes.corners} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH - PANEL) * M]} scale={M} material={material(paints.cabinet)} />
          <mesh geometry={archMeshes.trim} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH) * M]} scale={M} material={material(paints.pillar)} />
        </>
      )}
    </group>
  )
}

/** How far the arch trim stands out in front of the filled corners (mm). */
const TRIM_DEPTH = 8

/**
 * Task D.10: the arched top as two extruded shapes in mm (the mesh scales them to metres): the corners above the curve,
 * one panel thick just behind the glass, and the edge trim along the curve in front of them.
 */
function useArch(arch: Arch | null) {
  const meshes = useMemo(() => {
    if (!arch) return null
    const half = arch.span / 2
    const cy = arch.spring + arch.rise - arch.radius
    const t0 = Math.atan2(arch.spring - cy, half)
    const corners = new Shape()
    corners.moveTo(-half, arch.spring)
    corners.lineTo(-half, arch.top)
    corners.lineTo(half, arch.top)
    corners.lineTo(half, arch.spring)
    corners.absarc(0, cy, arch.radius, t0, Math.PI - t0, false)
    const trim = new Shape()
    trim.absarc(0, cy, arch.radius, t0, Math.PI - t0, false)
    trim.absarc(0, cy, arch.radius - ARCH_TRIM, Math.PI - t0, t0, true)
    const options = { bevelEnabled: false, curveSegments: 48 }
    return { corners: new ExtrudeGeometry(corners, { ...options, depth: PANEL }), trim: new ExtrudeGeometry(trim, { ...options, depth: TRIM_DEPTH }) }
  }, [arch])
  useEffect(() => () => { meshes?.corners.dispose(); meshes?.trim.dispose() }, [meshes])
  return meshes
}

/**
 * Task D.11, extruded shapes in mm (the mesh scales them to metres). Cut-out shapes: the front frame over the opening with
 * the shape as its hole, and a gold trim round the hole. Hexagon: the body (outline less inside, full depth), a back plate
 * (where the backdrop goes), the glass and a trim round the front.
 */
function useShape(u: SceneUnitShape, glass: GlassStyle) {
  const key = `${u.topShape}|${u.widthMm}|${u.heightMm}|${u.depthMm}|${u.baseHeightMm}|${u.glassHeightMm}|${glass}`
  const meshes = useMemo(() => {
    const toShape = (pts: { x: number; y: number }[], hole?: { x: number; y: number }[]) => {
      const s = new Shape(pts.map((p) => new Vector2(p.x, p.y)))
      if (hole) s.holes.push(new Path(hole.map((p) => new Vector2(p.x, p.y))))
      return s
    }
    const inset = (pts: { x: number; y: number }[], by: number) => {
      // shortcut: scales about the centre instead of a true offset; fine for a thin trim on convex shapes.
      const [cx, cy] = [pts.reduce((a, p) => a + p.x, 0) / pts.length, pts.reduce((a, p) => a + p.y, 0) / pts.length]
      const r = Math.max(1, Math.max(...pts.map((p) => Math.abs(p.x - cx))))
      const k = Math.max(0, (r - by) / r)
      return pts.map((p) => ({ x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k }))
    }
    const flat = { bevelEnabled: false, curveSegments: 1 }
    if (isWallType(glass) && u.topShape === 'Hexagon' && u.widthMm > 2 * PANEL && u.heightMm > 2 * PANEL) {
      const outer = hexPoints(u.widthMm / 2, 0, u.heightMm)
      const inner = hexInner(u)
      const hexBack = new ExtrudeGeometry(toShape(inner), { ...flat, depth: PANEL })
      // Extrude UVs are in mm; spread the backdrop picture once over the unit's width and height instead.
      const [pos, uv] = [hexBack.getAttribute('position'), hexBack.getAttribute('uv')]
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / u.widthMm + 0.5, pos.getY(i) / u.heightMm)
      return {
        hexBody: new ExtrudeGeometry(toShape(outer, [...inner].reverse()), { ...flat, depth: u.depthMm }),
        hexBack,
        hexGlass: new ExtrudeGeometry(toShape(inner), { ...flat, depth: GLASS }),
        trim: new ExtrudeGeometry(toShape(inner, [...inset(inner, ARCH_TRIM)].reverse()), { ...flat, depth: TRIM_DEPTH }),
      }
    }
    const hole = holeOf(u, glass)
    const o = openingOf(u, glass)
    if (hole.length === 0 || !o) return null
    const rect = [{ x: o.x1, y: o.y0 }, { x: o.x1, y: o.y1 }, { x: o.x0, y: o.y1 }, { x: o.x0, y: o.y0 }]
    return {
      frame: new ExtrudeGeometry(toShape(rect, [...hole].reverse()), { ...flat, depth: PANEL }),
      trim: new ExtrudeGeometry(toShape(inset(hole, -ARCH_TRIM), [...hole].reverse()), { ...flat, depth: TRIM_DEPTH }),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds every size the shapes use
  }, [key])
  useEffect(() => () => { if (meshes) for (const g of Object.values(meshes)) g?.dispose() }, [meshes])
  return meshes as null | Partial<Record<'frame' | 'trim' | 'hexBody' | 'hexBack' | 'hexGlass', ExtrudeGeometry>> & { trim: ExtrudeGeometry }
}

/**
 * Task D.16: a round, oval or hexagon counter's slabs (outlineSlabs) as shapes extruded upwards in mm: drawn flat, then
 * stood up by the mesh's turn of -90° about x, which sends the drawing's y to the back, so y is flipped first (the outline's
 * y is to the front; this matters for an L, task D.17). Three.js sorts out the winding.
 */
function useSlabs(u: SceneUnitShape, glass: GlassStyle) {
  const key = `${u.topShape}|${u.widthMm}|${u.heightMm}|${u.depthMm}|${u.baseHeightMm}|${u.glassHeightMm}|${u.shelfHeights.join(',')}|${glass}|${u.arm1DepthMm}|${u.arm2DepthMm}|${u.cornerSide}`
  const slabs = useMemo(() => outlineSlabs(u, glass).map((sl) => {
    const shape = new Shape(sl.outline.map((p) => new Vector2(p.x, -p.y)))
    if (sl.hole) shape.holes.push(new Path(sl.hole.map((p) => new Vector2(p.x, -p.y))))
    return { part: sl.part, bottom: sl.bottom, geometry: new ExtrudeGeometry(shape, { bevelEnabled: false, curveSegments: 1, depth: sl.height }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds every size the slabs use
  }), [key])
  useEffect(() => () => { for (const sl of slabs) sl.geometry.dispose() }, [slabs])
  return slabs
}

/** A backdrop picture as the back panel's material: stretched to the panel, or repeated every W × H mm. Null until loaded or if it fails. */
function useBackdrop(backdrop: SceneBackdrop | null, files: SceneFiles, panelWidthMm: number, panelHeightMm: number) {
  const url = backdrop ? files.backdrop(backdrop) : null
  const mark = files.markReferences && backdrop?.source === 'Reference'
  const [texture, setTexture] = useState<{ url: string; tex: Texture } | null>(null)
  useEffect(() => {
    if (!url) return
    let alive = true
    let loaded: Texture | null = null
    new TextureLoader().load(url, (picture) => {
      // Shared links (task D.9): Reference backdrops carry "Design reference" across the picture.
      const marked = mark ? markReference(picture.image as HTMLImageElement) : null
      const tex = marked ? new CanvasTexture(marked) : picture
      if (marked) picture.dispose()
      loaded = tex
      tex.colorSpace = SRGBColorSpace
      if (alive) setTexture({ url, tex })
      else tex.dispose()
    }, undefined, () => alive && setTexture(null)) // no picture (missing or no right to see it): the plain back panel colour
    return () => {
      alive = false
      loaded?.dispose()
    }
  }, [url, mark])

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
