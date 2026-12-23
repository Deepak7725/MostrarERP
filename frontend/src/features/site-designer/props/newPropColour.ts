import type { GlassStyle, Material } from '../../design-library/designLibraryApi'
import { isWallType } from '../scene/geometry'
import { coloursFor, makeLook, type Library, type SceneUnit } from '../scene/look'
import type { Level } from './props'

/** Below this contrast a prop is lost against what is behind it (navy on navy is 1). */
const MIN_CONTRAST = 2
const SEE_THROUGH_OR_METAL: Material[] = ['Metal', 'Acrylic', 'Glass']

/** WCAG relative luminance of "#RRGGBB". */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

/** WCAG contrast ratio: 1 (the same) to 21 (black on white). */
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/**
 * Task F.40: the body colour a newly added prop row starts with when the theme's own would not be seen against the back panel (or the
 * board it is on): the palette's prop colour that stands out most, the same material first. Null = the theme's colour is fine.
 */
export function newPropColour(library: Pick<Library, 'colours' | 'themes' | 'backdrops'>, themeId: number | null,
  unit: Pick<SceneUnit, 'boardColourId' | 'backdropId' | 'mirrorBack'>, glass: GlassStyle, level: Pick<Level, 'board'>): number | null {
  if (!themeId) return null // plain colours were chosen: the pale stand-ins are not a palette clash
  const look = makeLook({ ...library, props: [] }, themeId)
  // shortcut: behind a picture or a mirror the colour is unknown, so the theme's stays; upgrade by storing each backdrop's average colour.
  if (!level.board && isWallType(glass) && (unit.mirrorBack || look.backdrop(unit.backdropId))) return null // a counter has no back to cover
  // A Dikko row hangs on thin rails: what shows behind it is the back panel. A counter's deck is painted as the back is.
  const behind = (level.board ? look.paint('board', unit.boardColourId) : look.paint('back')).hex
  const body = look.paint('propBody')
  if (contrast(body.hex, behind) >= MIN_CONTRAST) return null
  const offered = coloursFor(library.colours, 'Prop', null).filter((c) => contrast(c.hex, behind) >= MIN_CONTRAST)
  const same = offered.filter((c) => c.material === body.material)
  const from = same.length ? same : offered.filter((c) => !SEE_THROUGH_OR_METAL.includes(c.material))
  return from.length ? from.reduce((a, b) => (contrast(b.hex, behind) > contrast(a.hex, behind) ? b : a)).id : null
}
