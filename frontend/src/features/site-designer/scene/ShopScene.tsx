import { useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Bounds, CameraControls, Edges, Environment, Grid, Lightformer, Line as GuideLine, OrbitControls, PerformanceMonitor } from '@react-three/drei'
import { AdditiveBlending, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, MeshBasicMaterial, Object3D, PlaneGeometry, ExtrudeGeometry, Group, InstancedMesh, Material, Matrix4, Mesh, MeshStandardMaterial, NearestFilter, NeutralToneMapping, Path, PerspectiveCamera, Plane, Raycaster, RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace, Vector2, Vector3 } from 'three'
import type { GlassStyle } from '../../design-library/designLibraryApi'
import { ArrowDown, ArrowUp, CopyPlus, Focus, House, LayoutGrid, RotateCcw, RotateCw, Trash2, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '../../../shared/ui'
import { formatLength, useLengthUnit } from '../../../shared/length/lengthUnit'
import { useMediaQuery } from '../../../shared/hooks/useMediaQuery'
import { useTheme } from '../../../shared/theme/theme'
import { hasOtherLevel } from '../props/nextLevel'
import { itemOf } from '../props/openItem'
import { Nudge, NUDGE_MM } from '../props/PlaceControls'
import { lookOf } from '../../design-library/propLook'
import { addFinish } from '../../design-library/finish'
import { floorPattern, outward, tracePlan, type Point } from '../plan/plan'
import type { UnitTypeOption } from '../siteDesignsApi'
import {
  anyLit, ARCH_TRIM, archOf, cornerReach, GLASS, hasArea, headingOf, hexInner, hexPoints, holeOf, holesOf, isBoxCase, isWallType, isNiche, litAt, lookAt as levelLook, M, MAX_UNIT_LIGHTS, nicheBody, openingOf, outlineSlabs, PANEL, panelGrid, placeFreeUnit, placeWallPiece, placeWallUnit, railHeights, roomView, turnAbout, unitLight, unitParts, unitSpots, wallPieces,
  type Arch, type Placed, type SceneUnitShape, type UnitPart, type UnitSpot,
} from './geometry'
import { makeLook, type Library, type Look, type Paint, type SceneShop, type SceneUnit } from './look'
import { baseOutline, baseTiers, numbersAfterRemoving, type BaseTier, type SceneBase } from './bases'
import { trayBoxes, trayPlaces, type SceneTray, type TrayBox } from './trays'
import { PropInstances } from './PropInstances'
import { Shade, Sun } from './Shade'
import { onlyWhenChanged } from './shadows'
import { CUBE, firstSeen, FITS, fluteGeometry, GAP, HELD, holdCamera, isSolid, LIGHT, LIGHT_COLOUR, LIGHT_STRENGTH, MIRROR, NO, noRaycast, PICKED, setCursor, useMaterials, WARM_LIGHT, type GetMaterial, type Hits } from './parts'
import { MotionContext } from './pieceMotion'
import { LevelLooks } from './LevelLooks'
import { scenePieces, unitPieces, type Level, type ScenePiece } from '../props/props'
import type { UnitMoves } from '../useUnitMoves'
import { TURN_STEP } from '../plan/units'
import { DRAG_SLOP_PX, slidFrom } from '../plan/touchDrag'
import { WalkControls, WalkPad } from './WalkControls'
import { CeilingLights, WallArcs } from './CeilingLights'
import { FloorShine } from './FloorShine'
import { useBackdrop } from './useBackdrop'
import { tourShots } from './tour'
import { isWalkKey, useWalkInput } from './useWalkInput'
import { keptChoice, thingName, type Choice } from './choice'
import { toUnitMm, type GroupDrag, type GroupHit } from './drag'
import { ShopDressing } from './counter/ShopDressing'
import { boxesOf, magnetMm, screenStep, stepsOf, type Move, type Way } from './landing'
import { MovePad, MovingWords, PadPlace } from './MovePad'
import { movingStore, useMoving, type MovingStore } from './moving'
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
  /** Task F.39 (Present): the camera tours the shop by itself; a touch or a walking key calls onTakeOver. */
  touring?: boolean
  onTakeOver?: () => void
  /** Filled with a function that takes a snapshot of this view. */
  snapshotRef?: RefObject<TakeSnapshot | null>
  /** Task F.15: the editor's 3D view lets trays and props be dragged (not Walk, the design page or the customer's link). */
  drag?: GroupDrag
  /** Task F.30: a tapped unit can be dragged, turned, copied and removed. */
  unitMoves?: UnitMoves
  /** Task F.22: a dragged prop takes its whole row along (off: only that prop moves). */
  wholeRow?: boolean
  /** Task F.18: the unit picked on the Units or Props tab, outlined, with a "Look at this unit" button; the 3D buttons act on no other (task F.41). */
  picked?: UnitPath | null
  /** Task F.18: a tap (no drag) on a unit picks it (the editor's 3D view only); task F.28: with the prop, tray or base tapped. */
  onPick?: (unit: UnitPath, thing: GroupHit | null) => void
  /** Task F.53: a tap on a bare part of a wall. */
  onWall?: (wall: number) => void
  /** Task F.53: each new `n` turns the view until this wall's inside is seen (it stays when it is seen already). */
  face?: { wall: number; n: number } | null
}

type UnitPath = GroupHit['unit']
/** Task F.21: a finger or pen press this near (screen px, about 5 mm on an iPad) to a prop or tray grabs it; tune on a real tablet. */
const FINGER_REACH_PX = 24
const REACH_STEP_PX = 8

/** Walls facing the camera are cut down to this height (mm). */
const CUT_MM = 120
/** Task F.39: below this many frames a second the floor stops reflecting. */
const SLOW_FPS = 24
/** A turn button turns this much. */
const TURN = Math.PI / 8

/** Task F.18: the picked unit's outline, in screen px (plain WebGL lines are always 1 px: too thin on a tablet). */
const OUTLINE_PX = 4
/** A design token's colour (the background follows light and dark mode). */
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

export default function ShopScene({ shop, library, unitTypes, mode = 'orbit', eyeHeightMm = 1600, snapshotRef, drag, unitMoves, wholeRow = false, picked, onPick, onWall, face, touring = false, onTakeOver }: ShopSceneProps) {
  const walking = mode === 'walk'
  const lengthUnit = useLengthUnit()
  // Drawn again after a light / dark switch, here or on the device: the background is read from the page's colours (task F.41).
  useTheme()
  useMediaQuery('(prefers-color-scheme: dark)')
  const walk = useWalkInput()
  const presenting = !!onTakeOver
  const shots = useMemo(() => (presenting ? tourShots(shop.walls, shop.freeUnits) : null), [presenting, shop.walls, shop.freeUnits])
  const veil = useRef<HTMLDivElement>(null)
  const [slow, setSlow] = useState(false) // this device cannot keep up: the floor stops reflecting
  const [held, setHeld] = useState<GroupHit | null>(null) // what is being dragged now, outlined (task F.22)
  const [tappedHit, setTapped] = useState<Choice | null>(null) // what the buttons act on: a prop, tray, base or unit tapped (task F.25), or a unit picked in a list (task F.41)
  const [listed, setListed] = useState(unitMoves?.listed) // only a pick made while this picture is open chooses
  const pick = unitMoves?.pick
  const [seen, setSeen] = useState({ picked, pick })
  const pressed = useRef<GroupHit | null>(null) // what the last press could grab, a finger just beside it too
  const [moving] = useState(movingStore) // task F.52: what is on its way now
  const phone = useMediaQuery('(max-width: 640px)') // the bar and the arrows are under the picture there
  const padRef = useRef<HTMLDivElement>(null)
  const stillUntilRef = useRef(0)
  const counterLook = !!library.counterLook // task K.6
  const look = useMemo(() => makeLook(library, shop.themeId), [library, shop.themeId])
  const plan = useMemo(() => tracePlan(shop.walls), [shop.walls])
  const controls = useRef<CameraControls>(null)
  const material = useMaterials()
  const pieces = useMemo(() => scenePieces(shop, unitTypes, library.props), [shop, unitTypes, library.props])
  const dressed = useMemo(() => (!counterLook ? [] : [
    ...shop.walls.flatMap((w, i) => w.units.map((unit) => ({ unit, at: placeWallUnit(plan.points[i]!, plan.points[i + 1]!, unit.fromLeftMm, unit.widthMm, unit.depthMm) }))),
    ...shop.freeUnits.map((unit) => ({ unit, at: placeFreeUnit(unit.xMm, unit.yMm, unit.rotationDegrees) })),
  ].map((d) => ({ ...d, glass: unitTypes.find((t) => t.id === d.unit.unitTypeId)?.glass ?? 'Front' as const }))), [counterLook, shop.walls, shop.freeUnits, plan, unitTypes])
  // Task D.20: the first lit units (wall units in wall order, then free units) cast real light; task D.21: each top
  // spotlight ("…s") takes one of the same lights, right after its unit's lit shelves.
  const litKeys = useMemo(() => new Set([
    ...shop.walls.flatMap((w, i) => w.units.flatMap((u, j) => [anyLit(u) && `w${i}-${j}`, u.topSpotlight && `w${i}-${j}s`])),
    ...shop.freeUnits.flatMap((u, j) => [anyLit(u) && `f${j}`, u.topSpotlight && `f${j}s`]),
  ].filter((k): k is string => !!k).slice(0, MAX_UNIT_LIGHTS)), [shop.walls, shop.freeUnits])

  const { minX, minY, maxX, maxY } = plan.bounds
  const span = Math.max(maxX - minX, maxY - minY, 3000) * M
  const centre = { x: ((minX + maxX) / 2) * M, z: ((minY + maxY) / 2) * M }
  // Task F.29: the whole room, whatever the shape of the picture (a narrow tablet card, a low phone strip, full screen).
  const tallest = Math.max(0, ...shop.walls.map((w) => w.heightMm)) || 2700
  const home = useCallback((aspect: number) => {
    const t = shop.wallThicknessMm
    const { position, target } = roomView({ minX: minX - t, minY: minY - t, maxX: maxX + t, maxY: maxY + t }, tallest, aspect || 1.5)
    return [...position, ...target] as const
  }, [minX, minY, maxX, maxY, tallest, shop.wallThicknessMm])
  const goHome = useCallback((c: CameraControls | null, smooth: boolean) => void c?.setLookAt(...home((c.camera as PerspectiveCamera).aspect), smooth), [home])
  const reset = () => goHome(controls.current, true)
  // Task F.53: units just put on a wall the camera looks at from behind cannot be seen: go round to the other side, as high and as far.
  const faceWall = useEffectEvent(() => {
    const c = controls.current
    const [a, b] = face ? [plan.points[face.wall], plan.points[face.wall + 1]] : []
    if (!c || !a || !b) return
    const out = outward(a, b)
    const cam = c.getPosition(new Vector3())
    if ((cam.x - ((a.x + b.x) / 2) * M) * out.x + (cam.z - ((a.y + b.y) / 2) * M) * out.y <= 0) return
    const [x, y, z, tx, ty, tz] = home((c.camera as PerspectiveCamera).aspect)
    const far = Math.hypot(x - tx, z - tz)
    void c.setLookAt(tx - out.x * far, y, tz - out.y * far, tx, ty, tz, true)
  })
  const faceNo = face?.n
  useEffect(() => { if (faceNo) faceWall() }, [faceNo])

  // To the starting view when the controls first exist, and again when the room's size changes a lot (a new wall,
  // another design), not on every keystroke.
  const roomKey = `${Math.round(span)}:${Math.round(centre.x)}:${Math.round(centre.z)}`
  const framed = useRef<string | null>(null)
  const attach = useCallback((c: CameraControls | null) => {
    controls.current = c
    if (c && framed.current !== roomKey) {
      framed.current = roomKey
      goHome(c, false)
    }
  }, [roomKey, goHome])

  // Task F.18: where the picked unit stands, and the camera turned to it from above, far enough to see all of it: a wall unit
  // from its front (the room side), a free-standing one from the side the camera is already on (its front may face a wall).
  const pickedAt = picked ? unitAt(shop, plan.points, picked) : null
  const lookAtPicked = () => {
    const c = controls.current
    if (!pickedAt || !c) return
    const { unit: u, at } = pickedAt
    const y = ((u.fromFloorMm ?? 0) + u.heightMm / 2) * M
    const far = Math.max(1.2, (Math.max(u.widthMm, u.heightMm) * M * 0.6) / Math.tan(Math.PI / 8) + (u.depthMm * M) / 2)
    const cam = c.getPosition(new Vector3())
    const [dx, dz] = picked!.startsWith('walls.') ? [Math.sin(at.rotationY), Math.cos(at.rotationY)] : [cam.x - at.x, cam.z - at.z]
    const len = Math.hypot(dx, dz) || 1
    void c.setLookAt(at.x + (dx / len) * far, y + far * 0.6, at.z + (dz / len) * far, at.x, y, at.z, true)
  }
  // Task F.41: the page owns which unit is picked; a choice on another unit, or on a row that may be another one now, is dropped for good.
  const newlyListed = unitMoves?.listed !== listed
  // The same pick at another place in the lists (a unit before it came or went): the choice goes along.
  const here = picked && picked !== seen.picked && pick === seen.pick && tappedHit?.unit === seen.picked ? { ...tappedHit!, unit: picked } : tappedHit
  if (picked !== seen.picked || pick !== seen.pick) setSeen({ picked, pick })
  const tapped = keptChoice(newlyListed && picked ? { unit: picked, rotationY: 0, listed: true } : here, picked, pickedAt?.unit)
  if (newlyListed) setListed(unitMoves?.listed)
  if (tapped !== tappedHit) setTapped(tapped)
  // Task F.25: what Remove takes: the tray group, the base, the prop tapped or its row; gone when that is (removed on the Props tab, say).
  const chosen = tapped && !held && drag && !walking ? (wholeRow ? { ...tapped, piece: undefined } : tapped) : null
  const marked = held ?? chosen
  const markedAt = marked ? unitAt(shop, plan.points, marked.unit) : null
  const chosenUnit = unitMoves && wholeUnit(chosen) && markedAt ? chosen!.unit : null // task F.30: the unit itself was tapped
  const bar = chosen && markedAt && !chosenUnit ? removeBar(chosen, markedAt.unit, pieces, library) : null
  const glassOf = (u: SceneUnit) => unitTypes.find((t) => t.id === u.unitTypeId)?.glass ?? 'Front'
  const liftable = !!chosenUnit?.startsWith('walls') && glassOf(markedAt!.unit) !== 'Box' // task F.37: every wall unit type; a counter stands on the floor
  // Task F.52: the arrows of what is chosen; not where it cannot be dragged either (an L counter's or a Dikko row's props).
  const canMove = !!chosen && !!markedAt && (chosenUnit ? true : !!bar && drag!.canDrag(chosen))
  const across = !!chosenUnit?.startsWith('walls') || chosen?.base !== undefined || !!markedAt?.unit.trays?.[chosen?.tray ?? -1]?.standing
  const pad = canMove && (
    <MovePad key={JSON.stringify([chosen.unit, itemOf(chosen), chosen.piece])} hit={chosen} beside={!phone} padRef={padRef} store={moving} stillUntilRef={stillUntilRef} across={across}
      begin={() => (chosenUnit ? unitMoves!.begin(chosenUnit) : drag!.begin(chosen))}
      step={(way: Way) => {
        const right = new Vector3().setFromMatrixColumn(controls.current!.camera.matrixWorld, 0)
        return screenStep(way, right, frameOf(chosen, markedAt.at).rotationY, across)
      }} />
  )
  // Phones: the bar comes under the picture, and may be behind the Save bar until the page scrolls a little.
  const barRef = useRef<HTMLDivElement>(null)
  const barFor = bar || chosenUnit ? JSON.stringify([chosen!.unit, itemOf(chosen!)]) : null
  useEffect(() => { if (barFor) barRef.current?.scrollIntoView({ block: 'nearest' }) }, [barFor])
  /** Task F.37: the moved thing stays chosen where it is in the lists now, after its Undo too, unless something else was chosen since. */
  const follow = (to: GroupHit, from: GroupHit) => setTapped((cur) => {
    const still = cur && cur.unit === from.unit && JSON.stringify(itemOf(cur)) === JSON.stringify(itemOf(from)) && (from.piece === undefined || cur.piece === from.piece)
    return still ? { ...cur, ...to, piece: to.piece ?? cur.piece, rows: undefined } : cur
  })
  // A tap picks the nearest unit under the finger: a prop piece knows its unit, anything else is inside its unit's group.
  // Task F.25: the prop, tray or base seen there is chosen too. A finger just beside a prop or tray takes that, as when
  // dragging.
  const tap = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > DRAG_SLOP_PX) return // the camera was turned or something was dragged
    const g = e.object.userData.grab as GroupHit | GroupHit[] | undefined
    let path = (Array.isArray(g) ? g[e.instanceId ?? -1] : g)?.unit
    for (let o: Object3D | null = e.object; !path && o; o = o.parent) path = o.userData.unit as UnitPath | undefined
    const seen = firstSeen(e.intersections, (h) => h)?.hit
    const near = pressed.current
    const beside = near && near.base === undefined && (!seen || seen.base !== undefined) && (!path || near.unit === path)
    const thing = (beside ? near : seen) ?? null
    const next = thing ?? (path && unitMoves ? { unit: path, rotationY: 0 } : null)
    setTapped(next)
    if (!thing && !path) {
      // The floor or a wall: the next thing under the finger is tried. Task F.53: a wall with nothing else there is tapped itself.
      const wallOf = (o: Object3D | null): number | undefined => (o ? ((o.userData.wall as number | undefined) ?? wallOf(o.parent)) : undefined)
      const wall = wallOf(e.object)
      const unitBehind = e.intersections.some((h) => { for (let o: Object3D | null = h.object; o; o = o.parent) if (o.userData.unit || o.userData.grab) return true; return false })
      if (wall === undefined || unitBehind || !onWall) return
      e.stopPropagation()
      onWall(wall)
      return
    }
    e.stopPropagation()
    onPick?.(thing?.unit ?? path!, thing)
  }
  const pickable = onPick && !walking

  return (
    <div className={styles.scene} {...(walking ? walk.surface : {})} onPointerDownCapture={touring ? onTakeOver : undefined} onKeyDownCapture={touring ? (e) => isWalkKey(e.key) && onTakeOver?.() : undefined}>
      <Canvas
        shadows="percentage"
        onCreated={(s) => onlyWhenChanged(s.gl)}
        onPointerMissed={() => setTapped(null)}
        role="img"
        aria-label={walking
          ? 'Walk through the shop. Move with the stick or the W A S D and arrow keys; drag to look around.'
          : '3D view of the shop. Drag to turn, pinch or scroll to zoom, or use the buttons.'}
        gl={{ toneMapping: NeutralToneMapping }} // keeps the palette's own colours (task F.39)
        dpr={[1, 1.75]}
        camera={walking ? { fov: 70, near: 0.05, far: 500 } : { fov: 45, near: 0.05, far: 500, position: roomView({ minX, minY, maxX, maxY }, tallest, 1.5).position as unknown as [number, number, number] }}
      >
        <color attach="background" args={[token('--sunken') || '#EEEEEE']} />
        <hemisphereLight args={['#FFFFFF', walking ? '#FFF8EC' : '#8A8378', walking ? 1.3 : 0.35]} />
        <Sun overhead={walking} x={centre.x} z={centre.z} span={span} radius={Math.ceil(Math.hypot(maxX - minX, maxY - minY, tallest) * M * 0.5 + tallest * M * 0.5)} />
        <directionalLight position={[centre.x + span, span, centre.z - span * 0.5]} intensity={0.3} />
        {/* A soft studio made on the spot (no download), so metal and acrylic have something to reflect. */}
        <Environment resolution={256} frames={1} environmentIntensity={0.6}>
          <color attach="background" args={['#A8A29A']} />
          <Lightformer intensity={2} position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[10, 10, 1]} />
          <Lightformer intensity={0.9} position={[0, -4, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[10, 10, 1]} />
          {/* A bright band on every side, so gold and glass shine whichever way they face. */}
          {[0, 1, 2, 3].map((k) => <Lightformer key={k} intensity={3} position={[Math.sin((k * Math.PI) / 2) * 5, 1.5, Math.cos((k * Math.PI) / 2) * 5]} rotation={[0, (k * Math.PI) / 2, 0]} scale={[9, 1.6, 1]} />)}
        </Environment>
        {walking && (
          <>
            <Floor shop={shop} look={look} material={material} ceiling />
            {shop.walls.length > 2 && <CeilingLights points={plan.points} heightMm={tallest} />}
            <WallArcs walls={shop.walls} points={plan.points} material={spotMaterials().pool} />
            <PerformanceMonitor bounds={() => [SLOW_FPS, 60]} onDecline={() => setSlow(true)} />
          </>
        )}
        <Grabbable drag={walking ? undefined : drag} moves={unitMoves} chosenUnit={chosen?.listed ? null : chosenUnit} unitTurn={markedAt?.at.rotationY ?? 0} wholeRow={wholeRow} pressedRef={pressed} moving={moving} onHold={(hit, landed) => {
          setHeld(hit)
          if (hit && !wholeUnit(hit)) setTapped(null)
          const thing = landed && pressed.current // what was dragged stays chosen, for its arrows
          if (thing && pickable) { setTapped(thing); onPick(thing.unit, thing) }
        }} onTap={pickable ? tap : undefined} controls={controls}>
        {/* Inside, so a finger on the floor or a wall just beside a prop still grabs it (task F.21). */}
        <Shade>
          <Floor shop={shop} look={look} material={material} shine={walking && !slow} />
          <Walls shop={shop} look={look} material={material} cut={!walking} />
        </Shade>
        <Shade cast>
        {shop.walls.map((w, i) =>
          w.units.map((u, j) => {
            const p = placeWallUnit(plan.points[i]!, plan.points[i + 1]!, u.fromLeftMm, u.widthMm, u.depthMm)
            const pillar = u.pillarAfterMm > 0 ? placeWallUnit(plan.points[i]!, plan.points[i + 1]!, u.fromLeftMm + u.widthMm, u.pillarAfterMm, u.depthMm) : null
            return (
              <group key={`w${i}-${j}`}>
                <Unit unit={u} at={p} path={`walls.${i}.units.${j}`} look={look} material={material} unitTypes={unitTypes} lit={litKeys.has(`w${i}-${j}`)} spotLit={litKeys.has(`w${i}-${j}s`)} />
                {pillar && (
                  <mesh geometry={CUBE} position={[pillar.x, (u.heightMm * M) / 2, pillar.z]} rotation={[0, pillar.rotationY, 0]}
                    scale={[u.pillarAfterMm * M, u.heightMm * M, u.depthMm * M]} material={material(look.paint('pillar', u.pillarColourId))} />
                )}
              </group>
            )
          }),
        )}
        {shop.freeUnits.map((u, j) => (
          <Unit key={`f${j}`} unit={u} at={placeFreeUnit(u.xMm, u.yMm, u.rotationDegrees)} path={`freeUnits.${j}`} look={look} material={material} unitTypes={unitTypes} lit={litKeys.has(`f${j}`)} spotLit={litKeys.has(`f${j}s`)} />
        ))}
        <PropInstances pieces={pieces} props={library.props} look={look} />
        {counterLook && <ShopDressing units={dressed} look={look} material={material} />}
        </Shade>
        </Grabbable>
        {pickedAt && !walking && !(wholeUnit(marked) && marked!.unit === picked) && <Outline hit={{ unit: picked!, rotationY: 0 }} spot={pickedAt} glass={glassOf(pickedAt.unit)} props={library.props} colour={PICKED} />}
        {marked && markedAt && <Outline hit={marked} spot={markedAt} glass={glassOf(markedAt.unit)} props={library.props} colour={HELD} />}
        {!walking && drag && <Landings store={moving} shop={shop} points={plan.points} look={look} material={material} library={library} unitTypes={unitTypes} />}
        {pad && !phone && <PadPlace boxes={boxesOf(markedAt!.unit, glassOf(markedAt!.unit), library.props, chosen!)} at={markedAt!.at} padRef={padRef} barRef={barRef} stillUntilRef={stillUntilRef} />}
        {walking
          ? <WalkControls walls={shop.walls} eyeHeightMm={eyeHeightMm} inputRef={walk.inputRef} tour={touring ? shots : null} veilRef={veil} />
          : <CameraControls ref={attach} makeDefault minDistance={0.5} maxDistance={span * 4} maxPolarAngle={Math.PI / 2 - 0.05} dollyToCursor />}
        {snapshotRef && <Snapshotter targetRef={snapshotRef} />}
      </Canvas>
      {(bar || (chosenUnit && markedAt && !held)) && (
        <div ref={barRef} className={styles.chosen} role="group" aria-label="Chosen in 3D" data-under-picture>
          <span className={styles.chosenHead}>
            <span className={styles.chosenName}>{bar ? bar.name : [markedAt!.unit.code, markedAt!.unit.name].filter(Boolean).join(' · ')}</span>
            {liftable ? <span className={styles.chosenHeight}>{markedAt!.unit.fromFloorMm ? `${formatLength(markedAt!.unit.fromFloorMm, lengthUnit)} from floor` : 'On the floor'}</span>
              : !bar && <span className={styles.chosenHint}>{chosen!.listed ? 'Tap it in 3D to drag it' : 'Drag to move'}</span>}
          </span>
          {bar && hasOtherLevel(markedAt!.unit, glassOf(markedAt!.unit), chosen!) && ([1, -1] as const).map((way) => (
            <Button key={way} variant="secondary" icon={way > 0 ? <ArrowUp /> : <ArrowDown />} aria-label={`Move it ${way > 0 ? 'up' : 'down'} a level`} title={`${way > 0 ? 'Up' : 'Down'} to the next level`}
              onClick={() => drag!.onLevel(chosen!, way, follow)}><span className={styles.chosenWord}>{way > 0 ? 'Up' : 'Down'}</span></Button>
          ))}
          {chosenUnit?.startsWith('free') && (
            <>
              <span className={styles.chosenHint}>Turn</span>
              <Button size="sm" variant="secondary" iconOnly icon={<RotateCcw />} aria-label={`Turn the unit ${TURN_STEP}° left`} title={`Turn ${TURN_STEP}° left`} onClick={() => unitMoves!.turnBy(chosenUnit, -TURN_STEP)} />
              <Button size="sm" variant="secondary" iconOnly icon={<RotateCw />} aria-label={`Turn the unit ${TURN_STEP}° right`} title={`Turn ${TURN_STEP}° right`} onClick={() => unitMoves!.turnBy(chosenUnit, TURN_STEP)} />
            </>
          )}
          {liftable && ([1, -1] as const).map((way) => (
            <Nudge key={way} label={`Move the unit ${way > 0 ? 'up' : 'down'}`} icon={way > 0 ? <ArrowUp /> : <ArrowDown />}
              onStart={() => unitMoves!.liftStart(chosenUnit!)} step={() => unitMoves!.lift(chosenUnit!, way * NUDGE_MM)} onEnd={unitMoves!.liftEnd}><span className={styles.chosenWord}>{way > 0 ? 'Up' : 'Down'}</span></Nudge>
          ))}
          {bar && drag!.onArrange && sized(chosen!, markedAt!.unit, library) && (
            <Button variant="secondary" icon={<LayoutGrid />} onClick={() => drag!.onArrange!(chosen!)}>Arrange row</Button>
          )}
          {/* Well away from Up and Down, so a hurried finger never removes. */}
          <span className={styles.chosenEnd}>
            {bar?.buttons.map(({ label, one }) => (
              <Button key={label} size="sm" variant="secondary" icon={<Trash2 />} aria-label={label} title={label} onClick={() => { drag!.onRemove(chosen!, one); setTapped(null) }}><span><span className={styles.chosenWord}>Remove </span>{label.replace(/^Remove ?/, '')}</span></Button>
            ))}
            {chosenUnit && <>
              <Button size="sm" variant="secondary" icon={<CopyPlus />} aria-label="Duplicate the unit" title="Duplicate the unit" onClick={() => { const copy = unitMoves!.duplicate(chosenUnit); if (copy) { setTapped({ unit: copy.unit, rotationY: 0 }); onPick?.(copy.unit, null) } }}><span className={styles.chosenWord}>Duplicate</span></Button>
              <Button size="sm" variant="secondary" icon={<Trash2 />} aria-label="Remove the unit" title="Remove the unit" onClick={() => { setTapped(null); unitMoves!.remove(chosenUnit) }}><span className={styles.chosenWord}>Remove</span></Button>
            </>}
          </span>
          {phone ? pad : <MovingWords store={moving} phone={phone} inBar />}
        </div>
      )}
      {!phone && pad}
      <MovingWords store={moving} phone={phone} />
      {shots && <div ref={veil} className={styles.veil} />}
      {walking ? !touring && <WalkPad inputRef={walk.inputRef} /> : <div className={styles.controls} data-camera-buttons>
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCcw />} aria-label="Turn left" onClick={() => void controls.current?.rotate(-TURN, 0, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCw />} aria-label="Turn right" onClick={() => void controls.current?.rotate(TURN, 0, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<ZoomIn />} aria-label="Zoom in" onClick={() => void controls.current?.dolly(span * 0.15, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<ZoomOut />} aria-label="Zoom out" onClick={() => void controls.current?.dolly(-span * 0.15, true)} />
        <Button size="sm" variant="secondary" iconOnly icon={<House />} aria-label="Back to the starting view" onClick={reset} />
        {pickedAt && <Button size="sm" variant="secondary" iconOnly icon={<Focus />} aria-label="Look at this unit" title="Look at this unit" onClick={lookAtPicked} />}
      </div>}
    </div>
  )
}

/**
 * Task D.12: one unit on its own, redrawn as its box changes (unit type box, list View, Site designer unit box).
 * Drawn by the same Unit as the shop, so every shape and glass style matches the design exactly.
 */
export function UnitPreview({ unit, glass, library, themeId = null, piece, level }: {
  unit?: SceneUnit
  glass?: GlassStyle
  library: Library
  themeId?: number | null
  piece?: LonePiece
  /** Task F.52: the unit with its props, seen close at this level (mm in the unit's frame), from as high as the level above lets one look in. */
  level?: Pick<Level, 'x0' | 'x1' | 'z0' | 'z1' | 'y' | 'clear'>
}) {
  const look = useMemo(() => makeLook(library, themeId), [library, themeId])
  const material = useMaterials()
  const types = useMemo(() => [{ id: unit?.unitTypeId, glass }] as UnitTypeOption[], [unit?.unitTypeId, glass])
  const ok = !!unit && unit.widthMm > 0 && unit.heightMm > 0 && unit.depthMm > 0
  const pieces = useMemo(() => (level && unit ? scenePieces({ walls: [], freeUnits: [{ ...unit, xMm: 0, yMm: 0, rotationDegrees: 0 }] } as unknown as SceneShop, types, library.props) : []), [level, unit, types, library.props])
  const high = level ? Math.min(400, level.clear) : 0
  const up = level ? Math.min(1.1, level.clear / Math.max(1, level.z1 - level.z0)) : 0
  return (
    <Canvas role="img" aria-label="3D picture of the unit. Drag to turn, pinch or scroll to zoom." gl={{ toneMapping: NeutralToneMapping }} dpr={[1, 1.75]} camera={{ fov: 35, position: level ? [0.5, level.y * M + 3 * up, 3] : [1.6, 1.4, 3.2] }}>
      <color attach="background" args={[token('--sunken') || '#EEEEEE']} />
      <hemisphereLight args={['#FFFFFF', '#8A8378', 1.4]} />
      <directionalLight position={[3, 5, 4]} intensity={1.6} />
      <directionalLight position={[-3, 3, -2]} intensity={0.5} />
      <Environment resolution={64} frames={1}>
        <color attach="background" args={['#C8C4BC']} />
        <Lightformer intensity={2} position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[10, 10, 1]} />
        <Lightformer intensity={1} position={[0, 1, 5]} scale={[10, 2, 1]} />
      </Environment>
      {/* Refits when the size changes (a lone tray or base by a new key); a blank or 0 size draws nothing until it is typed. */}
      {level && ok ? (
        <>
          <Unit unit={unit!} at={{ x: 0, z: 0, rotationY: 0 }} look={look} material={material} unitTypes={types} lit spotLit />
          <PropInstances pieces={pieces} props={library.props} look={look} />
          <OutlineBox colour={PICKED} rotationY={0} position={[((level.x0 + level.x1) / 2) * M, level.y * M, ((level.z0 + level.z1) / 2) * M]} scale={[(level.x1 - level.x0) * M, 2 * M, (level.z1 - level.z0) * M]} />
          <Bounds fit observe margin={1.05}>
            <mesh visible={false} geometry={CUBE} position={[((level.x0 + level.x1) / 2) * M, (level.y + high / 2) * M, ((level.z0 + level.z1) / 2) * M]} scale={[(level.x1 - level.x0) * M, high * M, (level.z1 - level.z0) * M]} />
          </Bounds>
        </>
      ) : (
        <Bounds key={piece ? JSON.stringify(piece) : undefined} fit clip observe margin={1.15}>
          {piece ? <Lone piece={piece} look={look} material={material} />
            : ok && <Unit unit={unit!} at={{ x: 0, z: 0, rotationY: 0 }} look={look} material={material} unitTypes={types} lit spotLit />}
        </Bounds>
      )}
      {/* 10 cm squares, a stronger line every metre, on the floor. */}
      <Grid infiniteGrid cellSize={0.1} sectionSize={1} cellColor={token('--line')} sectionColor={token('--line-strong')} fadeDistance={12} />
      <OrbitControls makeDefault maxPolarAngle={Math.PI / 2 - 0.05} />
    </Canvas>
  )
}

/** A tray or a base on its own, for the Design library's tray and base type boxes (task E.9: live picture while typing). */
export type LonePiece = { tray: SceneTray } | { base: SceneBase }

function Lone({ piece, look, material }: { piece: LonePiece; look: Look; material: GetMaterial }) {
  if ('tray' in piece) {
    const t = piece.tray
    if (!(t.widthMm > 0 && t.depthMm > 0 && t.heightMm > 0 && t.rows > 0 && t.columns > 0)) return null
    const { body, pads } = trayBoxes(t)
    return (
      <>
        <BoxInstances boxes={body} material={material(look.paint('board', t.colourId))} />
        <BoxInstances boxes={pads} material={material(look.paint('propBody', t.padColourId))} />
      </>
    )
  }
  const b = piece.base
  if (!(b.widthMm > 0 && b.depthMm > 0 && b.heightMm > 0 && b.tiers > 0)) return null
  const each = b.heightMm / b.tiers
  const tiers: BaseTier[] = Array.from({ length: b.tiers }, (_, t) => ({
    baseNo: 1, x: 0, z: 0, bottom: t * each, widthMm: b.widthMm - 2 * b.stepMm * t, depthMm: b.depthMm - 2 * b.stepMm * t, heightMm: each, top: t === b.tiers - 1,
  })).filter((t) => t.widthMm > 0 && t.depthMm > 0)
  return <BaseBlock base={b} tiers={tiers} lift={0} look={look} material={material} />
}

/** Task F.30: where the press meets this unit (anything of it: cabinet, glass, a prop), or null when something solid is in front. */
function pressOn(list: Hits, unit: UnitPath) {
  for (const i of list) {
    const g = i.object.userData.grab as GroupHit | GroupHit[] | undefined
    let path = (Array.isArray(g) ? g[i.instanceId ?? -1] : g)?.unit
    for (let o: Object3D | null = i.object; !path && o; o = o.parent) path = o.userData.unit as UnitPath | undefined
    if (path === unit) return i.point
    if (isSolid(i.object)) return null
  }
  return null
}

/**
 * Task F.15 (owner, 21 Dec 2026): a press on a tray or a prop the editor may move starts dragging its whole group, flat at the
 * height pressed; a press anywhere else turns the camera as before (finger and mouse the same). The camera is held still
 * while dragging. Without `drag` it only draws its children. Task F.22: a prop moves alone unless `wholeRow`; `onHold` tells
 * what is held (null = let go). Task F.23: a base moves too, when pressed itself. Task F.25: `pressedRef` keeps
 * what the last press could grab, for the tap that may follow. Task F.30: the unit tapped (`chosenUnit`) moves when anything
 * of it is pressed, its props too; no other unit does, so a drag elsewhere still turns the camera.
 */
export function Grabbable({ drag, moves, chosenUnit, unitTurn, wholeRow, upright = false, pressedRef, moving, onHold, onTap, controls, children }: { /** Task K.2b: things hang flat on a board seen from the front: the finger is followed on that board. */ upright?: boolean; drag?: GroupDrag; moves?: UnitMoves; chosenUnit: UnitPath | null; unitTurn: number; wholeRow: boolean; pressedRef: RefObject<GroupHit | null>; moving: MovingStore; onHold: (hit: GroupHit | null, landed?: boolean) => void; onTap?: (e: ThreeEvent<MouseEvent>) => void; controls: RefObject<CameraControls | null>; children: ReactNode }) {
  const { camera, gl, get } = useThree()
  const dragging = useRef(false)
  const pressed = useRef<Event | null>(null)
  const root = useRef<Group>(null)
  if (!drag) return children
  const el = gl.domElement
  const firstHit = (list: Parameters<typeof firstSeen>[0]) => firstSeen(list, (hit) => (drag.canDrag(hit) ? hit : null))
  // Task F.21: a finger just beside a small prop or tray still grabs it: rays in rings round the press, nearest ring first.
  // Never a base (task F.23): it is big enough to press itself.
  const nearHit = (x: number, y: number, reach: number) => {
    const [r, ray, ndc] = [el.getBoundingClientRect(), new Raycaster(), new Vector2()]
    for (let d = REACH_STEP_PX; d <= reach; d += REACH_STEP_PX)
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4
        ndc.set(((x + d * Math.cos(a) - r.left) / r.width) * 2 - 1, -((y + d * Math.sin(a) - r.top) / r.height) * 2 + 1)
        ray.setFromCamera(ndc, camera)
        const [hits, state] = [ray.intersectObject(root.current!), get()]
        const found = firstHit(state.events.filter?.(hits as Parameters<NonNullable<typeof state.events.filter>>[0], state) ?? hits) // task K.2a: not what is cut away
        if (found && found.hit.base === undefined) return found
      }
    return null
  }
  const down = (e: ThreeEvent<PointerEvent>) => {
    if (dragging.current || (moving.get() && !moving.get()!.landed) || e.button !== 0 || pressed.current === e.nativeEvent) return // (or an arrow is held) handled on the first thing under the finger
    pressed.current = e.nativeEvent
    pressedRef.current = null
    // Anything grabbable straight under the finger (behind glass, not behind anything solid), else (finger or pen only) one just beside it.
    let found = firstHit(e.intersections)
    if (e.pointerType !== 'mouse' && (!found || found.hit.base !== undefined)) {
      const near = nearHit(e.clientX, e.clientY, found ? REACH_STEP_PX : FINGER_REACH_PX) // on a base only a prop touching the finger wins, so the base itself can be tapped and dragged (task F.25)
      if (near && (!found || near.hit.unit === found.hit.unit)) found = near
    }
    const onUnit = chosenUnit && moves && pressOn(e.intersections, chosenUnit)
    if (onUnit) {
      // A tap here still picks the prop, tray or base touched; only a slide moves the unit.
      pressedRef.current = found?.hit.unit === chosenUnit ? found.hit : null
      const free = chosenUnit.startsWith('free')
      return hold(e, onUnit, { unit: chosenUnit, rotationY: 0 }, free ? 0 : unitTurn, () => moves.begin(chosenUnit))
    }
    if (!found) return // the camera turns
    pressedRef.current = found.hit
    const hit = wholeRow ? { ...found.hit, piece: undefined } : found.hit
    hold(e, found.point, hit, hit.rotationY, () => drag.begin(hit))
  }
  /** Follows the finger flat at the height pressed until it lifts, the camera held still. Task F.52: the see-through copy goes along; the design changes on release. */
  const hold = (e: ThreeEvent<PointerEvent>, point: Vector3, hit: GroupHit, rotationY: number, begin: () => Move | null) => {
    e.stopPropagation()
    const [id, start, plane, ray, at] = [e.pointerId, point.clone(), upright ? new Plane(new Vector3(0, 0, 1), -point.z) : new Plane(new Vector3(0, 1, 0), -point.y), new Raycaster(), new Vector3()]
    holdCamera(controls.current, true) // stops the turn the camera began on the same press
    el.setPointerCapture(id)
    setCursor(el, 'grabbing')
    dragging.current = true
    onHold(hit)
    let going: Move | null | undefined // begun once the finger slides
    const magnet = magnetMm((2 * camera.position.distanceTo(point) * Math.tan(((camera as PerspectiveCamera).fov * Math.PI) / 360)) / el.getBoundingClientRect().height / M)
    let slid = false // task F.33: a tap only picks; whatever it is, it moves once the finger really slides
    let last = { x: e.clientX, y: e.clientY }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      last = { x: ev.clientX, y: ev.clientY }
      slid ||= slidFrom(e, ev)
      if (!slid) return
      const r = el.getBoundingClientRect()
      ray.setFromCamera(new Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera)
      if (!ray.ray.intersectPlane(plane, at)) return // pointed above the horizon
      const { dx, dz } = toUnitMm(at.x - start.x, at.z - start.z, rotationY)
      if (going === undefined) going = begin()
      if (going) moving.set({ hit, move: going, at: going.to(dx, dz, magnet), arrows: false })
    }
    const up = (ev: PointerEvent) => { if (ev.pointerId === id) finish(true) }
    const lost = (ev: PointerEvent) => { if (ev.pointerId === id) finish(false) } // the device took the touch away: it stays where it was
    // Task F.32: a second finger means a pinch, not a drag: nothing moved.
    const second = (ev: PointerEvent) => {
      if (ev.pointerId === id) return
      pressed.current = ev // the scene hears this press after the canvas: it must not start a drag of its own
      finish(false)
      // The camera left the first finger alone: tell it where that is now, so the two together zoom.
      el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: id, pointerType: e.pointerType, clientX: last.x, clientY: last.y, button: -1, buttons: 1, bubbles: true }))
    }
    const finish = (land: boolean) => {
      el.removeEventListener('pointerdown', second)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', lost)
      holdCamera(controls.current, false)
      setCursor(el, '')
      dragging.current = false
      if (land) going?.end()
      moving.set(null)
      onHold(null, land && !!going && !wholeUnit(hit))
    }
    el.addEventListener('pointerdown', second)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', lost)
  }
  // A hand over what can be dragged (mouse); the nearest such thing wins, like a press.
  const hover = (e: ThreeEvent<PointerEvent>) => {
    if (dragging.current) return
    const hit = (chosenUnit && pressOn(e.intersections, chosenUnit)) || firstHit(e.intersections)
    if (hit) e.stopPropagation()
    setCursor(el, hit ? 'grab' : '')
  }
  return (
    <group ref={root} onClick={onTap} onPointerDown={down} onPointerMove={hover} onPointerOut={() => { if (!dragging.current) setCursor(el, '') }}>
      {children}
    </group>
  )
}

/** Task F.18: a unit's form path to the unit and where it stands (the same placing as the drawing above). */
function unitAt(shop: SceneShop, points: Point[], path: UnitPath) {
  const [a, b] = path.match(/\d+/g)!.map(Number) // walls.<i>.units.<j> or freeUnits.<j>
  if (path.startsWith('walls.')) {
    const [i, j] = [a!, b!]
    const unit = shop.walls[i]?.units[j]
    return unit && points[i + 1] ? { unit, at: placeWallUnit(points[i]!, points[i + 1]!, unit.fromLeftMm, unit.widthMm, unit.depthMm) } : null
  }
  const unit = shop.freeUnits[a!]
  return unit ? { unit, at: placeFreeUnit(unit.xMm, unit.yMm, unit.rotationDegrees) } : null
}

/** A box's outline drawn over everything (metres); never in the way of a tap or a drag. `dashed`: it does not fit there. */
export function OutlineBox({ colour, dashed, rotationY, position, scale }: { colour: string; dashed?: boolean; rotationY: number; position: [number, number, number]; scale: [number, number, number] }) {
  const dash = Math.min(0.25, Math.max(0.05, 0.05 / Math.max(...scale))) // of a side: about 50 mm, but never too fine to see on a small prop
  return <Edges geometry={CUBE} lineWidth={OUTLINE_PX} color={colour} dashed={dashed} dashSize={dash} gapSize={dash * 0.7} depthTest={false} transparent raycast={noRaycast} renderOrder={2} rotation={[0, rotationY, 0]} position={position} scale={scale} />
}

/** The box round a unit (20 mm clear of it), prop, row, tray group or base (5 mm); `fits` puts a tick or a cross on top (task F.52). */
export function Outline({ hit, spot: { unit, at }, glass, props, colour, fits }: { hit: GroupHit; spot: UnitSpotAt; glass: GlassStyle; props: Library['props']; colour: string; fits?: boolean }) {
  const [c, s, clear] = [Math.cos(at.rotationY), Math.sin(at.rotationY), wholeUnit(hit) ? 40 : 10]
  return boxesOf(unit, glass, props, hit).map((b, k) => {
    const t = b.turned // task K.3: it stands turned, and so does its outline
    const [x, z] = t ? [t.x, t.z] : [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]
    const [w, d] = t ? [t.widthMm, t.depthMm] : [b.x1 - b.x0, b.z1 - b.z0]
    const [wx, wz] = [at.x + (x * c + z * s) * M, at.z + (-x * s + z * c) * M]
    return (
      <group key={k}>
        <OutlineBox colour={colour} dashed={fits === false} rotationY={at.rotationY - ((t?.degrees ?? 0) * Math.PI) / 180} position={[wx, ((b.y0 + b.y1) / 2) * M, wz]} scale={[(w + clear) * M, (b.y1 - b.y0 + clear) * M, (d + clear) * M]} />
        {fits !== undefined && k === 0 && <Badge fits={fits} position={[wx, (b.y1 + clear) * M, wz]} />}
      </group>
    )
  })
}

const BADGE_PX = 24
const badges = new Map<boolean, CanvasTexture>()
/** A white tick on green or a white cross on red, made once each. */
function badge(fits: boolean) {
  let picture = badges.get(fits)
  if (!picture) {
    picture = fadeTexture(64, 64, (g) => {
      g.fillStyle = fits ? FITS : NO
      g.beginPath()
      g.arc(32, 32, 30, 0, 2 * Math.PI)
      g.fill()
      g.strokeStyle = '#FFFFFF'
      g.lineWidth = 8
      g.lineCap = g.lineJoin = 'round'
      g.stroke(new Path2D(fits ? 'M18 33 L28 43 L46 22' : 'M21 21 L43 43 M43 21 L21 43'))
    })
    badges.set(fits, picture)
  }
  return picture
}

/** The tick or cross standing on the box, as big on the screen from near and far. */
function Badge({ fits, position }: { fits: boolean; position: [number, number, number] }) {
  const { camera, size } = useThree()
  const across = (BADGE_PX * 2 * Math.tan(((camera as PerspectiveCamera).fov * Math.PI) / 360)) / size.height
  return (
    <sprite position={position} center={[0.5, 0]} scale={[across, across, 1]} renderOrder={3} raycast={noRaycast}>
      <spriteMaterial key={String(fits)} map={badge(fits)} sizeAttenuation={false} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  )
}

type UnitSpotAt = NonNullable<ReturnType<typeof unitAt>>
/** Task F.52: what a move is measured in: the unit's own frame, or the plan for a free-standing unit (scene/landing.ts). */
const frameOf = (hit: GroupHit, at: UnitSpotAt['at']) => (wholeUnit(hit) && hit.unit.startsWith('free') ? { x: 0, z: 0, rotationY: 0 } : at)

/** Task F.52: while something is dragged it stays where it is; its see-through copy goes with the finger, and over red a green one waits where it will land. */
export function Landings({ store, ...scene }: { store: MovingStore } & SceneOf) {
  const now = useMoving(store)
  const path = now?.hit.unit
  const spot = useMemo(() => (path ? unitAt(scene.shop, scene.points, path) : null), [scene.shop, scene.points, path]) // the same at each step, so a unit's copy is drawn once
  if (!now || !spot || now.landed) return null
  const { hit, move, at } = now
  const frame = frameOf(hit, spot.at)
  const [c, s] = [Math.cos(frame.rotationY), Math.sin(frame.rotationY)]
  const copy = (to: { dx: number; dz: number }, fits: boolean, key: string) => {
    const whole = wholeUnit(hit)
    // A unit is drawn once and shifted; anything else is drawn as it lands: trays pack, props go up a step.
    return (
      <group key={key} position={whole ? [(to.dx * c + to.dz * s) * M, 0, (-to.dx * s + to.dz * c) * M] : [0, 0, 0]}>
        <Copy {...scene} hit={hit} unit={whole ? spot.unit : move.look(to)} at={spot.at} fits={fits} />
      </group>
    )
  }
  return (
    <>
      {copy(at, !at.why, 'finger')}
      {at.why && (at.good.dx !== 0 || at.good.dz !== 0) && copy(at.good, true, 'waits')}
      <group position={[frame.x, 0, frame.z]} rotation={[0, frame.rotationY, 0]}>
        {at.guides.map((g, k) => <GuideLine key={k} points={g.line.map((p) => p.map((v) => v * M) as [number, number, number])} color={FITS} lineWidth={3} depthTest={false} transparent raycast={noRaycast} renderOrder={2} />)}
      </group>
    </>
  )
}

interface SceneOf {
  shop: SceneShop
  points: Point[]
  look: Look
  material: GetMaterial
  library: Library
  unitTypes: UnitTypeOption[]
}

export function Copy({ hit, unit, at, fits, look, material, library, unitTypes }: Omit<SceneOf, 'shop' | 'points'> & { hit: GroupHit; unit: SceneUnit; at: UnitSpotAt['at']; fits: boolean }) {
  const glass = unitTypes.find((t) => t.id === unit.unitTypeId)?.glass ?? 'Front'
  const drawn = useMemo(() => {
    const whole = wholeUnit(hit)
    const bases = unit.bases ?? []
    // A base takes its sub-bases, trays and props along.
    const goes = (no: number | undefined) => hit.base !== undefined && !!no && (no === hit.base + 1 || bases[no - 1]?.onBase === hit.base + 1)
    const pieces = unitPieces(unit, at, hit.unit, glass, library.props)
      .filter((p) => whole || goes(unit.placements[p.hit.placement!]!.onBase) || (p.hit.placement === hit.placement && (hit.piece === undefined || p.hit.piece === hit.piece)))
    const tiers = baseTiers(unit, glass, bases)
    const lift = unit.fromFloorMm ?? 0
    return (
      <SeeThrough>
        {whole ? (
          <>
            <Unit unit={unit} at={at} look={look} material={material} unitTypes={unitTypes} />
            {hit.unit.startsWith('walls') && unit.pillarAfterMm > 0 && (
              <group position={[at.x, 0, at.z]} rotation={[0, at.rotationY, 0]}>
                <mesh geometry={CUBE} position={[((unit.widthMm + unit.pillarAfterMm) / 2) * M, (unit.heightMm * M) / 2, 0]} scale={[unit.pillarAfterMm * M, unit.heightMm * M, unit.depthMm * M]} material={material(look.paint('pillar', unit.pillarColourId))} />
              </group>
            )}
          </>
        ) : (
          <group position={[at.x, lift * M, at.z]} rotation={[0, at.rotationY, 0]}>
            {bases.map((b, i) => goes(i + 1) && <BaseBlock key={`b${i}`} base={b} tiers={tiers.filter((t) => t.baseNo === i + 1)} lift={lift} look={look} material={material} />)}
            {unit.trays?.map((t, i) => (i === hit.tray || goes(t.onBase)) && <TrayGroup key={`t${i}`} unit={unit} glass={glass} tray={t} lift={lift} look={look} material={material} />)}
            <Steps unit={unit} glass={glass} look={look} material={material} only={(h) => (h.base !== undefined ? goes(h.base + 1) : h.tray !== undefined ? h.tray === hit.tray || goes(unit.trays![h.tray]!.onBase) : goes(unit.placements[h.placement!]!.onBase) || (h.placement === hit.placement && (hit.piece === undefined || h.piece === hit.piece)))} />
          </group>
        )}
        <PropInstances pieces={pieces} props={library.props} look={look} shadows={false} />
      </SeeThrough>
    )
  }, [hit, unit, at, glass, look, material, library.props, unitTypes])
  return <>{drawn}<Outline hit={hit} spot={{ unit, at }} glass={glass} props={library.props} colour={fits ? FITS : NO} fits={fits} /></>
}

/** Everything inside in its own colours, but see-through. */
function SeeThrough({ children }: { children: ReactNode }) {
  const root = useRef<Group>(null)
  const [made] = useState(() => new Map<Material, Material>())
  useEffect(() => () => made.forEach((m) => m.dispose()), [made])
  const clear = (m: Material) => {
    if (m.userData.seeThrough) return m
    let copy = made.get(m)
    if (!copy) {
      copy = m.clone()
      copy.userData = { seeThrough: true }
      copy.opacity = (m.transparent ? m.opacity : 1) * 0.6
      copy.transparent = true
      Object.assign(copy, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) // no flicker on what it slides over
      made.set(m, copy)
    }
    return copy
  }
  useFrame(() => root.current?.traverse((o) => { // each frame: a picture or model may come in later
    if (!(o instanceof Mesh)) return
    o.castShadow = false
    o.material = Array.isArray(o.material) ? o.material.map(clear) : clear(o.material)
  }))
  return <group ref={root}>{children}</group>
}

/** A hit without a prop, tray or base means the unit itself (task F.30). */
const wholeUnit = (h: GroupHit | null) => !!h && h.placement === undefined && h.tray === undefined && h.base === undefined

/** Task F.25: the name and the Remove buttons for what was tapped; null when it is no longer there. */
function removeBar(hit: GroupHit, unit: SceneUnit, pieces: ScenePiece[], library: Library): { name: string; buttons: { label: string; one?: boolean }[] } | null {
  const tray = hit.tray !== undefined ? unit.trays?.[hit.tray] : undefined
  if (tray) {
    return { name: thingName(hit, unit, library), buttons: tray.count > 1 ? [{ label: 'Remove one', one: true }, { label: `Remove all ${tray.count}` }] : [{ label: 'Remove' }] }
  }
  const bases = unit.bases ?? []
  if (hit.base !== undefined && bases[hit.base]) {
    const to = numbersAfterRemoving(bases, hit.base)
    const loaded = bases.some((b) => b.onBase === hit.base! + 1) || [...unit.placements, ...(unit.trays ?? [])].some((x) => !!x.onBase && to(x.onBase) === 0)
    return { name: thingName(hit, unit, library), buttons: [{ label: loaded ? 'Remove with all on it' : 'Remove' }] }
  }
  const row = hit.placement !== undefined ? piecesOfHit(pieces, hit) : []
  return row[0] ? { name: thingName(hit, unit, library), buttons: [{ label: hit.piece === undefined ? `Remove row (${row.length})` : 'Remove' }] } : null
}

/** Task F.52: a prop whose size is known can be arranged in patterns. */
const sized = (hit: GroupHit, unit: SceneUnit, library: Library) => {
  const prop = hit.placement !== undefined ? library.props.find((x) => x.id === unit.placements[hit.placement!]?.propId) : undefined
  return !!prop?.lengthMm && !!prop.widthMm
}

/** The pieces a hit means: one prop, or its whole row. */
const piecesOfHit = (pieces: ScenePiece[], hit: GroupHit) =>
  pieces.filter((p) => p.hit.unit === hit.unit && p.hit.placement === hit.placement && (hit.piece === undefined || p.hit.piece === hit.piece))

/** Hands the page a function that draws one frame and reads it back as a PNG (the buffer is not kept between frames). */
export function Snapshotter({ targetRef }: { targetRef: RefObject<TakeSnapshot | null> }) {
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

/** The floor (`shine`: it reflects the shop); with `ceiling`, the same outline at the tallest wall's height, seen from below (walk mode only). */
function Floor({ shop, look, material, ceiling = false, shine = false }: { shop: SceneShop; look: Look; material: GetMaterial; ceiling?: boolean; shine?: boolean }) {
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
      {shine && <FloorShine shape={shape} material={look.paint('floor', shop.floorColourId).material} />}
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
    return addFinish(new MeshStandardMaterial({ map, roughness: l.roughness, metalness: l.metalness }), base.hex, base.material)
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
    })
  })

  return walls.map((w, i) => {
    const paint = material(look.paint('wall', w.wall.colourId, shop.wallColourId))
    const [a, b] = [plan.points[i]!, plan.points[i + 1]!]
    return (
      <group key={i} userData={{ wall: i }}>
        <group ref={(g) => void (groups.current[i] = g)}>
          {[...w.pieces, ...w.pillars].map((p, k) => (
            <mesh key={k} geometry={CUBE} position={p.position} rotation={[0, p.rotationY, 0]} scale={p.size} material={paint} />
          ))}
          <WallFinish wall={w.wall} a={a} b={b} topMm={w.wall.heightMm} paint={paint} />
        </group>
      </group>
    )
  })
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
    return fluteGeometry(columns, w, Math.min(w * 0.35, 25), topMm)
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

export function Unit({ unit, at, path, look, material, unitTypes, lit = false, spotLit = false, open = false }: {
  unit: SceneUnit
  at: { x: number; z: number; rotationY: number }
  /** Its form path in the shop (task F.15: its trays may be dragged); none in a lone unit picture. */
  path?: GroupHit['unit']
  look: Look
  material: GetMaterial
  unitTypes: UnitTypeOption[]
  /** Task D.20: casts its warm light on the props (only the first few lit units do). */
  lit?: boolean
  /** Task K.2a: drawn without its glass and light strips (one level open on its own). */
  open?: boolean
  /** Task D.21: its top spotlight casts real light (within the same limit). */
  spotLit?: boolean
}) {
  const glass = unitTypes.find((t) => t.id === unit.unitTypeId)?.glass ?? 'Front'
  const parts = useMemo(() => unitParts(unit, glass), [unit, glass])
  const arch = useMemo(() => archOf(unit, glass), [unit, glass])
  const light = lit ? unitLight(unit, glass) : null
  const spots = useMemo(() => unitSpots(unit, glass), [unit, glass])
  const niche = useMemo(() => nicheBody(unit, glass), [unit, glass])
  const archMeshes = useArch(niche ? null : arch)
  const shapeMeshes = useShape(unit, glass)
  const slabs = useSlabs(unit, glass)
  const own = isNiche(unit, glass) ? levelLook(unit, 0) : undefined // task K.2b: a niche is one level: its back is that level's
  const backdrop = look.backdrop(own?.backdropId ?? unit.backdropId)
  const panel = shapeMeshes?.hexBody ? undefined : parts.find((p) => p.part === 'back')
  const picture = useBackdrop(backdrop, look.files, panel ? panel.size[0] / M : shapeMeshes?.hexBack ? unit.widthMm : 0, panel ? panel.size[1] / M : shapeMeshes?.hexBack ? unit.heightMm : 0)

  const paints: Record<UnitPart, Paint> = {
    cabinet: look.paint('cabinet', unit.cabinetColourId),
    back: look.paint('back', own?.backColourId),
    // Task K.2a: a counter has no back, so its level's own colour lines the floor under the glass.
    deck: isWallType(glass) ? look.paint('deck') : look.paint('lining', levelLook(unit, 0)?.backColourId),
    shelf: look.paint('shelf', unit.shelfColourId),
    glass: look.paint('glass', unit.glassColourId),
    board: look.paint(railHeights(unit, glass).length ? 'rail' : 'board', unit.boardColourId),
    pillar: look.paint('pillar', unit.pillarColourId),
    light: look.paint('back'), // drawn with LIGHT
    drawer: look.paint('cabinet', unit.cabinetColourId),
    handle: look.paint('pillar', unit.pillarColourId),
    gap: look.paint('cabinet'), // drawn with GAP
  }
  const back = unit.mirrorBack && !own?.backColourId && !own?.backdropId ? MIRROR : picture
  const inMotion = useContext(MotionContext) !== null // the one-counter picture
  const partMaterial = (part: UnitPart) => (part === 'light' ? (inMotion ? WARM_LIGHT : LIGHT) : part === 'gap' ? GAP : part === 'back' && back ? back : material(paints[part], false, part))
  return (
    <group position={[at.x, (unit.fromFloorMm ?? 0) * M, at.z]} rotation={[0, at.rotationY, 0]} userData={{ unit: path }}>
      {shapeMeshes?.frame && (
        <>
          <mesh geometry={shapeMeshes.frame} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH - PANEL) * M]} scale={M} material={material(paints.cabinet)} />
          <mesh geometry={shapeMeshes.trim} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH) * M]} scale={M} material={material(paints.pillar)} />
        </>
      )}
      {shapeMeshes?.hexBody && (
        <>
          <mesh geometry={shapeMeshes.hexBody} position={[0, 0, -unit.depthMm / 2 * M]} scale={M} material={material(paints.cabinet, false, 'cabinet')} />
          <mesh geometry={shapeMeshes.hexBack!} position={[0, 0, -unit.depthMm / 2 * M]} scale={M} material={back ?? material(paints.back, false, 'back')} />
          <mesh geometry={shapeMeshes.trim} position={[0, 0, (unit.depthMm / 2 - TRIM_DEPTH + (shapeMeshes.edge ? 2 : 0)) * M]} scale={M} material={material(paints.pillar, false, 'pillar')} />
          {shapeMeshes.edge && <mesh geometry={shapeMeshes.edge} position={[0, 0, (unit.depthMm / 2 - TRIM_DEPTH + 2) * M]} scale={M} material={material(paints.pillar, false, 'pillar')} />}
          {shapeMeshes.floor && <mesh geometry={shapeMeshes.floor} position={[0, 0, (-unit.depthMm / 2 + PANEL) * M]} scale={M} material={material(paints.deck, false, 'deck')} />}
          {litAt(unit, 0) && shapeMeshes.crown !== undefined && <mesh geometry={DISC} position={[0, (shapeMeshes.crown - 4) * M, 0]} scale={[0.045, 0.008, 0.045]} material={inMotion ? WARM_LIGHT : LIGHT} />}
          {!open && glass === 'Front' && unit.glassHeightMm > 0 && (
            <mesh geometry={shapeMeshes.hexGlass!} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH) * M]} scale={M} material={material(paints.glass)} renderOrder={1} />
          )}
        </>
      )}
      {slabs.map((sl, k) => (
        <mesh key={`s${k}`} geometry={sl.geometry} position={[0, sl.bottom * M, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={M} material={partMaterial(sl.part)} renderOrder={sl.part === 'glass' ? 1 : 0} />
      ))}
      {light && <pointLight position={light.position} distance={light.distance} decay={2} intensity={LIGHT_STRENGTH} color={LIGHT_COLOUR} />}
      {spots.map((spot, k) => <TopSpot key={`t${k}`} spot={spot} real={spotLit && !isBoxCase(unit, glass)} />)}
      {parts.map((p, k) => (niche || (open && (p.part === 'glass' || p.part === 'light')) ? null :
        <mesh key={k} geometry={CUBE} position={p.position} rotation={[p.tiltX ?? 0, 0, 0]} scale={p.size} material={partMaterial(p.part)} renderOrder={p.part === 'glass' ? 1 : 0} />
      ))}
      <LevelLooks unit={unit} glass={glass} look={look} material={material} />
      <UnitBases unit={unit} glass={glass} look={look} material={material} hit={path && ((base) => ({ unit: path, base, rotationY: at.rotationY }))} />
      <Steps unit={unit} glass={glass} look={look} material={material} path={path} rotationY={at.rotationY} />
      <UnitTrays unit={unit} glass={glass} look={look} material={material} hit={path && ((tray) => ({ unit: path, tray, rotationY: at.rotationY }))} />
      {archMeshes && (
        <>
          <mesh geometry={archMeshes.corners} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH - PANEL) * M]} scale={M} material={material(paints.cabinet)} />
          <mesh geometry={archMeshes.trim} position={[0, 0, (unit.depthMm / 2 - GLASS - TRIM_DEPTH) * M]} scale={M} material={material(paints.pillar)} />
        </>
      )}
    </group>
  )
}

/** Task E.8a: the unit's bases and sub-bases on its deck, in the unit's own frame (its group already stands at its hanging height). */
function UnitBases({ unit, glass, look, material, hit }: { unit: SceneUnit; glass: GlassStyle; look: Look; material: GetMaterial; hit?: (base: number) => GroupHit }) {
  const tiers = useMemo(() => baseTiers(unit, glass, unit.bases ?? []), [unit, glass])
  if (!tiers.length) return null
  return (unit.bases ?? []).map((b, i) => (
    <Dropped key={i} hit={hit?.(i)}><BaseBlock base={b} tiers={tiers.filter((t) => t.baseNo === i + 1)} lift={unit.fromFloorMm ?? 0} look={look} material={material} hit={hit?.(i)} /></Dropped>
  ))
}

/** Task E.9: the unit's trays, one group at a time, in the unit's own frame. */
function UnitTrays({ unit, glass, look, material, hit }: { unit: SceneUnit; glass: GlassStyle; look: Look; material: GetMaterial; hit?: (tray: number) => GroupHit }) {
  return (unit.trays ?? []).map((t, i) => <Dropped key={i} hit={hit?.(i)}><TrayGroup unit={unit} glass={glass} tray={t} lift={unit.fromFloorMm ?? 0} look={look} material={material} hit={hit?.(i)} /></Dropped>)
}

/** Task K.3: the step under everything raised, in the colour of the bases; a tap on it means what stands on it. `only`: of what is on its way. */
function Steps({ unit, glass, look, material, path, rotationY = 0, only }: { rotationY?: number; unit: SceneUnit; glass: GlassStyle; look: Look; material: GetMaterial; path?: GroupHit['unit']; only?: (hit: Omit<GroupHit, 'unit' | 'rotationY'>) => boolean }) {
  const steps = useMemo(() => stepsOf(unit, glass, look.props), [unit, glass, look.props])
  const lift = unit.fromFloorMm ?? 0
  return steps.map((s, k) => (only && !only(s.hit) ? null : (
    <mesh key={k} geometry={CUBE} position={[s.x * M, (s.bottom + s.h / 2 - lift) * M, s.z * M]} rotation={[0, (-s.turn * Math.PI) / 180, 0]} scale={[s.w * M, s.h * M, s.d * M]} material={material(look.paint('base'), false, 'step')} userData={{ grab: path && { ...s.hit, unit: path, rotationY } }} />
  )))
}

/** Task K.2a: a base or a group of trays that was just added comes down into its place. */
function Dropped({ hit, children }: { hit?: GroupHit; children: ReactNode }) {
  const motion = useContext(MotionContext)
  const group = useRef<Group>(null)
  useFrame(() => {
    if (!motion || !hit || !group.current) return
    const now = motion.at(hit, AT_REST, true).elements
    group.current.position.y = now[13]!
    group.current.visible = now[5]! > 0.01
  })
  return motion && hit ? <group ref={group}>{children}</group> : children
}
const AT_REST = new Matrix4()

/** One group of identical trays: every body box in the tray colour and every pad in the pad colour, each as one instanced mesh. */
function TrayGroup({ unit, glass, tray, lift, look, material, hit }: { unit: SceneUnit; glass: GlassStyle; tray: SceneTray; lift: number; look: Look; material: GetMaterial; hit?: GroupHit }) {
  const [body, pads] = useMemo(() => {
    const one = trayBoxes(tray)
    const places = trayPlaces(unit, glass, tray)
    const at = (list: TrayBox[]) => places.flatMap((p) => list.map((b) => { const t = turnAbout({ x: 0, z: 0, degrees: p.turn ?? 0 }, b.x, b.z); return { ...b, x: t.x + p.x, y: b.y + p.y - lift, z: t.z + p.z, turn: p.turn } }))
    return [at(one.body), at(one.pads)]
  }, [unit, glass, tray, lift])
  return (
    <>
      <BoxInstances boxes={body} material={material(look.paint('tray', tray.colourId), false, hit && `tray${hit.tray}`)} hit={hit} />
      <BoxInstances boxes={pads} material={material(look.paint('pad', tray.padColourId), false, hit && `pad${hit.tray}`)} hit={hit} />
    </>
  )
}

/** Boxes in mm (unit frame) drawn as one instanced cube mesh. */
function BoxInstances({ boxes, material, hit }: { boxes: TrayBox[]; material: Material; hit?: GroupHit }) {
  const place = useCallback((mesh: InstancedMesh | null) => {
    if (!mesh) return
    const [o] = [new Object3D()]
    boxes.forEach((b, k) => {
      o.position.set(b.x * M, b.y * M, b.z * M)
      o.rotation.set(b.tilt ?? 0, (-(b.turn ?? 0) * Math.PI) / 180, 0, 'YXZ') // the front edge down, the back up; then turned
      o.scale.set(b.w * M, b.h * M, b.d * M)
      o.updateMatrix()
      mesh.setMatrixAt(k, o.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [boxes])
  if (!boxes.length) return null
  return <instancedMesh key={boxes.length} ref={place} args={[CUBE, material, boxes.length]} userData={{ grab: hit }} />
}

/**
 * One base: each tier extruded upwards from its outline like useSlabs (y flipped, then stood up). The printed design is
 * stretched once over the top tier's face and once round the sides; the ledges of lower tiers keep the base colour.
 */
function BaseBlock({ base, tiers, lift, look, material, hit }: { base: SceneBase; tiers: BaseTier[]; lift: number; look: Look; material: GetMaterial; hit?: GroupHit }) {
  const printed = base.printOn !== 'None' && base.printBackdropId ? look.backdrop(base.printBackdropId) : null
  const picture = useBackdrop(printed, look.files, base.widthMm, base.depthMm)
  const key = `${base.shape}|${tiers.map((t) => `${t.widthMm}x${t.depthMm}x${t.heightMm}`).join(',')}`
  const geometries = useMemo(() => tiers.map((t) => {
    const g = new ExtrudeGeometry(new Shape(baseOutline(base.shape, t.widthMm, t.depthMm).map((p) => new Vector2(p.x, -p.y))), { bevelEnabled: false, curveSegments: 1, depth: t.heightMm })
    // Extrude UVs are in mm: the top face takes the picture once across the tier, the sides once round it.
    const [pos, uv] = [g.getAttribute('position'), g.getAttribute('uv')]
    const caps = g.groups[0]
    for (let i = 0; i < uv.count; i++) {
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)]
      if (caps && i >= caps.start && i < caps.start + caps.count) uv.setXY(i, x / t.widthMm + 0.5, y / t.depthMm + 0.5)
      else uv.setXY(i, Math.atan2(y, x) / (2 * Math.PI) + 0.5, z / t.heightMm)
    }
    return g
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds every size the tiers use
  }), [key])
  useEffect(() => () => { for (const g of geometries) g.dispose() }, [geometries])
  const paint = material(look.paint('base', base.colourId), false, hit && `base${hit.base}`)
  const top = picture && (base.printOn === 'Top' || base.printOn === 'TopAndSides') ? picture : paint
  const sides = picture && (base.printOn === 'Sides' || base.printOn === 'TopAndSides') ? picture : paint
  return tiers.map((t, k) => (
    <mesh key={k} geometry={geometries[k]} position={[t.x * M, (t.bottom - lift) * M, t.z * M]} rotation={[-Math.PI / 2, 0, (-(t.turnDegrees ?? 0) * Math.PI) / 180]} scale={M} material={[t.top ? top : paint, sides]} userData={{ grab: hit }} />
  ))
}

const [DISC, BEAM_CONE, POOL_PLANE] = [new CylinderGeometry(1, 1, 1, 24), new ConeGeometry(1, 1, 32, 1, true), new PlaneGeometry(1, 1)]
const SPOT_STRENGTH = 6
/** Weaker, wide and fading slowly: its edge must not show on the back so near. */
const NICHE_SPOT = 1.3

/** A soft white fade on a small canvas: `draw` paints it; used as the pool's picture and the cone's see-through fade. */
function fadeTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = [width, height]
  draw(canvas.getContext('2d')!)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

let spotLook: { pool: MeshBasicMaterial; wash: MeshBasicMaterial; beam: MeshBasicMaterial } | null = null
/** Task D.21: the pool (a scallop: bright at the top, fading down and out) and the faint cone, made once on first use. */
function spotMaterials() {
  spotLook ??= {
    pool: new MeshBasicMaterial({
      map: fadeTexture(64, 128, (c) => {
        c.scale(1, 2) // an upright oval
        const g = c.createRadialGradient(32, 6, 0, 32, 6, 34)
        g.addColorStop(0, 'rgba(255,236,200,1)')
        g.addColorStop(0.35, 'rgba(255,214,150,0.55)')
        g.addColorStop(1, 'rgba(255,200,130,0)')
        c.fillStyle = g
        c.fillRect(0, 0, 64, 64)
      }),
      transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false,
    }),
    // Task K.2b: over the whole back of a niche: warm at the top, fading softly down and out, so no edge of light is seen.
    wash: new MeshBasicMaterial({
      map: fadeTexture(128, 128, (c) => {
        const g = c.createRadialGradient(64, -20, 0, 64, -20, 150)
        for (let k = 0; k <= 10; k++) g.addColorStop(k / 10, `rgba(255,214,150,${(0.24 * Math.cos((k / 10) * (Math.PI / 2)) ** 2).toFixed(3)})`)
        c.fillStyle = g
        c.fillRect(0, 0, 128, 128)
      }),
      transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false,
    }),
    beam: new MeshBasicMaterial({
      color: new Color('#FFE2B0'),
      alphaMap: fadeTexture(4, 64, (c) => {
        const g = c.createLinearGradient(0, 0, 0, 64)
        g.addColorStop(0, '#666')
        g.addColorStop(1, '#000')
        c.fillStyle = g
        c.fillRect(0, 0, 4, 64)
      }),
      transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false,
    }),
  }
  return spotLook
}

/** Task D.21: the lamp, the pool on the back panel and the faint cone; a real spotlight on the props when `real`. */
export function TopSpot({ spot, real }: { spot: UnitSpot; real: boolean }) {
  const target = useMemo(() => new Object3D(), [])
  const { pool, wash, beam } = spotMaterials()
  const { wash: outline, pool: { width, height, y: middle }, lamp: [x, y, z] } = spot
  const washed = useMemo(() => {
    if (!outline || !hasArea(outline)) return null
    const g = new ShapeGeometry(new Shape(outline.map((p) => new Vector2(p.x, p.y))))
    const [pos, uv] = [g.getAttribute('position'), g.getAttribute('uv')]
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - x) / width + 0.5, (pos.getY(i) - middle) / height + 0.5)
    return g
  }, [outline, x, width, height, middle])
  useEffect(() => () => washed?.dispose(), [washed])
  const tall = y - spot.floorY
  return (
    <>
      <mesh geometry={DISC} position={[x * M, (y - 4) * M, z * M]} scale={[spot.lampRadius * M, 8 * M, spot.lampRadius * M]} material={LIGHT} />
      {washed && <mesh geometry={washed} position={[0, 0, spot.pool.z * M]} scale={M} material={wash} renderOrder={2} />}
      {!outline && <mesh geometry={BEAM_CONE} position={[x * M, (y - tall / 2) * M, z * M]} scale={[spot.coneRadius * M, tall * M, spot.coneRadius * M]} material={beam} renderOrder={2} />}
      {!outline && <mesh geometry={POOL_PLANE} position={[0, spot.pool.y * M, spot.pool.z * M]} scale={[spot.pool.width * M, spot.pool.height * M, 1]} material={pool} renderOrder={2} />}
      {real && (
        <>
          <primitive object={target} position={[x * M, spot.floorY * M, (z + spot.pool.z) / 2 * M]} />
          <spotLight position={[x * M, (y - 10) * M, z * M]} target={target} angle={outline ? 1.25 : Math.min(1.2, Math.atan((spot.coneRadius * 1.4) / Math.max(tall, 1)))}
            penumbra={outline ? 1 : 0.6} distance={tall * 2.5 * M} decay={outline ? 1 : 2} intensity={outline ? NICHE_SPOT : SPOT_STRENGTH} color={LIGHT_COLOUR} />
        </>
      )}
    </>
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
  const key = `${u.topShape}|${u.widthMm}|${u.heightMm}|${u.depthMm}|${u.baseHeightMm}|${u.glassHeightMm}|${glass}|${isNiche(u, glass)}|${!!u.fromFloorMm}`
  const meshes = useMemo(() => {
    const toShape = (pts: { x: number; y: number }[], hole?: { x: number; y: number }[]) => {
      const s = new Shape(pts.map((p) => new Vector2(p.x, p.y)))
      if (hole && hasArea(hole)) s.holes.push(new Path(hole.map((p) => new Vector2(p.x, p.y))))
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
    const niche = nicheBody(u, glass)
    if (niche || (isWallType(glass) && u.topShape === 'Hexagon' && u.widthMm > 2 * PANEL && u.heightMm > 2 * PANEL)) {
      const outer = niche?.outer ?? hexPoints(u.widthMm / 2, 0, u.heightMm)
      const inner = niche?.inner ?? hexInner(u)
      const hexBack = new ExtrudeGeometry(toShape(inner), { ...flat, depth: PANEL })
      // Extrude UVs are in mm; spread the backdrop picture once over the unit's width and height instead.
      const [pos, uv] = [hexBack.getAttribute('position'), hexBack.getAttribute('uv')]
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / u.widthMm + 0.5, pos.getY(i) / u.heightMm)
      return {
        hexBody: new ExtrudeGeometry(toShape(outer, [...inner].reverse()), { ...flat, depth: u.depthMm }),
        hexBack,
        hexGlass: new ExtrudeGeometry(toShape(inner), { ...flat, depth: GLASS }),
        ...(!niche ? { trim: new ExtrudeGeometry(toShape(inner, [...inset(inner, ARCH_TRIM)].reverse()), { ...flat, depth: TRIM_DEPTH }) } : {
          // Task K.2b: a thin gold line round the opening and round the frame.
          trim: new ExtrudeGeometry(toShape(inset(inner, -5), [...inner].reverse()), { ...flat, depth: TRIM_DEPTH }),
          edge: new ExtrudeGeometry(toShape(outer, [...inset(outer, 4)].reverse()), { ...flat, depth: TRIM_DEPTH }),
          crown: Math.max(...inner.map((p) => p.y)),
          ...(Math.min(...inner.map((p) => p.y)) < niche.floor.y - 1 ? {
            floor: new ExtrudeGeometry(toShape([...inner.filter((p) => p.y < niche.floor.y), { x: niche.floor.half, y: niche.floor.y }, { x: -niche.floor.half, y: niche.floor.y }].sort((a, b) => Math.atan2(a.y - niche.floor.y + 1, a.x) - Math.atan2(b.y - niche.floor.y + 1, b.x))), { ...flat, depth: u.depthMm - PANEL - 4 }),
          } : {}),
        }),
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
  useEffect(() => () => { if (meshes) for (const g of Object.values(meshes)) if (g instanceof ExtrudeGeometry) g.dispose() }, [meshes])
  return meshes as null | Partial<Record<'frame' | 'edge' | 'floor' | 'hexBody' | 'hexBack' | 'hexGlass', ExtrudeGeometry>> & { trim: ExtrudeGeometry; /** The top of a niche's opening (mm). */ crown?: number }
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
    if (sl.hole && hasArea(sl.hole)) shape.holes.push(new Path(sl.hole.map((p) => new Vector2(p.x, -p.y))))
    return { part: sl.part, bottom: sl.bottom, geometry: new ExtrudeGeometry(shape, { bevelEnabled: false, curveSegments: 1, depth: sl.height }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds every size the slabs use
  }), [key])
  useEffect(() => () => { for (const sl of slabs) sl.geometry.dispose() }, [slabs])
  return slabs
}
