import { Color } from 'three'
import type { GlassStyle } from '../../../design-library/designLibraryApi'
import { drawersFit, isNiche, isWallType, litAt, lookAt, nicheCells, openingOf, PANEL, RAIL_D, railHeights, realShelves, SHELF, type SceneUnitShape } from '../geometry'
import type { Paint } from '../look'

/** A box in mm in the unit's own frame: its middle and its size. */
export type Bar = [x: number, y: number, z: number, w: number, h: number, d: number]

/** The cabinet's colour in the shade: door gaps and the plinth. */
export const darker = (cabinet: Paint, share: number): Paint => ({ hex: `#${new Color(cabinet.hex).lerp(new Color('#1A140C'), share).getHexString()}`, material: 'Paint' })

export function dressing(u: SceneUnitShape, glass: GlassStyle) {
  const [gold, seams, plinth]: Bar[][] = [[], [], []] // gold and seams: thin lines; plinth: the darker foot
  const { widthMm: W, depthMm: D, baseHeightMm: B } = u
  const wall = isWallType(glass)
  const front = D / 2
  const flat = (u.topShape ?? 'Flat') === 'Flat' && !isNiche(u, glass) // other outlines have their own trim
  if (!flat) return { gold, seams, plinth }
  const o = wall ? openingOf(u, glass) : null
  if (o && !nicheCells(u, glass).length) {
    const [w, h] = [o.x1 - o.x0, o.y1 - o.y0]
    for (const y of [o.y0 - 3, o.y1 + 4]) gold.push([0, y, front + 1, w + 6, 6, 4])
    for (const x of [o.x0, o.x1]) gold.push([x, (o.y0 + o.y1) / 2, front + 1, 6, h, 4])
    // A Dikko board's rows: the rail each hangs from stands out from the others.
    if (railHeights(u, glass).length) for (const y of [...realShelves(u).map((r) => B + r), o.y1 - 6]) gold.push([0, y, -D / 2 + PANEL + RAIL_D + 2, W - 2 * PANEL, 12, 6])
    else realShelves(u).forEach((y, i) => {
      const full = D - PANEL - 40
      const d = Math.min(full, lookAt(u, i + 1)?.depthMm ?? full)
      if (!litAt(u, i)) gold.push([0, B + y + SHELF / 2 - 2, PANEL / 2 - (full - d) / 2 + d / 2 + 1, W - 2 * PANEL - 4, 5, 3])
    })
  } else if (!wall && B > 0) gold.push([0, B, front + 1, W + 4, 6, 4], [-W / 2 - 1, B, 0, 4, 6, D], [W / 2 + 1, B, 0, 4, 6, D])
  if (B < 200) return { gold, seams, plinth }
  const drawers = (u.drawerCount ?? 0) > 0 && drawersFit(u.drawerCount!, B)
  if (!drawers) plinth.push([0, 30, front + 0.5, W, 60, 1])
  if (!wall && !drawers) {
    // A counter shows its front to the customer: quiet panels, each framed by a thin line.
    const panels = Math.min(3, Math.max(1, Math.round(W / 650)))
    const pw = W / panels
    const [y0, y1] = [60 + 70, B - 80]
    if (y1 - y0 > 100) for (let i = 0; i < panels; i++) {
      const [x, w] = [-W / 2 + pw * (i + 0.5), pw - 110]
      for (const y of [y0, y1]) gold.push([x, y, front + 1.5, w, 4, 3])
      for (const s of [-1, 1]) gold.push([x + (s * w) / 2, (y0 + y1) / 2, front + 1.5, 4, y1 - y0 + 4, 3])
      if (i) seams.push([-W / 2 + pw * i, (60 + B) / 2, front + 0.5, 2, B - 60, 1])
    }
  }
  if (wall && !drawers) {
    const doors = Math.max(1, Math.round(W / 500))
    const [dw, top] = [W / doors, B - 14]
    seams.push([0, top, front + 0.5, W, 3, 1])
    for (let i = 1; i < doors; i++) seams.push([-W / 2 + i * dw, (60 + top) / 2, front + 0.5, 3, top - 60, 1])
    // Doors open in pairs from the left: handles side by side; an odd last one has it on its left.
    for (let i = 0; i < doors; i++) gold.push([-W / 2 + dw * i + (i % 2 || i === doors - 1 ? 45 : dw - 45), B * 0.66, front + 10, 9, Math.min(150, B * 0.25), 9])
  }
  return { gold, seams, plinth }
}
