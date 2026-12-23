import { useCallback } from 'react'
import { Color, CylinderGeometry, InstancedMesh, type Material, Matrix4, MeshBasicMaterial, PlaneGeometry } from 'three'
import { along, type Point } from '../plan/plan'
import { headingOf, M } from './geometry'
import type { SceneWall } from './look'
import { lampSpots, LAMP_SPACING_MM } from './walk'

// Task F.39: rows of round ceiling lights in Walk and Present. For the picture only: they are in no quotation, and Present and
// the customer's link say so.

const RADIUS_MM = 75
const DISC = new CylinderGeometry(1, 1, 1, 24)
const GLOW = new MeshBasicMaterial({ color: '#FFF4DE', toneMapped: false })

const PLANE = new PlaneGeometry(1, 1)
/** One arc of light: its width and height, how far in front of the wall (clear of flutes and panels) and how bright. */
const ARC = { width: 1500, height: 1700, off: 30, light: new Color(0.1, 0.1, 0.1) }

/** The soft arcs of light high on the walls, evenly along each wall; none where a door or gap reaches that high. */
export function WallArcs({ walls, points, material }: { walls: SceneWall[]; points: Point[]; material: Material }) {
  const arcs = walls.flatMap((w, i) => {
    const [a, b] = [points[i]!, points[i + 1]!]
    const n = Math.floor(w.lengthMm / LAMP_SPACING_MM)
    const turn = headingOf(b.x - a.x, b.y - a.y)
    return Array.from({ length: n }, (_, k) => w.lengthMm / 2 + (k - (n - 1) / 2) * LAMP_SPACING_MM)
      .filter((at) => !w.openings.some((o) => o.type !== 'Pillar' && at + ARC.width / 2 > o.fromLeftMm && at - ARC.width / 2 < o.fromLeftMm + o.widthMm
        && (o.heightMm === null || o.fromFloorMm + o.heightMm > w.heightMm - ARC.height)))
      .map((at) => ({ ...along(a, b, at), turn, middle: w.heightMm - ARC.height / 2 }))
  })
  const key = JSON.stringify(arcs)
  const place = useCallback((mesh: InstancedMesh | null) => {
    if (!mesh) return
    const [m, size] = [new Matrix4(), new Matrix4().makeScale(ARC.width * M, ARC.height * M, 1)]
    ;(JSON.parse(key) as typeof arcs).forEach((p, k) => {
      m.makeRotationY(p.turn).setPosition((p.x + Math.sin(p.turn) * ARC.off) * M, p.middle * M, (p.y + Math.cos(p.turn) * ARC.off) * M)
      mesh.setMatrixAt(k, m.multiply(size))
      mesh.setColorAt(k, ARC.light)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [key])
  if (!arcs.length) return null
  return <instancedMesh key={arcs.length} ref={place} args={[PLANE, material, arcs.length]} renderOrder={1} />
}

export function CeilingLights({ points, heightMm }: { points: Point[]; heightMm: number }) {
  const spots = lampSpots(points)
  const key = JSON.stringify([spots, heightMm])
  const place = useCallback((mesh: InstancedMesh | null) => {
    if (!mesh) return
    const m = new Matrix4()
    const [at, high] = JSON.parse(key) as [Point[], number]
    at.forEach((p, k) => mesh.setMatrixAt(k, m.makeScale(RADIUS_MM * M, 8 * M, RADIUS_MM * M).setPosition(p.x * M, (high - 4) * M, p.y * M)))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [key])
  if (!spots.length) return null
  return <instancedMesh key={spots.length} ref={place} args={[DISC, GLOW, spots.length]} />
}
