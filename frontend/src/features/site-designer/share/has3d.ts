/** Three.js needs WebGL 2; an old phone, or a browser with it switched off, has none. */
export function has3d(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return gl !== null && gl !== undefined
  } catch {
    return false
  }
}
