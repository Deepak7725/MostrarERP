import { useCallback, useEffect, useState } from 'react'
import type { CameraControls } from '@react-three/drei'
import { BoxGeometry, Color, ExtrudeGeometry, MeshBasicMaterial, MeshStandardMaterial, Mesh, Shape, Vector2, type Material, type Object3D, type Vector3 } from 'three'
import { finishMaterial } from '../../design-library/finish'
import type { GroupHit } from './drag'
import type { Paint } from './look'
import type { PieceMotion } from './pieceMotion'

// What the shop's 3D picture and the one-counter picture (task K.2a) both draw and press with.

/** One shared 1 m cube, scaled per box. */
export const CUBE = new BoxGeometry(1, 1, 1)
export const noRaycast = () => undefined
/** Task D.14: one shared mirror (a shiny silver that picks up the room's light, not a true reflection) and one warm-white light strip. */
export const MIRROR = new MeshStandardMaterial({ color: new Color('#F2F5F7'), metalness: 1, roughness: 0.02 })
export const LIGHT = new MeshStandardMaterial({ color: new Color('#FFD27A'), emissive: new Color('#FFB547'), emissiveIntensity: 1.2, toneMapped: false })
/** The same strip on the one-counter picture's dark stage: a warm white that glows without other lights turning it yellow. */
export const WARM_LIGHT = new MeshBasicMaterial({ color: '#FFE3B0', toneMapped: false })
/** Task D.20: a lit unit's warm light on its props (the same warm white as the strips). */
export const [LIGHT_COLOUR, LIGHT_STRENGTH] = ['#FFC477', 4]
export const GAP = new MeshStandardMaterial({ color: new Color('#2A2622'), roughness: 0.9 })
/** What is chosen or held, and (task F.52) where it lands: drawn in the scene like the paints, not page styling. */
export const [PICKED, HELD, FITS, NO] = ['#C9A24A', '#FFD60A', '#17A34A', '#E0342B']

/** `role`: which part wears it (task K.2a), so its colour can fade there; the shop's picture ignores it. */
export type GetMaterial = (paint: Paint, back?: boolean, role?: string) => Material

/** One material per palette colour and material type, shared by every box that uses it, freed when the view closes. With `motion`, one per part too. */
export function useMaterials(motion?: PieceMotion): GetMaterial {
  const [cache] = useState(() => new Map<string, MeshStandardMaterial>())
  useEffect(() => () => cache.forEach((m) => m.dispose()), [cache])
  return useCallback((paint: Paint, back = false, role = '') => {
    const key = `${paint.hex}|${paint.material}|${back ? 'back' : 'front'}${motion ? `|${role}` : ''}`
    let m = cache.get(key)
    if (!m) {
      m = finishMaterial(paint, back)
      if (motion && paint.material === 'Metal') m.emissive.set(paint.hex).multiplyScalar(0.3) // gold has only a dim room to reflect on the dark stage
      cache.set(key, m)
    }
    if (role) motion?.wear(role, m)
    return m
  }, [cache, motion])
}

/** Half-round flutes side by side (mm): their outline on x, -y, drawn up along z; lay it with a quarter turn about x. */
export function fluteGeometry(columns: number, w: number, depth: number, heightMm: number) {
  const pts: Vector2[] = [new Vector2(0, 0)]
  for (let c = 0; c < columns; c++) for (let s = 1; s <= 8; s++) pts.push(new Vector2((c + s / 8) * w, -depth * Math.sin((Math.PI * s) / 8)))
  return new ExtrudeGeometry(new Shape(pts), { bevelEnabled: false, curveSegments: 1, depth: heightMm })
}

export const setCursor = (el: HTMLElement, cursor: string) => void (el.style.cursor = cursor)
export const holdCamera = (c: CameraControls | null, hold: boolean) => void (c && (c.enabled = !hold))

export type Hits = { object: Object3D; instanceId?: number; point: Vector3 }[]
export const isMesh = (o: Object3D): o is Mesh => o instanceof Mesh
export const isSolid = (o: Object3D) => [(o as Mesh).material].flat().some((m) => !m.transparent)

/**
 * The first thing under the finger that `take` accepts. Task F.24: what stands behind a wall, a shelf or a cabinet is left
 * alone (glass is fine), so a press there turns the camera.
 */
export function firstSeen(list: Hits, take: (hit: GroupHit) => GroupHit | null) {
  for (const i of list) {
    const g = i.object.userData.grab as GroupHit | GroupHit[] | undefined // a tray's or a base's meshes: one group; a prop's: one per piece
    const raw = Array.isArray(g) ? g[i.instanceId ?? -1] : g
    const hit = raw && take(raw)
    if (hit) return { hit, point: i.point }
    if (isSolid(i.object)) return null
  }
  return null
}
