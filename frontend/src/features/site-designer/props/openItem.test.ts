import { expect, it } from 'vitest'
import { followItem } from './openItem'

// A row is "text" or "text#id".
const rows = (list: string[]) => list.map((t) => ({ propId: t.split('#')[0]!, id: Number(t.split('#')[1]) || null }))
const after = (from: string[], index: number, to: string[]) => followItem(followItem({ kind: 'placement', index }, rows(from))!, rows(to))?.index ?? null

it.each([
  ['nothing changed', ['a', 'b'], 1, ['a', 'b'], 1],
  ['one before it came back with Undo', ['b#2'], 0, ['a#1', 'b#2'], 1],
  ['one before it went', ['a', 'b', 'c'], 2, ['b', 'c'], 1],
  ['one after it came', ['a', 'a'], 1, ['a', 'a', 'a'], 1],
  ['itself gone', ['a#1', 'b#2'], 0, ['b#2'], null],
  ['itself gone, never saved', ['a', 'b'], 0, ['b'], null],
  ['its last prop went to another shelf', ['a', 'b'], 0, ['b', 'c'], null],
  ['typed in', ['a', 'b'], 0, ['x', 'b'], 0],
  ['typed in beside its twin', ['a', 'a'], 1, ['a', 'x'], 1],
  ['another one typed in', ['a', 'a'], 1, ['x', 'a'], 1],
  ['saved: new rows get their ids', ['a', 'b'], 1, ['a#1', 'b#2'], 1],
] as [string, string[], number, string[], number | null][])('the open line, %s', (_, from, index, to, want) => expect(after(from, index, to)).toBe(want))
