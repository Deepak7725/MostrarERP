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

type Palette = Pick<Library, 'colours' | 'themes' | 'backdrops'>
type Around = Pick<SceneUnit, 'boardColourId' | 'backdropId' | 'mirrorBack' | 'bases'>
const lookOf = (library: Palette, themeId: number | null) => makeLook({ ...library, props: [] }, themeId)

/** The colour seen behind a new thing on a level: the base or board it is on, else the back panel; null = not known. */
function behindOf(library: Palette, themeId: number | null, unit: Around, glass: GlassStyle, level: Pick<Level, 'board' | 'onBase'>): string | null {
  const look = lookOf(library, themeId)
  const base = level.onBase ? unit.bases?.[level.onBase - 1] : undefined
  // shortcut: behind a picture or a mirror the colour is unknown, so the theme's stays; upgrade by storing each backdrop's average colour.
  if (base) return base.printBackdropId && (base.printOn === 'Top' || base.printOn === 'TopAndSides') ? null : look.paint('board', base.colourId).hex
  if (!level.board && isWallType(glass) && (unit.mirrorBack || look.backdrop(unit.backdropId))) return null // a counter has no back to cover
  // A Dikko row hangs on thin rails: what shows behind it is the back panel. A counter's deck is painted as the back is.
  return (level.board ? look.paint('board', unit.boardColourId) : look.paint('back')).hex
}

/** The palette colour that stands out most against `behind`, the theme's own material first; null = the theme's colour is fine. */
function showing(library: Palette, themeId: number | null, surface: 'Prop' | 'Board', behind: string | null): number | null {
  if (!themeId || !behind) return null // no theme: plain colours were chosen, the pale stand-ins are not a palette clash
  const own = lookOf(library, themeId).paint(surface === 'Prop' ? 'propBody' : 'board')
  if (contrast(own.hex, behind) >= MIN_CONTRAST) return null
  const offered = coloursFor(library.colours, surface, null).filter((c) => contrast(c.hex, behind) >= MIN_CONTRAST)
  const same = offered.filter((c) => c.material === own.material)
  const from = same.length ? same : offered.filter((c) => !SEE_THROUGH_OR_METAL.includes(c.material))
  return from.length ? from.reduce((a, b) => (contrast(b.hex, behind) > contrast(a.hex, behind) ? b : a)).id : null
}

/**
 * Task F.40: the body colour a newly added prop row starts with when the theme's own would not be seen against the back panel (or the
 * board or, task F.41, the base it is on). Null = the theme's colour is fine.
 */
export const newPropColour = (library: Palette, themeId: number | null, unit: Around, glass: GlassStyle, level: Pick<Level, 'board' | 'onBase'>) =>
  showing(library, themeId, 'Prop', behindOf(library, themeId, unit, glass, level))

/** Task F.41: the same for a new base or tray. */
export const newBoardColour = (library: Palette, themeId: number | null, unit: Around, glass: GlassStyle, onBase = 0) =>
  showing(library, themeId, 'Board', behindOf(library, themeId, unit, glass, { board: 0, onBase }))

/** Task F.41: the pads of a new tray, against the tray's own colour. */
export const newPadColour = (library: Palette, themeId: number | null, trayColourId: number | null) =>
  showing(library, themeId, 'Prop', lookOf(library, themeId).paint('board', trayColourId).hex)
