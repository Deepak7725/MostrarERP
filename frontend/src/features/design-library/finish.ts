import { BackSide, Color, DataTexture, FrontSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RedFormat, RepeatWrapping } from 'three'
import type { Material } from './designLibraryApi'
import { lookOf } from './propLook'

// Task F.39 (owner, 23 Dec 2026, changes the plain colours of 27 Nov 2026): finishes that look real. The app draws the marble
// veins, wood grain and cloth itself and tints them with the palette colour, so nothing is uploaded or downloaded. The
// pattern is laid by the place in the shop (metres), so every box, shape and prop takes it without its own texture places.

type Pattern = 'marble' | 'wood' | 'cloth'

/** The pattern of a material, how many metres one repeat covers and how strong it shows. */
const PATTERN: Partial<Record<Material, { pattern: Pattern; metres: number; strength: number }>> = {
  Marble: { pattern: 'marble', metres: 2.2, strength: 0.8 },
  Wood: { pattern: 'wood', metres: 1.1, strength: 0.55 },
  Velvet: { pattern: 'cloth', metres: 0.25, strength: 0.12 },
  Suede: { pattern: 'cloth', metres: 0.25, strength: 0.18 },
  Fabric: { pattern: 'cloth', metres: 0.6, strength: 0.32 },
  Leatherette: { pattern: 'cloth', metres: 0.5, strength: 0.15 },
}

const SIZE = 512
const smooth = (t: number) => t * t * (3 - 2 * t)

/** Soft noise 0..1 that repeats after 1 both ways: `fx` × `fy` cells, always the same for one seed. */
export function noise(u: number, v: number, fx: number, fy: number, seed: number) {
  const [x, y] = [u * fx, v * fy]
  const [x0, y0] = [Math.floor(x), Math.floor(y)]
  const cell = (i: number, j: number) => {
    let h = Math.imul(((i % fx) + fx) % fx, 374761393) + Math.imul(((j % fy) + fy) % fy, 668265263) + Math.imul(seed, 974711)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295
  }
  const [a, b] = [smooth(x - x0), smooth(y - y0)]
  const top = cell(x0, y0) * (1 - a) + cell(x0 + 1, y0) * a
  const low = cell(x0, y0 + 1) * (1 - a) + cell(x0 + 1, y0 + 1) * a
  return top * (1 - b) + low * b
}

/** How strong the pattern is at a place, 0..1. */
const DRAW: Record<Pattern, (u: number, v: number) => number> = {
  marble: (u, v) => {
    const bend = noise(u, v, 4, 4, 1) * 0.5 + noise(u, v, 9, 9, 2) * 0.25 + noise(u, v, 21, 21, 3) * 0.12
    const vein = (f: number, seed: number, thin: number) => Math.max(0, 1 - Math.abs(noise(u + bend * 0.35, v + bend * 0.5, f, f, seed) * 2 - 1) * thin)
    return Math.min(1, vein(3, 4, 14) * 0.85 + vein(5, 5, 20) * 0.4 + noise(u, v, 5, 5, 6) * noise(u, v, 13, 13, 7) * 0.35)
  },
  wood: (u, v) => {
    const wave = u + noise(u, v, 3, 2, 1) * 0.05
    const ring = Math.abs(((noise(wave, v, 6, 1, 2) * 7) % 1) * 2 - 1)
    return ring * 0.3 + noise(wave, v, 90, 3, 3) * 0.4 + noise(wave, v, 230, 7, 4) * 0.3
  },
  cloth: (u, v) => noise(u, v, 256, 256, 1) * 0.55 + noise(u, v, 40, 40, 2) * 0.3 + noise(u, v, 6, 6, 3) * 0.15,
}

const drawn = new Map<Pattern, DataTexture>()
/** Drawn once, the first time a finish needs it, and kept for every later 3D picture. */
function patternTexture(pattern: Pattern) {
  let t = drawn.get(pattern)
  if (!t) {
    const data = new Uint8Array(SIZE * SIZE)
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data[y * SIZE + x] = Math.round(DRAW[pattern](x / SIZE, y / SIZE) * 255)
    t = new DataTexture(data, SIZE, SIZE, RedFormat)
    t.wrapS = t.wrapT = RepeatWrapping
    t.magFilter = LinearFilter
    t.minFilter = LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 8 // the floor is seen at a low angle
    t.needsUpdate = true
    drawn.set(pattern, t)
  }
  return t
}

const VERTEX = /* glsl */ `#include <project_vertex>
#ifdef FINISH_PATTERN
  vec4 finishAt = vec4(transformed, 1.0);
  vec3 finishFace = objectNormal;
  #ifdef USE_INSTANCING
    finishAt = instanceMatrix * finishAt;
    finishFace = mat3(instanceMatrix) * finishFace;
  #endif
  vFinishAt = (modelMatrix * finishAt).xyz;
  vFinishFace = mat3(modelMatrix) * finishFace;
#endif`

const FRAGMENT = /* glsl */ `#include <normal_fragment_maps>
#ifdef FINISH_PATTERN
  vec3 finishSide = pow(abs(normalize(vFinishFace)), vec3(4.0));
  finishSide /= finishSide.x + finishSide.y + finishSide.z;
  vec3 finishUv = vFinishAt / finishMetres;
  float finishHere = texture2D(finishMap, finishUv.zy).r * finishSide.x + texture2D(finishMap, finishUv.xz).r * finishSide.y + texture2D(finishMap, finishUv.xy).r * finishSide.z;
  diffuseColor.rgb = mix(diffuseColor.rgb, finishVein, finishHere * finishStrength);
#endif
#if defined(FINISH_NAP) || defined(FINISH_CLEAR)
  float finishEdge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
#endif
#ifdef FINISH_NAP
  diffuseColor.rgb *= 0.88 + 1.3 * finishEdge; // velvet and suede catch the light at the edges
#endif
#ifdef FINISH_CLEAR
  diffuseColor.a = mix(diffuseColor.a * 0.5, min(1.0, diffuseColor.a + 0.45), finishEdge); // clear from the front, shiny from the side
#endif`

/** The 3D material of a palette colour: colour, shine and pattern. `back` draws the inside only (the ceiling). */
export function finishMaterial({ hex, material }: { hex: string; material: Material }, back = false) {
  const l = lookOf(material)
  const m = new MeshStandardMaterial({
    color: new Color(hex), roughness: l.roughness, metalness: l.metalness, transparent: l.opacity < 1, opacity: l.opacity, depthWrite: l.opacity >= 1,
    side: back ? BackSide : FrontSide,
  })
  return addFinish(m, hex, material)
}

/** Puts the pattern of a material type on a material that has its own colour or picture already. */
export function addFinish(m: MeshStandardMaterial, hex: string, material: Material) {
  const p = PATTERN[material]
  const [nap, clear] = [material === 'Velvet' || material === 'Suede', lookOf(material).opacity < 1]
  if (!p && !clear) return m
  if (p) m.defines = { ...m.defines, FINISH_PATTERN: '' }
  if (nap) m.defines = { ...m.defines, FINISH_NAP: '' }
  if (clear) m.defines = { ...m.defines, FINISH_CLEAR: '' }
  const own = new Color(hex)
  const bright = own.getHSL({ h: 0, s: 0, l: 0 }).l
  const vein = own.clone().lerp(new Color(bright < 0.3 ? '#FFFFFF' : '#2A2018'), bright < 0.3 ? 0.35 : 0.6) // dark stone has light veins
  m.onBeforeCompile = (shader) => {
    if (p) Object.assign(shader.uniforms, { finishMap: { value: patternTexture(p.pattern) }, finishMetres: { value: p.metres }, finishStrength: { value: p.strength }, finishVein: { value: vein } })
    shader.vertexShader = `#ifdef FINISH_PATTERN\nvarying vec3 vFinishAt;\nvarying vec3 vFinishFace;\n#endif\n${shader.vertexShader.replace('#include <project_vertex>', VERTEX)}`
    shader.fragmentShader = `#ifdef FINISH_PATTERN\nuniform sampler2D finishMap;\nuniform float finishMetres;\nuniform float finishStrength;\nuniform vec3 finishVein;\nvarying vec3 vFinishAt;\nvarying vec3 vFinishFace;\n#endif\n${shader.fragmentShader.replace('#include <normal_fragment_maps>', FRAGMENT)}`
  }
  return m
}
