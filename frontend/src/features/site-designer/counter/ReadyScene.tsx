import { useEffect } from 'react'
import { useProgress } from '@react-three/drei'
import { addAfterEffect, invalidate } from '@react-three/fiber'
import CounterScene, { type CounterSceneProps } from '../scene/counter/CounterScene'

const [QUIET_MS, LONGEST_MS] = [250, 10_000]

/** The counter's scene, saying when it is worth looking at: its first picture is drawn and no prop is still on its way (at a dead connection after ten seconds). */
export default function ReadyScene({ onReady, ...scene }: CounterSceneProps & { onReady: () => void }) {
  const loading = useProgress((s) => s.active)
  useEffect(() => {
    let stop = () => {}
    const timer = window.setTimeout(() => {
      stop = addAfterEffect(() => { stop(); onReady() }) // after the next picture
      invalidate()
    }, loading ? LONGEST_MS : QUIET_MS)
    return () => {
      window.clearTimeout(timer)
      stop()
    }
  }, [loading, onReady])
  return <CounterScene {...scene} />
}
