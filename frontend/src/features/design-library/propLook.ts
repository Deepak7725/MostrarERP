import type { Material } from './designLibraryApi'

// How props look in 3D (task D.1b, docs/06 §5.2). Plain functions so the Site designer scene (D.4/D.5) can reuse them.

/** Model parts named "body" or "metal" take a palette colour; other parts keep the model's own colour. */
export type PropPart = 'body' | 'metal'

export function partOf(...names: (string | undefined)[]): PropPart | null {
  for (const name of names) {
    const n = name?.toLowerCase() ?? ''
    if (n.includes('metal')) return 'metal'
    if (n.includes('body')) return 'body'
  }
  return null
}

export interface SurfaceLook {
  roughness: number
  metalness: number
  /** Below 1 for see-through materials. */
  opacity: number
}

/** The palette's material type sets the shine and see-through (docs/06 §5.5). */
export function lookOf(material: Material): SurfaceLook {
  switch (material) {
    case 'Metal': return { roughness: 0.3, metalness: 1, opacity: 1 }
    case 'Acrylic': return { roughness: 0.1, metalness: 0, opacity: 0.6 }
    case 'Glass': return { roughness: 0.05, metalness: 0, opacity: 0.3 }
    case 'Marble': return { roughness: 0.25, metalness: 0, opacity: 1 }
    case 'Leatherette': return { roughness: 0.55, metalness: 0, opacity: 1 }
    case 'Paint': return { roughness: 0.6, metalness: 0, opacity: 1 }
    case 'Wood': return { roughness: 0.7, metalness: 0, opacity: 1 }
    default: return { roughness: 0.95, metalness: 0, opacity: 1 } // velvet, suede, fabric, other
  }
}

/** Models are scaled evenly to the catalogue height (decided 26 Nov 2026): the factor from the model's height in metres. */
export function fitScale(modelHeightM: number, heightMm: number | null): number {
  return heightMm && modelHeightM > 0 ? heightMm / 1000 / modelHeightM : 1
}
