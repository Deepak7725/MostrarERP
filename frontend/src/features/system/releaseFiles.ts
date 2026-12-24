/** The list deploy/publish.ps1 puts beside the screens (task F.50): "# commit", then "sha256  path" per file. */
const LIST = 'release-files.txt'

export interface FileCheck {
  version: string | null
  total: number
  missing: string[]
  different: string[]
}

/** The commit these screens were built from; publish.ps1 writes it into index.html. Null in development. */
export function screensVersion(): string | null {
  const version = document.querySelector<HTMLMetaElement>('meta[name="app-version"]')?.content
  return version && version !== 'development' ? version : null
}

/** A missing file answers with index.html (React routes), so a web page in place of a file means it is not there. */
async function read(path: string, signal?: AbortSignal): Promise<ArrayBuffer | null> {
  const response = await fetch(`/${path}`, { cache: 'no-store', signal })
  if (response.status === 404 || (path !== 'index.html' && response.headers.get('content-type')?.includes('text/html'))) return null
  if (!response.ok) throw new Error(`${path} could not be read (${response.status}).`)
  return response.arrayBuffer()
}

/** Reads every screen file from the web server, past the browser's cache, and compares it with the list. Null = no list. */
export async function checkScreenFiles(signal?: AbortSignal): Promise<FileCheck | null> {
  const list = await read(LIST, signal)
  if (!list) return null
  const lines = new TextDecoder().decode(list).split(/\r?\n/)
  const files = lines.filter((l) => l.length > 66 && !l.startsWith('#')).map((l) => ({ hash: l.slice(0, 64).toLowerCase(), path: l.slice(66).trim() }))
  const missing: string[] = []
  const different: string[] = []
  const waiting = [...files]
  // Eight at a time: about 290 small files.
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let file = waiting.shift(); file; file = waiting.shift()) {
      const bytes = await read(file.path, signal)
      if (!bytes) missing.push(file.path)
      else if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== file.hash) different.push(file.path)
    }
  }))
  return { version: lines.find((l) => l.startsWith('#'))?.slice(1).trim() || null, total: files.length, missing: missing.sort(), different: different.sort() }
}

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')
