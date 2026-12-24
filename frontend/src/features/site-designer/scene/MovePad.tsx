import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, X } from 'lucide-react'
import { Vector3 } from 'three'
import { cx } from '../../../shared/lib/cx'
import { formatLength, useLengthUnit } from '../../../shared/length/lengthUnit'
import { Nudge } from '../props/PlaceControls'
import type { GroupHit } from './drag'
import { M } from './geometry'
import type { boxesOf, Move, Spot, Way } from './landing'
import { useMoving, type MovingStore } from './moving'
import styles from './ShopScene.module.css'

/** "It fits · Middle · 40 mm to the edge", or a cross and why not. `inBar`: in the chosen bar, for the arrows on a wide picture. */
export function MovingWords({ store, inBar = false, phone }: { store: MovingStore; inBar?: boolean; phone: boolean }) {
  const now = useMoving(store)
  const lengthUnit = useLengthUnit()
  if (!now || (now.arrows && !phone) !== inBar) return null
  const { why, guides, near } = now.at
  const Icon = why ? X : Check
  return (
    <div className={cx(styles.words, inBar && styles.wordsInBar, why && styles.no)} data-testid="moving-words">
      <Icon size={18} strokeWidth={3} aria-hidden="true" />
      <strong>{why ?? 'It fits'}</strong>
      {[...new Set(guides.map((g) => g.word))].map((w) => <span key={w}>{w}</span>)}
      {near && <span>{near.mm ? `${formatLength(near.mm, lengthUnit)} to` : 'Touching'} {near.to}</span>}
    </div>
  )
}

const WAYS: { way: Way; label: string; icon: ReactNode }[] = [
  { way: 'left', label: 'Move it left', icon: <ChevronLeft /> },
  { way: 'away', label: 'Move it away from you', icon: <ChevronUp /> },
  { way: 'near', label: 'Move it towards you', icon: <ChevronDown /> },
  { way: 'right', label: 'Move it right', icon: <ChevronRight /> },
]

/** The arrows of the tapped thing: 10 mm a tap, a hold keeps moving; which way is which is fixed while one is held. */
export function MovePad({ hit, across, begin, step, store, stillUntilRef, padRef, beside }: {
  hit: GroupHit
  /** Left and right only. */
  across: boolean
  begin: () => Move | null
  /** 10 mm that way as seen now. */
  step: (way: Way) => Spot
  store: MovingStore
  /** The buttons keep their place under the finger until then (Date.now()). */
  stillUntilRef: RefObject<number>
  padRef?: RefObject<HTMLDivElement | null>
  /** Beside the thing in the picture; else in the strip under it. */
  beside: boolean
}) {
  const run = useRef<{ way: Way; move: Move; by: Spot } | null>(null)
  const finish = (way: Way, land: boolean) => {
    if (run.current && run.current.way !== way) return // another arrow is held: that one goes on
    const move = run.current?.move
    run.current = null
    keepStill(stillUntilRef)
    if (!move) return
    if (land) move.end()
    const last = store.get()
    if (!land || !last) return store.set(null)
    const words = { ...last, landed: true }
    store.set(words)
    setTimeout(() => { if (store.get() === words) store.set(null) }, STILL_MS)
  }
  return (
    <div ref={padRef} className={cx(styles.pad, beside ? styles.padBeside : styles.padRow)} role="group" aria-label="Move 10 mm">
      {WAYS.filter(({ way }) => !across || way === 'left' || way === 'right').map(({ way, label, icon }) => (
        <span key={way} className={styles[way]}>
          <Nudge label={label} icon={icon}
            onStart={() => {
              if (run.current) return
              stillUntilRef.current = Infinity
              const now = store.get()
              const move = now && !now.landed ? null : begin() // one thing at a time
              run.current = move && { way, move, by: step(way) }
            }}
            step={() => {
              const now = run.current
              if (now?.way !== way) return false
              const at = now.move.by(now.by.dx, now.by.dz)
              store.set({ hit, move: now.move, at, arrows: true })
              return !at.why
            }}
            onEnd={() => finish(way, true)} onCancel={() => finish(way, false)} />
        </span>
      ))}
    </div>
  )
}

/** The arrows stay where they are this long after a tap, so the next tap finds them, and the words stay to be read; then they follow the thing again. */
const STILL_MS = 1500
const keepStill = (until: RefObject<number>) => { until.current = Date.now() + STILL_MS }
const [GAP_PX, EDGE_PX, CORNER_BUTTONS_PX, MESSAGE_PX] = [16, 8, 52, 84]

/** Keeps the arrows beside the thing on the screen, inside the picture and clear of the bar on top, the camera buttons and the messages. */
export function PadPlace({ boxes, at, padRef, barRef, stillUntilRef }: {
  boxes: ReturnType<typeof boxesOf>
  at: { x: number; z: number; rotationY: number }
  padRef: RefObject<HTMLDivElement | null>
  barRef: RefObject<HTMLDivElement | null>
  stillUntilRef: RefObject<number>
}) {
  const [corner] = useState(() => new Vector3())
  useFrame(({ camera, gl, size }) => {
    const pad = padRef.current
    if (!pad || (pad.style.visibility === 'visible' && Date.now() < stillUntilRef.current)) return
    const [c, s] = [Math.cos(at.rotationY), Math.sin(at.rotationY)]
    const seen = boxes.flatMap((b) => [b.x0, b.x1].flatMap((x) => [b.z0, b.z1].flatMap((z) => [b.y0, b.y1].map((y) => {
      corner.set(at.x + (x * c + z * s) * M, y * M, at.z + (-x * s + z * c) * M).project(camera)
      return { x: ((corner.x + 1) / 2) * size.width, y: ((1 - corner.y) / 2) * size.height, behind: corner.z > 1 }
    }))))
    if (!seen.length || seen.some((p) => p.behind)) return void (pad.style.visibility = 'hidden')
    const [w, h] = [pad.offsetWidth, pad.offsetHeight]
    const [x0, x1] = [Math.min(...seen.map((p) => p.x)), Math.max(...seen.map((p) => p.x))]
    const [y0, y1] = [Math.min(...seen.map((p) => p.y)), Math.max(...seen.map((p) => p.y))]
    // Under it, so neither the arrows nor the hand hide what stands beside it; else beside it. Never where the messages come.
    const messages = document.querySelector('[data-messages]')!.getBoundingClientRect()
    const area = gl.domElement.getBoundingClientRect()
    const low = (x: number) => (x + w > messages.left - area.left - EDGE_PX ? Math.min(size.height - CORNER_BUTTONS_PX, messages.bottom - area.top - MESSAGE_PX) : size.height - CORNER_BUTTONS_PX) - h
    const [right, left] = [x1 + GAP_PX, x0 - GAP_PX - w]
    const fitsRight = right + w <= size.width - EDGE_PX
    const under = y1 + GAP_PX <= low((x0 + x1 - w) / 2) || (!fitsRight && left < EDGE_PX)
    const inside = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)))
    const x = inside(under ? (x0 + x1 - w) / 2 : fitsRight ? right : left, EDGE_PX, size.width - w - EDGE_PX)
    const bar = barRef.current
    const top = bar && x < bar.offsetLeft + bar.offsetWidth ? bar.offsetTop + bar.offsetHeight + EDGE_PX : EDGE_PX
    const y = inside(under ? y1 + GAP_PX : (y0 + y1 - h) / 2, top, low(x))
    pad.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    pad.style.visibility = 'visible'
  })
  return null
}
