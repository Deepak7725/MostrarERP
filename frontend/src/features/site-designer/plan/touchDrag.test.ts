// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { blocksScroll } from './touchDrag'

describe('blocksScroll (iPad drag fix)', () => {
  it('keeps the finger for shapes marked touch-action none, and lets the rest scroll', () => {
    const root = document.createElement('div')
    root.innerHTML = '<g style="touch-action: none"><rect id="unit"></rect></g><rect id="wall"></rect>'
    document.body.append(root)
    expect(blocksScroll(root.querySelector('#unit'), root)).toBe(true)
    expect(blocksScroll(root.querySelector('#wall'), root)).toBe(false)
    expect(blocksScroll(null, root)).toBe(false)
  })
})
