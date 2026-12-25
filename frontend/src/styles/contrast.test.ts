import { expect, it } from 'vitest'
import tokens from './tokens.css?inline'

// Task H.5: the colours a person must be able to tell apart, worked out from tokens.css itself (WCAG 2.2: text 4.5:1, borders and focus rings 3:1).
const block = (start: number) => Object.fromEntries([...tokens.slice(start, tokens.indexOf('}', start)).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
const media = tokens.indexOf('@media (prefers-color-scheme: dark)')
const light = block(tokens.indexOf(':root'))
const chosenDark = block(tokens.search(/\[data-theme=['"]?dark['"]?\]\s*\{/))
const systemDark = block(tokens.indexOf('{', media) + 1)
const themes = { light, dark: { ...light, ...chosenDark } }

const luminance = (hex: string) => {
  const full = hex.length === 4 ? hex.replace(/[^#]/g, '$&$&') : hex
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high! + 0.05) / (low! + 0.05)
}

it('dark is the same whether the person chose it or the device did', () => {
  expect(Object.keys(chosenDark).length).toBeGreaterThan(20)
  expect(systemDark).toEqual(chosenDark)
})

const PAIRS: [front: string, backs: string[], least: number][] = [
  ['--focus-ring', ['--bg', '--surface', '--sunken', '--accent-soft', '--gold-soft', '--ok-soft', '--warn-soft', '--bad-soft', '--nav', '--nav-raised'], 3],
  ['--line-control', ['--bg', '--surface', '--sunken'], 3],
  ['--accent-soft-ink', ['--accent-soft'], 4.5],
  ['--ink', ['--accent-soft'], 4.5],
]
it.each(Object.entries(themes))('%s: focus ring, field borders and the words on soft backgrounds stand out', (_, colours) => {
  for (const [front, backs, least] of PAIRS) {
    for (const back of backs) {
      expect(colours[front], front).toMatch(/^#/)
      expect(colours[back], back).toMatch(/^#/)
      expect(contrast(colours[front]!, colours[back]!), `${front} on ${back}`).toBeGreaterThanOrEqual(least)
    }
  }
  expect(colours['--accent-soft']).not.toBe(colours['--gold-soft'])
})
