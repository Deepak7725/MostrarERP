import { useEffect, useMemo } from 'react'
import { Shape, ShapeGeometry, type ShaderMaterial } from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import type { Material } from '../../design-library/designLibraryApi'

// Task F.39: a polished floor in Walk and Present: the shop drawn once more from below, small and soft, laid thinly over the
// floor. Stronger when seen at a low angle, as real marble is.

/** How much a floor of this material reflects (seen from low down); the others are matt. */
const SHINE: Partial<Record<Material, number>> = { Marble: 0.45, Glass: 0.6, Acrylic: 0.5, Metal: 0.6, Wood: 0.28, Paint: 0.2 }

const SHADER = {
  name: 'FloorShine',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, shine: { value: 0 } },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vAt;
    varying vec3 vWorld;
    void main() {
      vAt = textureMatrix * vec4(position, 1.0);
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float shine;
    varying vec4 vAt;
    varying vec3 vWorld;
    void main() {
      vec2 at = vAt.xy / vAt.w;
      vec3 sum = texture2D(tDiffuse, at).rgb;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7854;
        sum += texture2D(tDiffuse, at + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 0.004 : 0.008)).rgb;
      }
      float low = 1.0 - abs(normalize(cameraPosition - vWorld).y);
      gl_FragColor = vec4(sum / 9.0, shine * (0.2 + 0.8 * low * low));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}

/** Lies in the floor's own group (flat, face up). Nothing for a matt floor. */
export function FloorShine({ shape, material }: { shape: Shape; material: Material }) {
  const shine = SHINE[material] ?? 0
  const mirror = useMemo(() => {
    if (!shine) return null
    const r = new Reflector(new ShapeGeometry(shape), { textureWidth: 768, textureHeight: 768, multisample: 0, clipBias: 0.003, shader: SHADER })
    const m = r.material as ShaderMaterial
    m.uniforms.shine!.value = shine
    m.transparent = true
    m.depthWrite = false
    r.position.z = 0.009 // above the floor's checks, border and inlay
    return r
  }, [shape, shine])
  useEffect(() => () => { mirror?.geometry.dispose(); mirror?.dispose() }, [mirror])
  return mirror && <primitive object={mirror} />
}
