import { useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { House, RotateCcw, RotateCw } from 'lucide-react'
import { Button } from '../../../shared/ui'
import { M } from './geometry'
import type { SceneWall } from './look'
import { stepWithin, walkStart, wallSegments, type WalkPose } from './walk'
import { tourAt, type Shot } from './tour'
import type { WalkInputRef } from './useWalkInput'
import styles from './ShopScene.module.css'

// Walk mode controls (task D.6, docs/06 §6): an on-screen stick moves (touch or mouse), dragging anywhere else looks around,
// and on a laptop W A S D or the arrow keys move (left and right arrows turn). Turn and "back to the start" also have buttons.

/** Walking speed (mm per second) and turning speed (radians per second). */
const SPEED_MM = 1400
const TURN_SPEED = 1.6
/** A turn button turns this much. */
const TURN_STEP = Math.PI / 8
const MAX_PITCH = 0.7

/**
 * Inside the Canvas: moves the camera every frame from the input, kept inside the walls. Task F.39: with `tour` the camera
 * goes by itself, `veilRef` darkening between its shots; without it again, the walk goes on from that spot.
 */
export function WalkControls({ walls, eyeHeightMm, inputRef, tour, veilRef }: { walls: SceneWall[]; eyeHeightMm: number; inputRef: WalkInputRef; tour?: Shot[] | null; veilRef?: RefObject<HTMLDivElement | null> }) {
  const start = useMemo(() => walkStart(walls), [walls])
  const segments = useMemo(() => wallSegments(walls), [walls])
  // Kept across edits to the walls; only "back to the start" or a new room puts the walker at the start again.
  const poseRef = useRef<WalkPose & { pitch: number }>({ ...start, pitch: 0 })
  const room = `${walls.length}:${Math.round(start.x)}:${Math.round(start.y)}`
  const placedInRef = useRef(room)
  const tourTime = useRef(0)

  useFrame(({ camera }, delta) => {
    const input = inputRef.current
    const p = poseRef.current
    const dt = Math.min(delta, 0.1) // a slow frame must not jump through a wall
    if (placedInRef.current !== room) {
      placedInRef.current = room
      input.reset = true
    }
    if (input.reset) {
      Object.assign(p, start, { pitch: 0 })
      input.reset = false
    }
    let dark = 0
    if (tour) {
      const now = tourAt(tour, (tourTime.current += dt))
      Object.assign(p, now.pose)
      dark = now.dark
    }
    if (veilRef?.current) veilRef.current.style.opacity = String(dark)
    const k = input.keys
    const turn = (k.has('arrowleft') ? 1 : 0) - (k.has('arrowright') ? 1 : 0)
    p.yaw += input.yaw + turn * TURN_SPEED * dt
    p.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, p.pitch + input.pitch))
    input.yaw = input.pitch = 0

    let forward = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0) - input.stick.y
    let side = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0) + input.stick.x
    const size = Math.hypot(forward, side)
    if (size > 1) [forward, side] = [forward / size, side / size]
    if (size > 0) {
      const step = SPEED_MM * dt
      const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)]
      // Forward is (-sin, -cos) on the plan, right is (cos, -sin).
      const to = { x: p.x + (-sin * forward + cos * side) * step, y: p.y + (-cos * forward - sin * side) * step }
      Object.assign(p, stepWithin(segments, p, to))
    }
    camera.position.set(p.x * M, eyeHeightMm * M, p.y * M)
    camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ')
  })
  return null
}

/** Over the Canvas: the stick (bottom left) and the turn / start buttons (bottom right). */
export function WalkPad({ inputRef }: { inputRef: WalkInputRef }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const base = useRef<HTMLDivElement>(null)
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = base.current?.getBoundingClientRect()
    if (!box) return
    const r = box.width / 2
    let [x, y] = [(e.clientX - box.left - r) / r, (e.clientY - box.top - r) / r]
    const size = Math.hypot(x, y)
    if (size > 1) [x, y] = [x / size, y / size]
    inputRef.current.stick = { x, y }
    setKnob({ x, y })
  }
  const release = () => {
    inputRef.current.stick = { x: 0, y: 0 }
    setKnob({ x: 0, y: 0 })
  }
  // The stick and buttons keep their pointer to themselves, so they do not also turn the view.
  const own = { onPointerDown: (e: PointerEvent) => e.stopPropagation() }
  return (
    <>
      <div
        ref={base}
        className={styles.stick}
        aria-hidden="true"
        onPointerDown={(e) => {
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          move(e)
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <span className={styles.knob} style={{ transform: `translate(${knob.x * 50}%, ${knob.y * 50}%)` }} />
      </div>
      <div className={styles.controls} {...own}>
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCcw />} aria-label="Turn left" onClick={() => void (inputRef.current.yaw += TURN_STEP)} />
        <Button size="sm" variant="secondary" iconOnly icon={<RotateCw />} aria-label="Turn right" onClick={() => void (inputRef.current.yaw -= TURN_STEP)} />
        <Button size="sm" variant="secondary" iconOnly icon={<House />} aria-label="Back to the start" onClick={() => void (inputRef.current.reset = true)} />
      </div>
    </>
  )
}
