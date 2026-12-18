// Task E.10: a plan PDF page or a photo becomes one JPG of at most MAX_SIDE px before upload, so a phone photo or an A1
// sheet stays small and the server only ever gets a picture. pdf.js loads only when a PDF is picked.

/** Long side of the uploaded picture: enough to read a 20 m plan to about 7 mm. */
export const MAX_SIDE = 3000

export const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

async function openPdf(file: File) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
}

export async function pdfPageCount(file: File): Promise<number> {
  const doc = await openPdf(file)
  try { return doc.numPages } finally { void doc.loadingTask.destroy() }
}

/** The picture to upload: page `page` (from 1) of a PDF, or the photo itself, shrunk to MAX_SIDE on a white background. */
export async function planPictureFrom(file: File, page = 1): Promise<{ blob: Blob; width: number; height: number }> {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  if (isPdf(file)) {
    const doc = await openPdf(file)
    try {
      const p = await doc.getPage(page)
      const one = p.getViewport({ scale: 1 })
      const viewport = p.getViewport({ scale: MAX_SIDE / Math.max(one.width, one.height) })
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await p.render({ canvas, canvasContext: ctx, viewport, background: 'white' }).promise
    } finally { void doc.loadingTask.destroy() }
  } else {
    const image = await createImageBitmap(file)
    const k = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
    canvas.width = Math.round(image.width * k)
    canvas.height = Math.round(image.height * k)
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    image.close()
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve({ blob: b, width: canvas.width, height: canvas.height }) : reject(new Error('The picture could not be made.'))), 'image/jpeg', 0.85))
}
