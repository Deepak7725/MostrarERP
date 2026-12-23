import { useMemo, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'

/** Radians of look per pixel dragged. */
const LOOK = 0.005

/** What the walker asks for (task D.6); read and emptied by WalkControls every frame. */
export interface WalkInput {
  keys: Set<string>
  /** The stick: -1..1 each way (y down = backwards). */
  stick: { x: number; y: number }
  /** Look and turn waiting to be applied on the next frame. */
  yaw: number
  pitch: number
  reset: boolean
}

export type WalkInputRef = RefObject<WalkInput>

const WALK_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']

export const isWalkKey = (key: string) => WALK_KEYS.includes(key.toLowerCase())

/** The shared input, and the handlers that make the 3D box the walk surface (focus for keys, drag to look). */
export function useWalkInput() {
  const inputRef = useRef<WalkInput>({ keys: new Set(), stick: { x: 0, y: 0 }, yaw: 0, pitch: 0, reset: false })
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null)
  const surface = useMemo(() => ({
    tabIndex: 0,
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.currentTarget.focus()
      e.currentTarget.setPointerCapture(e.pointerId)
      dragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current
      if (!d || d.id !== e.pointerId) return
      inputRef.current.yaw -= (e.clientX - d.x) * LOOK
      inputRef.current.pitch -= (e.clientY - d.y) * LOOK
      dragRef.current = { id: d.id, x: e.clientX, y: e.clientY }
    },
    onPointerUp: () => void (dragRef.current = null),
    onPointerCancel: () => void (dragRef.current = null),
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
      const key = e.key.toLowerCase()
      if (!isWalkKey(key)) return
      e.preventDefault() // arrows would scroll the page
      inputRef.current.keys.add(key)
    },
    onKeyUp: (e: KeyboardEvent<HTMLDivElement>) => void inputRef.current.keys.delete(e.key.toLowerCase()),
    onBlur: () => inputRef.current.keys.clear(),
  }), [])
  return { inputRef, surface }
}
