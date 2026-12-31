import { useMemo, useRef, useState, type RefObject } from 'react'
import { RotateCw } from 'lucide-react'
import { MeshBasicMaterial, RingGeometry, Shape, ShapeGeometry } from 'three'
import type { GlassStyle } from '../../../design-library/designLibraryApi'
import { turnText } from '../../counter/names'
import type { GroupHit } from '../drag'
import { M } from '../geometry'
import { boxesOf, poseOf, snapTurn, type TurnAt, type TurnMove } from '../landing'
import type { Library, SceneUnit } from '../look'
import { noRaycast } from '../parts'
import { ringOf } from './region'
import styles from './CounterScene.module.css'

// Task K.3: the chosen thing is turned with a round button in front of it, big enough for a child's finger. Dragging it sideways
// turns the thing as if the finger held the front of the gold ring under it.

/** `from`: how it stood when the finger took it. */
export interface Turning { move: TurnMove; at: TurnAt; from: number }

export function TurnHandle({ handleRef, name, degrees, start, turning, onTurning }: {
  handleRef: RefObject<HTMLButtonElement | null>
  name: string
  degrees: number
  start: () => TurnMove | null
  turning: Turning | null
  onTurning: (now: Turning | null) => void
}) {
  const grip = useRef<{ id: number; x: number; reach: number; from: number; move: TurnMove } | null>(null)
  const to = (move: TurnMove, d: number) => onTurning({ move, at: move.to(d), from: degrees })
  return (
    <button ref={handleRef} type="button" role="slider" className={styles.turn} aria-label={`Turn ${name}`} aria-valuemin={0} aria-valuemax={359} aria-valuenow={turning?.at.degrees ?? degrees} aria-valuetext={turnText(turning?.at.degrees ?? degrees)}
      title="Drag sideways to turn"
      onKeyDown={(e) => { // degrees go clockwise seen from above: more of them turns the front to the left, as dragging left does
        const way = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? -1 : 0
        const move = way && !grip.current ? start() : null
        if (!move) return
        e.preventDefault()
        move.to(degrees + way * (e.shiftKey ? 1 : 15))
        move.end()
      }}
      onPointerDown={(e) => {
        const move = e.button === 0 && !grip.current ? start() : null
        if (!move) return
        e.currentTarget.setPointerCapture(e.pointerId)
        grip.current = { id: e.pointerId, x: e.clientX, reach: Number(e.currentTarget.dataset.reach) || 80, from: degrees, move }
        to(move, degrees)
      }}
      onPointerMove={(e) => {
        const g = grip.current
        if (g?.id !== e.pointerId) return
        const next = snapTurn(g.from - ((e.clientX - g.x) / g.reach) * (180 / Math.PI))
        if (next !== turning?.at.degrees) to(g.move, next)
      }}
      onPointerUp={(e) => {
        if (grip.current?.id !== e.pointerId) return
        grip.current.move.end()
        grip.current = null
        onTurning(null)
      }}
      onPointerCancel={(e) => {
        if (grip.current?.id !== e.pointerId) return
        grip.current = null
        onTurning(null)
      }}>
      <RotateCw aria-hidden="true" />
    </button>
  )
}

/** The gold ring round the foot of the chosen thing, with an arrow head where its front looks. */
export function TurnRing({ unit, glass, props, hit }: { unit: SceneUnit; glass: GlassStyle; props: Library['props']; hit: GroupHit }) {
  const [b] = boxesOf(unit, glass, props, hit)
  const { x, z, r } = b ? ringOf(b) : { x: 0, z: 0, r: 1 }
  const ring = useMemo(() => new RingGeometry(r * M, (r + 8) * M, 64), [r])
  const [head] = useState(() => new ShapeGeometry(new Shape().moveTo(-0.018, 0).lineTo(0.018, 0).lineTo(0, 0.026)))
  if (!b) return null
  return (
    <group position={[x * M, b.y0 * M + 0.0015, z * M]} rotation={[0, (-poseOf(unit, glass, props, hit).turn * Math.PI) / 180, 0]}>
      <mesh geometry={ring} material={GOLD} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast} />
      <mesh geometry={head} material={GOLD} position={[0, 0, (r + 6) * M]} rotation={[Math.PI / 2, 0, 0]} raycast={noRaycast} />
    </group>
  )
}
const GOLD = new MeshBasicMaterial({ color: '#D0921C', side: 2 })
