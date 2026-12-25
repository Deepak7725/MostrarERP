// Takes the guide screenshots from a running app (Vite on 5173 + API) with a hidden Microsoft Edge, through its
// DevTools port. No packages: Node 24's WebSocket and fetch. Usage:
//   node docs/guides/tools/shoot.mjs <plan.json>
// plan.json: { "base": "http://localhost:5173", "users": { "owner": ["login", "password"] }, "shots": [ {
//   "as": "owner",                 sign in as this user first (skipped when already signed in as them)
//   "go": "/quotations/1",         page to open
//   "js": "async code",            optional: run in the page before the picture (click a tab, open a dialog...)
//   "wait": 1500,                  optional: ms to wait after loading / after js (default 1200)
//   "phone": true, "dark": true,   optional: 390 x 844 phone, dark theme (default desktop 1280 x 800, light)
//   "full": true,                  optional: whole page height instead of one screen
//   "el": "[role=dialog]",         optional: picture of one element only (with 16 px around it)
//   "out": "processes-quote-1.jpg" file name in docs/guides/images
// } ] }
// Passwords stay in the plan file, which lives outside the repository (scratch folder).
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const IMAGES = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'images')
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PORT = 9333
const plan = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'shoot-'))}`,
  '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' })

let targets
for (let i = 0; i < 50 && !targets; i++) {
  await sleep(200)
  targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).catch(() => null)
}
const page = targets.find((t) => t.type === 'page' && t.url === 'about:blank') // not a tab an Edge extension opened
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let nextId = 1
const pending = new Map()
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data)
  if (msg.id && pending.has(msg.id)) {
    const { ok, fail } = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? fail(new Error(msg.error.message)) : ok(msg.result)
  }
})
const send = (method, params = {}) => new Promise((ok, fail) => {
  const id = nextId++
  pending.set(id, { ok, fail })
  ws.send(JSON.stringify({ id, method, params }))
})
// Waits until the page shows no loading placeholders (skeletons) for a moment, at most 12 s.
const settle = async () => {
  for (let i = 0, calm = 0; i < 60 && calm < 3; i++) {
    await sleep(200)
    const busy = await evaluate(`return !document.querySelector('main') || !!document.querySelector('[class*="skeleton" i], [aria-busy="true"]')`).catch(() => true)
    calm = busy ? 0 : calm + 1
  }
}
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  return r.result.value
}

await send('Page.enable')
await send('Runtime.enable')
let signedInAs = null
let failures = 0
for (const shot of plan.shots) {
  try {
    const phone = !!shot.phone
    await send('Emulation.setDeviceMetricsOverride', { width: phone ? 390 : 1280, height: phone ? 844 : 800, deviceScaleFactor: 1, mobile: phone })
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: shot.dark ? 'dark' : 'light' }] })
    if (shot.as && shot.as !== signedInAs) {
      await send('Page.navigate', { url: plan.base + '/login' })
      await sleep(800)
      const [login, password] = plan.users[shot.as]
      await evaluate(`await fetch('/api/auth/sign-out', { method: 'POST' }); const r = await fetch('/api/auth/sign-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(${JSON.stringify({ login, password, keepSignedIn: false })}) }); if (!r.ok) throw new Error('sign-in ' + r.status);`)
      signedInAs = shot.as
    }
    await send('Page.navigate', { url: plan.base + shot.go })
    await sleep(600)
    await settle()
    await evaluate(`localStorage.removeItem('mostrar.theme'); document.documentElement.removeAttribute('data-theme');`)
    if (shot.js) {
      await evaluate(shot.js)
      await sleep(400)
      await settle()
    }
    if (shot.wait) {
      await sleep(shot.wait)
    }
    await evaluate('document.activeElement?.blur()') // no focus ring or "Skip to content" link in the picture
    let clip
    if (shot.el) {
      const box = await evaluate(`const e = document.querySelector(${JSON.stringify(shot.el)}); const b = e.getBoundingClientRect(); return { x: Math.max(0, b.x - 16), y: Math.max(0, b.y - 16 + scrollY), width: b.width + 32, height: b.height + 32 };`)
      clip = { ...box, scale: phone ? 1 : 0.8 }
    } else if (shot.full) {
      // A window as tall as the page, so fixed parts (sidebar, top bar) are drawn once at their real size.
      const h = Math.min(await evaluate('return Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)'), phone ? 2600 : 2400)
      await send('Emulation.setDeviceMetricsOverride', { width: phone ? 390 : 1280, height: h, deviceScaleFactor: 1, mobile: phone })
      await sleep(1500) // the page margin and charts slide into place
      clip = { x: 0, y: 0, width: phone ? 390 : 1280, height: h, scale: phone ? 1 : 0.625 }
    } else {
      clip = { x: 0, y: await evaluate('return scrollY'), width: phone ? 390 : 1280, height: phone ? 844 : 800, scale: phone ? 1 : 0.625 } // the part scrolled to
    }
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82, clip, captureBeyondViewport: !!(shot.el || shot.full) }) // beyond the window only when needed: it lays the page out again
    writeFileSync(join(IMAGES, shot.out), Buffer.from(data, 'base64'))
    console.log('ok  ', shot.out)
  } catch (error) {
    failures++
    console.log('FAIL', shot.out, error.message)
  }
}
ws.close()
edge.kill()
process.exit(failures ? 1 : 0)
