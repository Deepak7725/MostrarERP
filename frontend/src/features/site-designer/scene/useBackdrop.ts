import { useEffect, useMemo, useState } from 'react'
import { MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three'
import { patient } from './patient'
import type { SceneBackdrop, SceneFiles } from './look'

/** A backdrop picture as the back panel's material: stretched to the panel, or repeated every W × H mm. Null until loaded or if it fails. */
export function useBackdrop(backdrop: SceneBackdrop | null, files: SceneFiles, panelWidthMm: number, panelHeightMm: number) {
  const url = backdrop ? files.backdrop(backdrop) : null
  const [texture, setTexture] = useState<{ url: string; tex: Texture } | null>(null)
  useEffect(() => {
    if (!url) return
    let alive = true
    let loaded: Texture | null = null
    patient(new TextureLoader()).setCrossOrigin('use-credentials').load(url, (picture) => {
      const tex = picture
      loaded = tex
      tex.colorSpace = SRGBColorSpace
      if (alive) setTexture({ url, tex })
      else tex.dispose()
    }, undefined, () => alive && setTexture(null)) // no picture (missing or no right to see it): the plain back panel colour
    return () => {
      alive = false
      loaded?.dispose()
    }
  }, [url])

  const [rw, rh] = [backdrop?.repeatWidthMm ?? null, backdrop?.repeatHeightMm ?? null]
  const made = useMemo(() => {
    if (!texture || texture.url !== url) return null
    const tex = texture.tex.clone()
    if (rw && rh && panelWidthMm > 0 && panelHeightMm > 0) {
      tex.wrapS = tex.wrapT = RepeatWrapping
      tex.repeat.set(panelWidthMm / rw, panelHeightMm / rh)
    }
    tex.needsUpdate = true
    return new MeshStandardMaterial({ map: tex, roughness: 0.9 })
  }, [texture, url, rw, rh, panelWidthMm, panelHeightMm])
  useEffect(() => () => {
    made?.map?.dispose()
    made?.dispose()
  }, [made])
  return made
}
