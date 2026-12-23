import type { WebGLRenderer } from 'three'

// Task F.31: the shadows are drawn again only when asked, not on every frame.
export const redrawShadows = (gl: WebGLRenderer) => void (gl.shadowMap.needsUpdate = true)
export const onlyWhenChanged = (gl: WebGLRenderer) => void (gl.shadowMap.autoUpdate = false)
