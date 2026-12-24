import { expect, it } from 'vitest'
import tokens from '../../styles/tokens.css?inline'
import base from '../../styles/global.css?inline'

// Task F.48: on a touch screen buttons are at least 44 px high, and text boxes have 16 px text (an iPad zooms the page in on smaller text).
const touch = (css: string) => css.slice(css.lastIndexOf('@media (pointer: coarse)')).replace(/\s+/g, ' ')

it('the control sizes grow on touch only, after the usual sizes so they win', () => {
  expect(tokens).toContain('@media (pointer: coarse)')
  expect(touch(tokens)).toMatch(/:root \{ --control-md: 44px; --control-sm: 44px; \}/)
  expect(tokens.indexOf('--control-md: 40px')).toBeLessThan(tokens.lastIndexOf('@media (pointer: coarse)'))
})

it('buttons without a size of their own, and every text box', () => {
  expect(base).toContain('@media (pointer: coarse)')
  expect(touch(base)).toMatch(/button \{ min-height: 44px; \}/)
  expect(touch(base)).toMatch(/input, select, textarea \{ font-size: 1rem !important; \}/)
})
