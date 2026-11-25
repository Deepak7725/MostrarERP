import { fitWithin } from './productSchema'

/**
 * Shrinks a photo whose longest side is over `maxSide` (1600 px for products) to a JPEG (quality 85, white background). Smaller photos and anything the browser
 * cannot draw are sent as they are. shortcut: done in the browser, no server thumbnails.
 */
export async function shrink(file: File, maxSide = 1600): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide)
    if (width === bitmap.width) {
      bitmap.close()
      return file
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return file
    // PNGs with a see-through background would turn black as JPEG, so paint white first.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  }
}
