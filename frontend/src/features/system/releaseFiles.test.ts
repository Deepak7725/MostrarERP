import { afterEach, expect, it, vi } from 'vitest'
import { checkScreenFiles } from './releaseFiles'

const ABC = 'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD' // SHA-256 of "abc"

function serve(files: Record<string, string>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    url in files
      ? new Response(files[url], { headers: { 'content-type': url.endsWith('.html') ? 'text/html' : 'text/plain' } })
      : new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }))) // the React fallback, as IIS and the API answer
}

afterEach(() => vi.unstubAllGlobals())

it('names the screen files that are missing or different (F.50)', async () => {
  serve({
    '/release-files.txt': `# 7d7673d\r\n${ABC}  index.html\r\n${ABC}  assets/old.js\r\n${ABC}  assets/gone.js\r\n`,
    '/index.html': 'abc',
    '/assets/old.js': 'abd',
  })
  expect(await checkScreenFiles()).toEqual({ version: '7d7673d', total: 3, missing: ['assets/gone.js'], different: ['assets/old.js'] })
  expect(fetch).toHaveBeenCalledWith('/index.html', expect.objectContaining({ cache: 'no-store' }))
})

it('says there is no list when the screens were not made with publish.ps1', async () => {
  serve({})
  expect(await checkScreenFiles()).toBeNull()
})
