import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { uploadAttachment } from '../records/recordsApi'

// Task H.6: photos attached to a record are made smaller on their way; everything else goes up as it is. (jsdom has no pictures: they are played.)

const draw = vi.fn()
let picture: { width: number; height: number }
let smaller: number // bytes of the shrunk JPEG
const canvas = { width: 0, height: 0 }
beforeEach(() => {
  picture = { width: 4000, height: 3000 }
  smaller = 50
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ ...picture, close: () => {} })))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => {}, drawImage: draw } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) {
    Object.assign(canvas, { width: this.width, height: this.height })
    done(new Blob([new Uint8Array(smaller)], { type: 'image/jpeg' }))
  })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } })))
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const send = async (name: string, type: string) => {
  const file = new File([new Uint8Array(100)], name, { type })
  await uploadAttachment('installation', 1, file)
  const sent = (vi.mocked(fetch).mock.lastCall![1]!.body as FormData).get('file') as File
  return { name: sent.name, type: sent.type, size: sent.size }
}

it('a big photo goes up as a JPEG of at most 2,000 px, turned the way it was taken', async () => {
  expect(await send('site.jpeg', 'image/jpeg')).toEqual({ name: 'site.jpg', type: 'image/jpeg', size: 50 })
  expect(canvas).toEqual({ width: 2000, height: 1500 })
  expect(createImageBitmap).toHaveBeenCalledWith(expect.anything(), { imageOrientation: 'from-image' })
})

it('goes up unchanged: a photo small enough, one that would get bigger, a PDF, and one the browser cannot read', async () => {
  const same = (name: string, type: string) => ({ name, type, size: 100 })
  picture = { width: 2000, height: 900 }
  expect(await send('a.jpg', 'image/jpeg')).toEqual(same('a.jpg', 'image/jpeg'))
  picture = { width: 4000, height: 900 }
  expect(await send('logo.png', 'image/png')).toEqual(same('logo.png', 'image/png'))
  smaller = 100
  expect(await send('b.webp', 'image/webp')).toEqual(same('b.webp', 'image/webp'))
  smaller = 50
  vi.mocked(createImageBitmap).mockClear()
  expect(await send('plan.pdf', 'application/pdf')).toEqual(same('plan.pdf', 'application/pdf'))
  expect(createImageBitmap).not.toHaveBeenCalled()
  vi.mocked(createImageBitmap).mockRejectedValue(new Error('not a picture'))
  expect(await send('c.jpg', 'image/jpeg')).toEqual(same('c.jpg', 'image/jpeg'))
})
