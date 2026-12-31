import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CatmullRomCurve3, Color, ExtrudeGeometry, Shape, TubeGeometry, Vector2, Vector3, type Group } from 'three'
import type { GlassStyle } from '../../design-library/designLibraryApi'
import type { ShelfLook } from '../siteDesignsApi'
import { levelOpenings, levelRegion, panelShapes, type PanelShape } from './counter/region'
import { isNiche, isWallType, M, PANEL, SHELF } from './geometry'
import type { Look, Paint, SceneUnit } from './look'
import { CUBE, fluteGeometry, type GetMaterial } from './parts'
import { MotionContext } from './pieceMotion'
import { useBackdrop } from './useBackdrop'

// Task K.2: a level's own back and its standing panel, drawn in the unit's own frame wherever a unit is drawn.

interface LooksProps { unit: SceneUnit; glass: GlassStyle; look: Look; material: GetMaterial }

export function LevelLooks({ unit, ...rest }: LooksProps) {
  return unit.shelfLooks?.map((l) => (
    <group key={l.shelf} position={[0, -(unit.fromFloorMm ?? 0) * M, 0]}>
      <LevelBack unit={unit} own={l} {...rest} />
      <LevelPanels key={l.backPanel} unit={unit} own={l} {...rest} />
    </group>
  ))
}

/** The colour or picture behind one level, a hair in front of the back panel. */
function LevelBack({ unit, glass, own, look, material }: LooksProps & { own: ShelfLook }) {
  const r = isWallType(glass) && !isNiche(unit, glass) && (own.backColourId || own.backdropId) ? levelRegion(unit, glass, own.shelf) : null
  const [w, y0] = r ? [unit.widthMm - 2 * PANEL, r.y0 - (own.shelf ? SHELF : 0)] : [0, 0]
  const picture = useBackdrop(own.backdropId ? look.backdrop(own.backdropId) : null, look.files, w, r ? r.y1 - y0 : 0)
  if (!r) return null
  return (
    <mesh geometry={CUBE} position={[((r.x0 + r.x1) / 2) * M, ((y0 + r.y1) / 2) * M, (-unit.depthMm / 2 + PANEL + 1) * M]} scale={[Math.min(w, r.x1 - r.x0 + 4) * M, (r.y1 - y0) * M, 2 * M]}
      material={picture ?? material(look.paint('back', own.backColourId), false, `back${own.shelf}`)} />
  )
}

/** Sizes are drawn from shapes made every 20 mm and stretched the little that is left, so a slider makes no new shapes at each step. */
const STEP = 20
const near = (mm: number) => Math.max(STEP, Math.round(mm / STEP) * STEP)
const GOLD: Paint = { hex: '#DCAE55', material: 'Metal' }

function LevelPanels({ unit, glass, own, look, material }: LooksProps & { own: ShelfLook }) {
  const motion = useContext(MotionContext)
  const [since] = useState(() => performance.now())
  const group = useRef<Group>(null)
  useFrame(() => { if (motion && group.current) group.current.scale.y = Math.max(0.001, motion.risen(since)) }) // it rises from its shelf
  const openings = own.backPanel === 'None' ? [] : levelOpenings(unit, glass, own.shelf)
  const [first] = openings
  if (!first) return null
  const paint = look.paint('back', own.backColourId)
  const [face, inner] = panelTones(paint.hex, own.backPanel === 'Fluted')
  return (
    <group ref={group} position={[0, first.y0 * M, first.z0 * M]}>
      {openings.flatMap((o, i) => panelShapes(o, own.backPanel, { unit, glass }).map((s, k) => (
        <StandingPanel key={`${i}.${k}`} shape={s} cut={s.top ? `${unit.topShape}|${unit.widthMm}|${unit.heightMm}` : ''} face={material({ ...paint, hex: face }, false, `face${own.shelf}`)} inner={material({ ...paint, hex: inner }, false, `inner${own.shelf}`)} gold={material(GOLD)} />
      )))}
    </group>
  )
}

type Mat = ReturnType<GetMaterial>

function StandingPanel({ shape, cut, face, inner, gold }: { shape: PanelShape; /** What its curve depends on. */ cut: string; face: Mat; inner: Mat; gold: Mat }) {
  const [w, h] = [near(shape.widthMm), near(shape.heightMm)]
  const made = useMemo(() => (shape.arch ? archGeometry(w, h) : flutedGeometry(w, h, shape)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `cut` holds every size the curve uses
    [shape.arch, w, h, cut])
  useEffect(() => () => { for (const g of Object.values(made)) g.dispose() }, [made])
  return (
    <group position={[shape.x * M, 0, 0]} scale={[(shape.widthMm / w) * M, (shape.heightMm / h) * M, M]}>
      <mesh geometry={made.face} material={face} />
      <mesh geometry={made.inner} material={inner} />
      <mesh geometry={made.gold} material={gold} />
      {made.gold2 && <mesh geometry={made.gold2} material={gold} />}
      {made.ribs && <mesh geometry={made.ribs} material={face} />}
    </group>
  )
}

interface Made { face: ExtrudeGeometry; inner: ExtrudeGeometry; gold: ExtrudeGeometry | TubeGeometry; gold2?: TubeGeometry; ribs?: ExtrudeGeometry }

/** The website's arch, mm, standing on y 0 and going from z 0 to under 30: a slab, a paler or darker inside with fine upright ribs, a gold edge round both. */
function archGeometry(w: number, h: number): Made {
  const flat = { bevelEnabled: false, curveSegments: 40 }
  const arch = (aw: number, ah: number) => {
    const r = Math.min(aw / 2, ah)
    const s = new Shape()
    s.moveTo(-r, 0)
    s.lineTo(-r, ah - r)
    s.absarc(0, ah - r, r, Math.PI, 0, true)
    s.lineTo(r, 0)
    s.closePath()
    return s
  }
  const edge = (aw: number, ah: number, z: number) => {
    const r = Math.min(aw / 2, ah)
    const round = Array.from({ length: 41 }, (_, i) => { const a = Math.PI * (1 - i / 40); return new Vector3(Math.cos(a) * r, ah - r + Math.sin(a) * r, z) })
    return new TubeGeometry(new CatmullRomCurve3([new Vector3(-r, 0, z), ...round, new Vector3(r, 0, z)], false, 'centripetal'), 110, 2.6, 6)
  }
  const [iw, ih] = [w * 0.86, h - w * 0.07]
  const r = Math.min(iw / 2, ih) - 6
  const n = Math.max(3, Math.floor((2 * r) / 24))
  const ribs = Array.from({ length: n }, (_, i) => {
    const x = (i - (n - 1) / 2) * ((2 * r) / n)
    const top = Math.max(4, ih - 6 - r + Math.sqrt(Math.max(0, r * r - x * x)))
    const s = new Shape()
    s.moveTo(x - 2.5, 0); s.lineTo(x + 2.5, 0); s.lineTo(x + 2.5, top); s.lineTo(x - 2.5, top); s.closePath()
    return s
  })
  const z = (g: ExtrudeGeometry, by: number) => g.translate(0, 0, by)
  return {
    face: new ExtrudeGeometry(arch(w, h), { ...flat, depth: 12 }),
    inner: z(new ExtrudeGeometry(arch(iw, ih), { ...flat, depth: 2 }), 12),
    ribs: z(new ExtrudeGeometry(ribs, { ...flat, depth: 5 }), 14),
    gold: edge(w - 6, h - 3, 13),
    gold2: edge(iw, ih, 15),
  }
}

/** Half-round flutes side by side in front of a plain board, with a gold rail on top. */
function flutedGeometry(w: number, h: number, { top, bottom = () => 0 }: Pick<PanelShape, 'top' | 'bottom'>): Made {
  const box = (bw: number, y0: number, y1: number, depth: number) => {
    const s = new Shape()
    s.moveTo(-bw / 2, y0); s.lineTo(bw / 2, y0); s.lineTo(bw / 2, y1); s.lineTo(-bw / 2, y1); s.closePath()
    return new ExtrudeGeometry(s, { bevelEnabled: false, depth })
  }
  const n = Math.max(4, Math.round(w / 40))
  if (top) {
    const cut = fluteGeometry(n, w / n, Math.min(18, w / n / 2), h)
    const at = cut.getAttribute('position')
    const range = (x: number) => { const low = bottom(x); return [low, Math.max(low + 1, Math.min(h, top(x)))] as const }
    for (let i = 0; i < at.count; i++) at.setZ(i, range(Math.max(1 - w / 2, Math.min(w / 2 - 1, at.getX(i) - w / 2)))[at.getZ(i) > 1 ? 1 : 0])
    const xs = Array.from({ length: 41 }, (_, i) => -w / 2 + 1 + ((w - 2) * i) / 40)
    const s = new Shape([...xs.map((x) => new Vector2(x, range(x)[0])), ...xs.reverse().map((x) => new Vector2(x, range(x)[1]))])
    const back = () => new ExtrudeGeometry(s, { bevelEnabled: false, depth: 6 })
    return { face: cut.rotateX(-Math.PI / 2).translate(-w / 2, 0, 6), inner: back(), gold: box(1, 0, 1, 1) } // the opening's own trim is its edge
  }
  return {
    face: fluteGeometry(n, w / n, Math.min(18, w / n / 2), h - 7).rotateX(-Math.PI / 2).translate(-w / 2, 0, 6),
    inner: box(w, 0, h - 7, 6),
    gold: box(w, h - 7, h, 28),
  }
}

/**
 * The panel's face and inside, so it always stands out from the back it is in front of. On a dark back: the website's cream arch
 * with its tan inside; on a pale one: a shade darker. Flutes cover the whole level, so they keep the back's own colour.
 */
function panelTones(hex: string, fluted: boolean): [string, string] {
  const own = new Color(hex)
  const mixed = (to: string, share: number) => `#${own.clone().lerp(new Color(to), share).getHexString()}`
  if (own.getHSL({ h: 0, s: 0, l: 0 }).l > 0.6) return [mixed('#6B5636', 0.14), mixed('#6B5636', 0.28)]
  return fluted ? [mixed('#EFE3CD', 0.08), hex] : ['#E4D5B8', '#C2AA7E']
}
