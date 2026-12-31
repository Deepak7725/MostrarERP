import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Canvas, invalidate, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { CameraControls, Line } from '@react-three/drei'
import { House, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react'
import { Box3, Group, Matrix4, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, Plane, PointLight, Raycaster, ShadowMaterial, Vector2, Vector3 } from 'three'
import { Button } from '../../../../shared/ui'
import { useMediaQuery } from '../../../../shared/hooks/useMediaQuery'
import { useLengthUnit } from '../../../../shared/length/lengthUnit'
import { count } from '../../../../shared/lib/count'
import type { GlassStyle } from '../../../design-library/designLibraryApi'
import { DRAG_SLOP_PX } from '../../plan/touchDrag'
import { unitPieces, type ScenePiece } from '../../props/props'
import type { UnitTypeOption } from '../../siteDesignsApi'
import { baseTiers } from '../bases'
import { thingName } from '../choice'
import type { GroupDrag, GroupHit } from '../drag'
import { isBoxCase, isNiche, isWallType, litAt, lookAt, M, nicheBoxes, PANEL, realShelves, unitLight, unitSpot } from '../geometry'
import { COUNTER_LOOK, makeLook, type Library, type SceneShop, type SceneUnit } from '../look'
import { boxesOf, canTurn, poseOf, type TurnMove } from '../landing'
import { movingStore, useMoving, type MovingStore } from '../moving'
import { MovingWords } from '../MovePad'
import { CUBE, firstSeen, FITS, HELD, holdCamera, isMesh, isSolid, NO, noRaycast, PICKED, setCursor, useMaterials, WARM_LIGHT } from '../parts'
import { MotionContext, type PieceMotion } from '../pieceMotion'
import { PropInstances } from '../PropInstances'
import { Copy, Grabbable, Landings, Outline, Snapshotter, Unit, type TakeSnapshot } from '../ShopScene'
import { onlyWhenChanged, redrawShadows } from '../shadows'
import { trayGroup } from '../trays'
import { Dressing } from './Dressing'
import { GlassBox } from './GlassBox'
import { Hooks, Rim } from './Rim'
import { Marks } from './Marks'
import { Glow, Lights, Room } from './Backstage'
import { counterMotion, LEAVE_MS, type CounterMotion, type Placed } from './motion'
import { baseUnder, levelAtHeight, levelCount, levelOutline, levelRegion, levelStage, hangingRow, shelfOfThing, unitBox, widened, type Region } from './region'
import { useShelfSlide, type ShelfSlide } from './shelfSlide'
import { TurnHandle, TurnRing, type Turning } from './TurnHandle'
import { easeSizes, FOV, HOME, HOME_GLASS, HOME_NICHE, HOME_ROW, PHONE_PX, smooth, stageView } from './stage'
import styles from './CounterScene.module.css'

// Task K.2a (Mostrar's visit, 31 Dec 2026): one counter on the dark stage of the website's "Plan your counter", whole or one level
// of it, with the real props at their real sizes. It is one scene: opening a level flies the camera in while two flat cuts, one
// above and one below the level, close round it, so nothing changes place and dragging works the same. A picture is drawn only
// when something moves.

export interface CounterSceneProps {
  unit: SceneUnit
  glass: GlassStyle
  library: Library
  themeId: number | null
  /** The level open on its own (0 = deck, 1.. = shelf from the bottom); null = the whole counter. */
  open: number | null
  /** The level chosen in the whole view: gold frame; a list for more than one (boxes to join). */
  picked: number | readonly number[] | null
  /** A tap on a level (or on anything standing on it) in the whole view. */
  onLevel: (shelf: number) => void
  /** What is chosen while a level is open: outlined; null = nothing. */
  chosen: GroupHit | null
  /** What a tap could not put on the open level, drawn see-through with a red outline: the counter as if it stood there, and which thing it is. The page takes it away again. */
  refused?: { unit: SceneUnit; hit: GroupHit } | null
  onChoose: (hit: GroupHit | null) => void
  /** From useGroupDrag; the unit path is 'freeUnits.0'. Dragging works when a level is open. */
  drag: GroupDrag
  /** Whole view: a shelf dragged up or down; mm above the base in 10 mm steps, called while dragging (the page may refuse by not changing it), then onShelfMoved when let go. */
  onShelfDrag?: (shelf: number, heightMm: number) => void
  onShelfMoved?: (shelf: number) => void
  /** Task K.3: starts a turn by hand of what is chosen (landing.ts startTurn); its end() writes the design once. Missing = no turn handle. */
  turn?: (hit: GroupHit) => TurnMove | null
  /** What people call a thing here, for its label and the picture's description; missing = choice.ts thingName. */
  nameThing?: (hit: GroupHit) => string
  readOnly?: boolean
  snapshotRef?: RefObject<TakeSnapshot | null>
  /** What people call a level ("Shelf 1" = the lowest one), for the picture's description. */
  levelName?: (shelf: number) => string
}

const pickedOnes = (picked: CounterSceneProps['picked']): readonly number[] => (picked === null ? [] : typeof picked === 'number' ? [picked] : picked)
const PATH = 'freeUnits.0' as const
const AT = { x: 0, z: 0, rotationY: 0 }
const TURN = Math.PI / 8
const FLY_MS = 650
const [TURN_LIMIT, ALL] = [1.1, 100]
/** Room for the buttons under the counter, and for the height label beside it, which the picture also makes way for (px). */
const [UNDER_PX, ABOVE_PX, BESIDE_PX] = [76, 54, 72]
const GRIP_PX = 16
/** Half of a finger's 44 px, for the small handles on a phone. */
const FINGER_PX = 22
const NO_DRAG = { canDrag: () => false, begin: () => null, onRemove: () => {}, onLevel: () => {} } satisfies GroupDrag

export default function CounterScene(props: CounterSceneProps) {
  const { unit, library, open, chosen, readOnly, levelName } = props
  const calm = useMediaQuery('(prefers-reduced-motion: reduce)')
  const controls = useRef<CameraControls>(null)
  /** Camera moves wait for the next picture: after a rest the first one comes with a long time step, which would jump there. */
  const later = useRef<((c: CameraControls) => void)[]>([])
  const homeRef = useRef<() => void>(() => {})
  /** The person turned or zoomed the picture: a new size then keeps their view instead of the starting one. */
  const turnedRef = useRef(false)
  const marks = useRef<SVGSVGElement>(null)
  const [moving] = useState(movingStore)
  const handleRef = useRef<HTMLButtonElement>(null)
  const slideShelf = useShelfSlide(props.onShelfDrag, props.onShelfMoved)
  const [turning, setTurning] = useState<Turning | null>(null)
  const turnable = open !== null && !readOnly && !!props.turn && !!chosen && canTurn(unit, props.glass, chosen)
  const ok = unit.widthMm > 0 && unit.heightMm > 0 && unit.depthMm > 0
  const move = (fn: (c: CameraControls) => void) => {
    turnedRef.current = true
    later.current.push(fn)
    invalidate()
  }
  const levels = levelCount(unit, props.glass)
  const things = unit.placements.reduce((n, p) => n + p.quantity, 0) + (unit.trays ?? []).reduce((n, t) => n + t.count, 0) + (unit.bases?.length ?? 0)
  const called = chosen ? (props.nameThing?.(chosen) ?? thingName(chosen, unit, library)) : ''
  const nameOf = (shelf: number) => levelName?.(shelf) ?? `level ${shelf + 1} of ${levels}`
  const label = [
    open === null ? `The whole counter in 3D: ${count(levels, 'level')}, ${things ? count(things, 'thing') : 'nothing'} on it.` : `One level of the counter in 3D: ${nameOf(open)}.`,
    open === null && pickedOnes(props.picked).length > 0 && `Chosen: ${pickedOnes(props.picked).map(nameOf).join(', ')}.`,
    open !== null && chosen && `Chosen: ${called}.`,
    'Drag to turn, pinch or scroll to zoom, or use the buttons.',
  ].filter(Boolean).join(' ')
  return (
    <div className={styles.stage}>
      <Canvas role="img" aria-label={label} frameloop="demand" shadows="percentage" dpr={[1, 1.75]} gl={{ toneMapping: NeutralToneMapping }} camera={{ fov: FOV, near: 0.05, far: 100 }}
        onCreated={(s) => onlyWhenChanged(s.gl)} onDoubleClick={() => homeRef.current()} onPointerMissed={() => { if (open !== null && !readOnly) props.onChoose(null) }}>
        {ok && <Stage {...props} unit={turning ? turning.move.look(turning.at.degrees) : unit} turning={turning} turnable={turnable} called={called} handleRef={handleRef} calm={calm} controls={controls} later={later} homeRef={homeRef} turnedRef={turnedRef} marks={marks} moving={moving} slideShelf={slideShelf} />}
        {props.snapshotRef && <Snapshotter targetRef={props.snapshotRef} />}
      </Canvas>
      <svg ref={marks} className={styles.marks} aria-hidden="true">
        {open === null && props.onShelfDrag && !readOnly && realShelves(unit).map((_, i) => (
          <g key={i} data-grip={i + 1} className={styles.grip}><circle r={11} /><path d="M0-6V6M-3-3L0-6L3-3M-3 3L0 6L3 3" /></g>
        ))}
        {['wide', 'high', 'floor'].map((k) => <g key={k} data-size={k}><path /><rect height={24} rx={4} /><text /></g>)}
        {open === null && levelName && nicheBoxes(unit, props.glass).map((b) => <g key={b.shelf} data-box={b.shelf} className={styles.box}><text /></g>)}
        <g data-name><rect height={24} rx={4} /><text /></g>
      </svg>
      {turnable && <TurnHandle key={JSON.stringify(chosen)} handleRef={handleRef} name={called} degrees={poseOf(unit, props.glass, library.props, chosen).turn} start={() => props.turn!(chosen)} turning={turning} onTurning={setTurning} />}
      <div className={styles.words}><MovingWords store={moving} phone={false} /></div>
      <div className={styles.controls} data-camera-buttons>
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCcw />} aria-label="Turn left" onClick={() => move((c) => void c.rotate(-TURN, 0, !calm))} />
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCw />} aria-label="Turn right" onClick={() => move((c) => void c.rotate(TURN, 0, !calm))} />
        <Button size="sm" variant="secondary" iconOnly icon={<ZoomIn />} aria-label="Zoom in" onClick={() => move((c) => void c.dollyTo(c.distance * 0.8, !calm))} />
        <Button size="sm" variant="secondary" iconOnly icon={<ZoomOut />} aria-label="Zoom out" onClick={() => move((c) => void c.dollyTo(c.distance * 1.25, !calm))} />
        <Button size="sm" variant="secondary" iconOnly icon={<House />} aria-label="Back to the starting view" onClick={() => homeRef.current()} />
      </div>
    </div>
  )
}

interface StageProps extends CounterSceneProps {
  turning: Turning | null
  turnable: boolean
  /** The chosen thing's name. */
  called: string
  handleRef: RefObject<HTMLButtonElement | null>
  calm: boolean
  controls: RefObject<CameraControls | null>
  later: RefObject<((c: CameraControls) => void)[]>
  homeRef: RefObject<() => void>
  turnedRef: RefObject<boolean>
  marks: RefObject<SVGSVGElement | null>
  moving: ReturnType<typeof movingStore>
  slideShelf: ShelfSlide
}

function Stage({ unit: given, glass, library, levelName, themeId, open, picked, onLevel, chosen, refused = null, onChoose, drag, onShelfDrag, readOnly = false, turning, turnable, called, handleRef, calm, controls, later, homeRef, turnedRef, marks, moving, slideShelf }: StageProps) {
  const { gl, camera, size, setEvents, get } = useThree()
  const lengthUnit = useLengthUnit()
  const look = useMemo(() => makeLook(library, themeId, COUNTER_LOOK), [library, themeId])
  const [motion] = useState(() => counterMotion(invalidate))
  const material = useMaterials(motion.motion)
  useLayoutEffect(() => motion.setCalm(calm), [motion, calm])

  const target = useMemo(() => ({ ...given, xMm: 0, yMm: 0, rotationDegrees: 0 }), [given])
  const unit = useEased(target, calm)
  const types = useMemo(() => [{ id: unit.unitTypeId, glass }] as UnitTypeOption[], [unit.unitTypeId, glass])
  const shop = useMemo(() => ({ walls: [], freeUnits: [unit], themeId, floorColourId: null, ceilingColourId: null, wallColourId: null, wallThicknessMm: 0 }) satisfies SceneShop, [unit, themeId])
  const pieces = useMemo(() => unitPieces(unit, AT, PATH, glass, library.props), [unit, glass, library.props])

  // ----- What came, went or changed place -----
  const [ghosts, setGhosts] = useState<{ pieces: ScenePiece[]; motion: PieceMotion } | null>(null)
  const [held, setHeld] = useState<GroupHit | null>(null)
  const byHand = useRef(0)
  useLayoutEffect(() => { if (turning) byHand.current = performance.now() + 500 }, [turning]) // before useArrivals looks: it turns in the hand, nothing glides
  useArrivals(target, glass, library, motion, byHand, calm, setGhosts)

  // ----- One level on its own: the two cuts, and where the camera goes -----
  const outside = useMemo(() => (refused ? boxesOf(refused.unit, glass, library.props, refused.hit) : []), [refused, glass, library.props])
  const stageOf = (u: SceneUnit) => { const s = open === null ? null : levelStage(u, glass, open); return s && widened(s, outside) }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- stageOf changes only with these
  const stage = useMemo(() => stageOf(target), [target, glass, open, outside])
  const boxCase = isBoxCase(target, glass)
  const box: Region = useMemo(() => stage ?? unitBox(target), [stage, target])
  // Under and over it; a box of a niche case is cut free at its sides too (a wall counter has only the two: another number makes every material anew).
  const cuts = useMemo(() => [[0, 1], [0, -1], ...(boxCase ? [[1, 0], [-1, 0]] : [])].map(([x, y]) => new Plane(new Vector3(x, y, 0), ALL)), [boxCase])
  const flight = useRef({ open, since: -Infinity, from: { lo: -0.05, hi: ALL, left: -ALL, right: ALL }, now: { lo: -0.05, hi: ALL, left: -ALL, right: ALL } })
  const [settled, setSettled] = useState(open) // the level the cuts have closed round: the rest is not even drawn or shadowed
  useLayoutEffect(() => {
    const { gl } = get()
    gl.clippingPlanes = cuts
    setEvents({ filter: (hits) => hits.filter((h) => cuts.every((c) => c.distanceToPoint(h.point) > -1e-4)) }) // what is cut away cannot be tapped
    return () => {
      gl.clippingPlanes = []
      setEvents({ filter: undefined })
    }
  }, [get, cuts, setEvents])
  const phone = size.width < PHONE_PX
  const underPx = phone ? UNDER_PX + 10 : UNDER_PX // on a phone the buttons reach under the counter
  const hung = open !== null && !!hangingRow(target, glass, open)
  const home = !isWallType(glass) ? HOME_GLASS : hung ? HOME_ROW : boxCase || isNiche(target, glass) ? HOME_NICHE : HOME
  const [view, roomX, roomY] = [open === null ? home.whole : home.open, Math.max(0.7, 1 - BESIDE_PX / size.width), Math.max(0.4, 1 - (underPx + ABOVE_PX) / size.height)]
  const at = useMemo(() => stageView(box, size.width / size.height, view, roomX, roomY), [box, size.width, size.height, view, roomX, roomY])
  const go = useCallback((c: CameraControls, angles: { yaw: number; pitch: number }, smoothly: boolean) => {
    const v = stageView(box, size.width / size.height, angles, roomX, roomY)
    void c.setLookAt(...v.position, ...v.target, smoothly)
  }, [box, size.width, size.height, roomX, roomY])
  useEffect(() => {
    homeRef.current = () => {
      turnedRef.current = false
      later.current.push((c) => go(c, view, !calm))
      invalidate()
    }
  }, [go, view, calm, homeRef, turnedRef, later])
  // Opened, closed or another level: from the front again. Another size: from where the person looks now.
  const seen = useRef<{ open: number | null; key: string } | null>(null)
  const key = JSON.stringify([box, Math.round(size.width), Math.round(size.height)])
  useEffect(() => {
    const was = seen.current
    if (was?.key === key && was.open === open) return
    seen.current = { open, key }
    if (was?.open !== open) turnedRef.current = false
    later.current.push((c) => go(c, turnedRef.current ? { yaw: clamp(c.azimuthAngle, TURN_LIMIT), pitch: Math.PI / 2 - c.polarAngle } : view, !!was && !calm))
    invalidate()
  }, [key, open, go, view, calm, later, turnedRef])
  useLayoutEffect(() => {
    const c = camera as PerspectiveCamera
    c.setViewOffset(size.width, size.height, 18, (underPx - ABOVE_PX) / 2, size.width, size.height)
    invalidate()
    return () => c.clearViewOffset()
  }, [camera, size.width, size.height, underPx])

  const ground = useRef<Group>(null)
  const edges = useRef<Group>(null)
  const lamps = useRef<Group>(null)
  const tall = (unit.fromFloorMm ?? 0) + unit.heightMm
  const wide = (unit.widthMm / 2) * M + 0.4
  useFrame(({ gl }) => {
    const now = performance.now()
    const f = flight.current
    const shift = motion.tick(now)
    if (controls.current && later.current.length) {
      for (const fn of later.current.splice(0)) fn(controls.current)
      invalidate() // the controls may already have had their turn in this picture
    }
    if (f.open !== open) flight.current = { ...f, open, since: calm ? -Infinity : now, from: { lo: f.now.lo, hi: Math.min(f.now.hi, tall * M + 0.4), left: Math.max(f.now.left, -wide), right: Math.min(f.now.right, wide) } }
    const t = smooth((now - flight.current.since) / FLY_MS)
    const s = isNiche(unit, glass) ? null : stageOf(unit)
    const away = t < 1 ? wide : ALL
    const sides = s && boxCase ? { left: s.x0 * M, right: s.x1 * M } : { left: -away, right: away }
    const to = s ? { lo: s.y0 * M, hi: s.y1 * M - 0.001, ...sides } : { lo: -0.05, hi: t < 1 ? tall * M + 0.4 : ALL, ...sides }
    const { from } = flight.current
    const cut = flight.current.now
    cut.lo = from.lo + (to.lo - from.lo) * t
    cut.hi = from.hi + (to.hi - from.hi) * t
    cut.left = from.left + (to.left - from.left) * t
    cut.right = from.right + (to.right - from.right) * t
    cutAt(cuts, cut)
    ground.current?.position.setY(Math.max(0, cut.lo) + 0.0005)
    if (edges.current) {
      edges.current.visible = !boxCase && cut.hi < tall * M - 0.002
      edges.current.position.y = cut.hi - 0.0011
    }
    if (lamps.current) shine(lamps.current, unit, glass, open)
    if (t < 1) invalidate()
    else if (settled !== open) setSettled(open)
    if (shift || t < 1) redrawShadows(gl)
  }, -1)

  // Shadows only from what is there: a level on its own stands in the light, not under the shelf that was above it.
  const drawn = useRef<Group>(null)
  const trim = useRef<Group>(null)
  const alone = settled !== null && settled === open
  useLayoutEffect(() => {
    const top = alone && stage && !isNiche(unit, glass) ? stage.y1 * M + 0.003 : Infinity
    const b = new Box3()
    drawn.current?.traverse((o) => {
      if (!isMesh(o)) return
      o.receiveShadow = true
      const whole = top === Infinity || !!o.userData.grab
      if (!whole) b.setFromObject(o)
      o.castShadow = isSolid(o) && (whole || b.max.y <= top)
      o.visible = whole || b.min.y < top - 0.005 // what only touches the cut would leave a dashed line there
    })
    trim.current?.traverse((o) => { if (isMesh(o)) o.visible = top === Infinity || b.setFromObject(o).min.y < top - 0.005 })
    redrawShadows(gl)
    invalidate()
  })
  const shownPieces = useMemo(() => (alone ? pieces.filter((p) => shelfOfThing(unit, p.hit) === open) : pieces), [alone, pieces, unit, open])

  // ----- Taps, and shelves dragged up and down -----
  const pressed = useRef<GroupHit | null>(null)
  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > DRAG_SLOP_PX) return // the camera was turned or something was dragged
    if (open === null) {
      const on = firstSeen(e.intersections, (h) => h)?.hit
      const first = e.intersections.find((h) => isSolid(h.object)) ?? e.intersections[0]
      const level = on ? shelfOfThing(unit, on) : first ? levelAtHeight(unit, glass, first.point.y / M, first.point.x / M) : null
      if (level !== null) onLevel(level)
      return
    }
    if (readOnly) return
    const on = firstSeen(e.intersections, (h) => (shelfOfThing(unit, h) === open ? h : null))?.hit ?? null
    const near = pressed.current // a finger just beside it takes it too
    onChoose(near && near.base === undefined && (!on || on.base !== undefined) ? near : on)
  }
  const shelves = onShelfDrag && !readOnly && open === null ? realShelves(unit) : []
  const ray = useMemo(() => new Raycaster(), [])
  /** The height (mm from the floor) and the place across under the finger, at the front edge of a shelf. */
  const under = (x: number, y: number, shelf: number) => {
    const r = gl.domElement.getBoundingClientRect()
    ray.setFromCamera(new Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera)
    const at = ray.ray.intersectPlane(new Plane(new Vector3(0, 0, 1), -(levelRegion(unit, glass, shelf)?.z1 ?? 0) * M), new Vector3())
    return at && { x: at.x / M, y: at.y / M, mmPerPx: (2 * camera.position.distanceTo(at) * Math.tan((FOV * Math.PI) / 360)) / r.height / M }
  }
  const shelfUnder = (x: number, y: number) => {
    const all = shelves.flatMap((h, i) => {
      const at = under(x, y, i + 1)
      const off = at ? Math.abs(at.y - unit.baseHeightMm - h) : Infinity
      return at && Math.abs(at.x) < unit.widthMm / 2 + (phone ? FINGER_PX * at.mmPerPx : 0) && off < Math.max(10, (phone ? FINGER_PX : GRIP_PX) * at.mmPerPx) ? [{ shelf: i + 1, off, height: h, from: at.y }] : []
    })
    return all.sort((a, b) => a.off - b.off)[0]
  }
  const lifting = useRef(false)
  const down = (e: ThreeEvent<PointerEvent>) => {
    const s = e.button === 0 && !lifting.current ? shelfUnder(e.clientX, e.clientY) : undefined
    if (!s) return
    e.stopPropagation()
    lifting.current = true
    holdCamera(controls.current, true)
    slideShelf(gl.domElement, e, {
      shelf: s.shelf, height: s.height,
      heightAt: (ev) => { const at = under(ev.clientX, ev.clientY, s.shelf); return at && s.height + at.y - s.from },
      onEnd: () => {
        lifting.current = false
        holdCamera(controls.current, false)
      },
    })
  }
  const hover = (e: ThreeEvent<PointerEvent>) => {
    if (open !== null || lifting.current) return
    setCursor(gl.domElement, shelfUnder(e.clientX, e.clientY) ? 'ns-resize' : 'pointer')
  }

  const marked = open === null ? null : held ?? chosen
  const spot = useMemo(() => ({ unit, at: AT }), [unit])
  const frames = open === null ? pickedOnes(picked).map((k) => levelOutline(unit, glass, k)).filter((f) => f.length) : []
  const cabinet = look.paint('cabinet', unit.cabinetColourId)
  // The stage takes the velvet's tint, as on the website: the open level's, else the first one picked.
  const tint = look.paint('back', (open !== null ? lookAt(unit, open) : unit.shelfLooks?.find((l) => l.backColourId))?.backColourId)
  const front = (unit.depthMm / 2 + 2) * M
  const finger = (FINGER_PX * 2 * at.far * Math.tan((FOV * Math.PI) / 360)) / size.height
  return (
    <>
      <Glow hex={tint.hex} calm={calm} />
      <Room strength={0.3} />
      <Lights box={box} />
      <group ref={lamps}>{[-1, 0, 1].map((k) => <pointLight key={k} color="#FFE2B4" decay={2} />)}</group>
      <group ref={ground}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={noRaycast}>
          <planeGeometry args={[30, 30]} />
          <primitive object={SHADOW} attach="material" />
        </mesh>
      </group>
      {phone && shelves.length > 0 && ( // the half of the handles that stands out beside the cabinet can be taken too
        <mesh visible={false} geometry={CUBE} position={[(-unit.widthMm / 2) * M - finger / 2, ((unit.fromFloorMm ?? 0) + unit.heightMm / 2) * M, front]} scale={[finger, unit.heightMm * M, 0.001]} onPointerDown={down} />
      )}
      <MotionContext value={motion.motion}>
        <group ref={drawn} onPointerDown={down} onPointerMove={hover}>
          <Grabbable drag={open === null || readOnly ? NO_DRAG : drag} chosenUnit={null} unitTurn={0} wholeRow={false} upright={hung} pressedRef={pressed} moving={moving} onTap={tap} controls={controls} onHold={(hit, landed) => {
            setHeld(hit)
            if (hit) return
            byHand.current = performance.now() + 500 // it stands where the hand put it: no gliding there again
            if (landed && pressed.current) onChoose(pressed.current)
          }}>
            <Unit unit={unit} at={AT} path={PATH} look={look} material={material} unitTypes={types} spotLit={!!unitSpot(unit, glass) && (open === null || isNiche(unit, glass))} open={open !== null} />
            <PropInstances pieces={shownPieces} props={library.props} look={look} />
          </Grabbable>
        </group>
      </MotionContext>
      {isWallType(glass) && (
        // The cut edges of the sides and the back, and the light strip that hung under the shelf above.
        <group ref={edges} visible={false}>
          {[-1, 1].map((s) => <mesh key={s} geometry={CUBE} raycast={noRaycast} position={[s * (unit.widthMm - PANEL) / 2 * M, 0, PANEL / 2 * M]} scale={[PANEL * M, 0.002, (unit.depthMm - PANEL) * M]} material={material(cabinet, false, 'cabinet')} />)}
          <mesh geometry={CUBE} raycast={noRaycast} position={[0, 0.0002, (-unit.depthMm + PANEL + 3) / 2 * M]} scale={[unit.widthMm * M, 0.002, (PANEL + 3) * M]} material={material(cabinet, false, 'cabinet')} />
          {open !== null && litAt(unit, open) && <mesh geometry={CUBE} raycast={noRaycast} position={[0, -0.006, (-unit.depthMm / 2 + PANEL + 6) * M]} scale={[(unit.widthMm - 2 * PANEL) * M, 0.01, 0.008]} material={WARM_LIGHT} />}
        </group>
      )}
      <group ref={trim}><Dressing unit={unit} glass={glass} gold={material(look.paint('pillar', unit.pillarColourId), false, 'pillar')} cabinet={cabinet} material={material} /></group>
      {open !== null && (hung || boxCase) && <Rim unit={unit} glass={glass} shelf={open} material={material(cabinet, false, 'cabinet')} gold={material(look.paint('pillar', unit.pillarColourId), false, 'pillar')} />}
      <Hooks unit={unit} glass={glass} pieces={shownPieces} props={library.props} material={material(look.paint('pillar', unit.pillarColourId), false, 'pillar')} />
      {open !== null && !isWallType(glass) && <GlassBox unit={unit} glass={glass} shelf={open} />}
      {ghosts && <MotionContext value={ghosts.motion}><PropInstances pieces={ghosts.pieces} props={library.props} look={look} shadows={false} /></MotionContext>}
      {open === null && !!unit.fromFloorMm && <mesh geometry={CUBE} raycast={noRaycast} material={FLOOR_LINE} position={[0, 0.002, unit.depthMm / 2 * M]} scale={[(unit.widthMm * 1.6 + 400) * M, 0.004, 0.004]} />}
      {frames.map((frame, k) => <Line key={k} points={[...frame, frame[0]!].map((p) => [p.x * M, p.y * M, front] as [number, number, number])} color={PICKED} lineWidth={5} depthTest={false} transparent raycast={noRaycast} renderOrder={2} />)}
      {marked && <Outline hit={marked} spot={spot} glass={glass} props={library.props} colour={turning?.at.why ? NO : HELD} />}
      {turnable && !held && <TurnRing unit={unit} glass={glass} props={library.props} hit={chosen!} />}
      {open !== null && !readOnly && <Landings store={moving} shop={shop} points={[]} look={look} material={material} library={library} unitTypes={types} />}
      {open !== null && refused && <Copy hit={refused.hit} unit={refused.unit} at={AT} fits={false} look={look} material={material} library={library} unitTypes={types} />}
      <BaseBelow store={moving} glass={glass} props={library.props} />
      <Marks marks={marks} unit={unit} target={target} glass={glass} open={open} chosen={held ? null : chosen} called={called} library={library} lengthUnit={lengthUnit} levelName={levelName} turning={turning} handleRef={handleRef} />
      <CameraControls ref={controls} makeDefault onStart={() => { turnedRef.current = true }} minDistance={at.far * 0.3} maxDistance={at.far * 1.7} minAzimuthAngle={-TURN_LIMIT} maxAzimuthAngle={TURN_LIMIT} minPolarAngle={isWallType(glass) ? 0.85 : 0.35} maxPolarAngle={Math.PI / 2 - 0.02} />
    </>
  )
}

/** The base a dragged prop or tray would land on lights up. The page decides which: it is the `onBase` of the dragged thing in `move.look`. */
function BaseBelow({ store, glass, props }: { store: MovingStore; glass: GlassStyle; props: Library['props'] }) {
  const now = useMoving(store)
  if (!now || now.landed) return null
  const unit = now.move.look(now.at.why ? now.at.good : now.at)
  const base = baseUnder(unit, now.hit)
  return base === null ? null : <Outline hit={{ unit: PATH, base, rotationY: 0 }} spot={{ unit, at: AT }} glass={glass} props={props} colour={FITS} />
}

const OUT = new Matrix4()
const SHADOW = new ShadowMaterial({ opacity: 0.4 })
/** The floor a niche hangs above. */
const FLOOR_LINE = new MeshBasicMaterial({ color: '#8E94A8' })
const cutAt = ([low, high, left, right]: Plane[], cut: { lo: number; hi: number; left: number; right: number }) => {
  low!.constant = -cut.lo
  high!.constant = cut.hi
  if (left) left.constant = -cut.left
  if (right) right.constant = cut.right
}
const clamp = (v: number, most: number) => Math.min(most, Math.max(-most, v))

/** Three soft warm lights along the lit levels, or inside the open one: one alone would burn a spot in the middle. Always there (dark when nothing is lit), because another number of lights makes every material anew. */
function shine(lamps: Group, unit: SceneUnit, glass: GlassStyle, open: number | null) {
  const own = open !== null && litAt(unit, open) ? levelRegion(unit, glass, open) : null
  const whole = open === null ? unitLight(unit, glass) : null
  const w = (own ? own.x1 - own.x0 : unit.widthMm) * M
  lamps.children.forEach((l, i) => {
    const lamp = l as PointLight
    lamp.intensity = own ? 0.13 : whole ? 0.35 : 0
    lamp.distance = w * 1.5
    // Under a low glass the lamps hang above it: close to the velvet each would burn its own spot.
    if (own) lamp.position.set((i - 1) * w * 0.34, (isWallType(glass) ? own.y1 : Math.max(own.y1, own.y0 + 370)) * M - 0.02, (own.z0 + (own.z1 - own.z0) * 0.7) * M)
    else if (whole) lamp.position.set((i - 1) * w * 0.34, isWallType(glass) ? whole.position[1] : Math.max(whole.position[1], unit.baseHeightMm * M + 0.37), whole.position[2])
  })
}

const sizesOf = (u: SceneUnit) => [u.widthMm, u.heightMm, u.depthMm, u.baseHeightMm, u.glassHeightMm, ...u.shelfHeights]

/** The counter with its sizes on their way to the new ones, so its shelves, props, bases and panels always go together. */
function useEased(unit: SceneUnit, calm: boolean): SceneUnit {
  const to = useMemo(() => sizesOf(unit), [unit])
  const [now, setNow] = useState(to)
  // Shapes cut from an outline are made anew at every size, so they change at once.
  const eases = !calm && (unit.topShape ?? 'Flat') === 'Flat' && now.length === to.length
  const there = !eases || now.every((v, i) => v === to[i])
  useEffect(() => { if (!there) invalidate() })
  useFrame((_, seconds) => {
    if (there) { if (now !== to) setNow(to); return }
    setNow(easeSizes(now, to, Math.min(seconds, 0.05)))
    invalidate()
  })
  return useMemo(() => {
    if (there) return unit
    const [widthMm, heightMm, depthMm, baseHeightMm, glassHeightMm, ...shelfHeights] = now as [number, number, number, number, number, ...number[]]
    return { ...unit, widthMm, heightMm, depthMm, baseHeightMm, glassHeightMm, shelfHeights }
  }, [there, unit, now])
}

/** Tells the motion what is new, moved or gone whenever what stands on the counter changes (not its sizes or colours). */
function useArrivals(unit: SceneUnit, glass: GlassStyle, library: Library, motion: CounterMotion, byHand: RefObject<number>, calm: boolean, setGhosts: (g: { pieces: ScenePiece[]; motion: PieceMotion } | null) => void) {
  const last = useRef<{ key: string; placed: Placed[]; pieces: ScenePiece[] } | null>(null)
  const key = useMemo(() => JSON.stringify([unit.placements, unit.bases, unit.trays]), [unit])
  const timer = useRef(0)
  useLayoutEffect(() => () => window.clearTimeout(timer.current), [])
  useLayoutEffect(() => {
    const pieces = unitPieces(unit, AT, PATH, glass, library.props)
    const placed = [...pieces.map((p): Placed => ({ kind: `p${p.propId}`, level: shelfOfThing(unit, p.hit), x: p.position[0], y: p.position[1], z: p.position[2], hit: p.hit })), ...standing(unit, glass)]
    const was = last.current
    last.current = { key, placed, pieces }
    if (was?.key === key) return // only its sizes changed: everything goes along by itself
    const gone = motion.change(was?.placed ?? null, placed, performance.now() < byHand.current).flatMap((i) => was!.pieces[i] ?? [])
    invalidate()
    window.clearTimeout(timer.current)
    setGhosts(gone.length && !calm ? { pieces: gone, motion: leaving() } : null)
    timer.current = window.setTimeout(() => setGhosts(null), LEAVE_MS)
  }, [key, unit, glass, library.props, motion, byHand, calm, setGhosts])
}

/** The bases and groups of trays, with where they stand (metres). */
function standing(unit: SceneUnit, glass: GlassStyle): Placed[] {
  const tiers = baseTiers(unit, glass, unit.bases ?? [])
  return [
    ...(unit.bases ?? []).flatMap((b, base): Placed[] => {
      const t = tiers.find((x) => x.baseNo === base + 1)
      const hit = { unit: PATH, base, rotationY: 0 }
      return t ? [{ kind: `b${b.shape}|${b.widthMm}|${b.depthMm}|${b.heightMm}`, level: shelfOfThing(unit, hit), x: t.x * M, y: t.bottom * M, z: t.z * M, hit }] : []
    }),
    ...(unit.trays ?? []).flatMap((t, tray): Placed[] => {
      const g = trayGroup(unit, glass, t)
      const hit = { unit: PATH, tray, rotationY: 0 }
      return g ? [{ kind: `t${t.widthMm}|${t.depthMm}|${t.heightMm}`, level: shelfOfThing(unit, hit), x: ((g.box.x0 + g.box.x1) / 2) * M, y: g.level.y * M, z: ((g.box.z0 + g.box.z1) / 2) * M, hit, count: t.count }] : []
    }),
  ]
}

/** Props that were taken away shrink where they stood; the counter itself no longer knows them, so none can stay behind. */
function leaving(): PieceMotion {
  const since = performance.now()
  const small = new Vector3()
  return {
    moving: () => true,
    at: (_, spot) => {
      invalidate()
      const left = Math.max(0.001, 1 - (performance.now() - since) / LEAVE_MS)
      return OUT.copy(spot).scale(small.setScalar(left))
    },
    wear: () => {},
    risen: () => 1,
  }
}
