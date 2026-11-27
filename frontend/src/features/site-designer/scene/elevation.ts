// Wall elevation (task D.4, docs/06 §6 and §8): one wall drawn flat from the front, like a strip of today's AutoCAD sheet.
// Plain maths so it can be tested; ElevationView draws it.

export interface ElevationUnit {
  name: string
  code: string | null
  fromLeftMm: number
  widthMm: number
  heightMm: number
  baseHeightMm: number
  glassHeightMm: number
  shelfHeights: number[]
  pillarAfterMm: number
}

export interface DimensionStep {
  kind: 'unit' | 'pillar' | 'gap'
  from: number
  to: number
}

/**
 * The dimension chain under the wall, left to right: each unit's width, the pillar after it, and any gap between them
 * (wall ends and openings included), so the steps add up to the wall's length. Overlapping units are drawn as they are.
 */
export function dimensionChain(lengthMm: number, units: ElevationUnit[]): DimensionStep[] {
  const steps: DimensionStep[] = []
  let at = 0
  for (const u of [...units].sort((a, b) => a.fromLeftMm - b.fromLeftMm)) {
    if (u.fromLeftMm > at) steps.push({ kind: 'gap', from: at, to: u.fromLeftMm })
    const end = u.fromLeftMm + u.widthMm
    steps.push({ kind: 'unit', from: u.fromLeftMm, to: end })
    at = Math.max(at, end)
    if (u.pillarAfterMm > 0) {
      steps.push({ kind: 'pillar', from: end, to: end + u.pillarAfterMm })
      at = Math.max(at, end + u.pillarAfterMm)
    }
  }
  if (lengthMm > at) steps.push({ kind: 'gap', from: at, to: lengthMm })
  return steps
}
