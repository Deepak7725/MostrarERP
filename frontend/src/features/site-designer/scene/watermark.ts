// Task D.9 (decided 27 Nov 2026): in the customer's 3D link, Reference (Pinterest) backdrops carry "Design reference"
// printed faintly across the picture, so it shows in screenshots too and nobody takes it for Mostrar's finished work.

export const REFERENCE_MARK = 'Design reference'

/** Largest side of the marked picture (the scene's texture limit, docs/06 §6). */
const MAX_SIDE = 2048

/** The picture with the mark in slanted rows across it; null when the browser gives no 2D canvas. */
export function markReference(image: HTMLImageElement | HTMLCanvasElement | ImageBitmap): HTMLCanvasElement | null {
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height, 1))
  const w = Math.max(1, Math.round(image.width * scale))
  const h = Math.max(1, Math.round(image.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.drawImage(image, 0, 0, w, h)
  const size = Math.max(12, Math.round(Math.min(w, h) / 9))
  ctx.font = `600 ${size}px "IBM Plex Sans", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = Math.max(1, size / 14)
  // Canvas pixels, not page styles: light letters with a dark edge read on light and dark pictures alike.
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)'
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)'
  ctx.translate(w / 2, h / 2)
  ctx.rotate(-Math.PI / 8)
  const step = size * 3
  const rows = Math.ceil(Math.hypot(w, h) / step / 2)
  for (let i = -rows; i <= rows; i++) {
    ctx.strokeText(REFERENCE_MARK, 0, i * step)
    ctx.fillText(REFERENCE_MARK, 0, i * step)
  }
  return canvas
}
