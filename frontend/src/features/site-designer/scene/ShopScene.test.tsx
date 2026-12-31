import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { setTheme } from '../../../shared/theme/theme'
import type { GroupHit } from './drag'
import { COUNTER_LOOK, makeLook } from './look'
import ShopScene, { Unit, type ShopSceneProps } from './ShopScene'

// No WebGL here: the picture is not drawn, but what it was given is kept, so a tap can be sent to it (task F.41).
let drawn: ReactNode
vi.mock('@react-three/fiber', async (real) => ({ ...(await real<typeof import('@react-three/fiber')>()), Canvas: ({ children }: { children: ReactNode }) => { drawn = children; return null } }))

type Path = GroupHit['unit']
const part = (has: string) => (Children.toArray(drawn).find((c) => isValidElement(c) && has in (c.props as object)) as ReactElement<Record<string, unknown>>).props
const tap = (hit: Partial<GroupHit> & { unit: Path }) => act(() => (part('onTap').onTap as (e: object) => void)({
  delta: 0, stopPropagation: () => {}, intersections: hit.tray === undefined ? [] : [{ object: { userData: { grab: { rotationY: 0, ...hit } }, material: { transparent: false } } }],
  object: { userData: hit.tray === undefined ? { unit: hit.unit } : { grab: { rotationY: 0, ...hit } }, parent: null },
}))

const tray = (trayTypeId: number) => ({ trayTypeId, shelf: 0, count: 1, padType: 'Ring', widthMm: 200, depthMm: 150, heightMm: 30, rows: 1, columns: 1, onBase: 0 })
const unit = (code: string, xMm: number, trays: object[] = []) => ({ unitTypeId: 1, code, name: 'Counter', widthMm: 1000, depthMm: 500, heightMm: 1000, baseHeightMm: 900, glassHeightMm: 100, shelfHeights: [], xMm, yMm: 1000, rotationDegrees: 0, placements: [], trays })
const library = { colours: [], themes: [], backdrops: [], props: [], baseTypes: [], trayTypes: [{ id: 1, name: 'Ring tray' }, { id: 2, name: 'Chain tray' }] }
const moves = { remove: vi.fn(), turnBy: vi.fn(), duplicate: vi.fn() }
const drag = { canDrag: () => true, onRemove: vi.fn() }
const two = [unit('C1', 1000, [tray(1), tray(2)]), unit('C2', 3000)]
let listed = 0
let pick = 1
const scene = (picked: Path | null, freeUnits: object[] = two) => (
  <ShopScene {...({ shop: { walls: [], freeUnits, themeId: null, wallThicknessMm: 100 }, library, unitTypes: [{ id: 1, glass: 'Box' }], picked, onPick: () => {}, drag, unitMoves: { ...moves, listed, pick } } as unknown as ShopSceneProps)} />
)
const bar = () => screen.queryByRole('group', { name: 'Chosen in 3D' })
const draggable = () => part('onTap').chosenUnit

beforeEach(() => { listed = 0; pick = 1; vi.clearAllMocks(); Element.prototype.scrollIntoView = () => {} })

it('the unit picked in a list is the one Remove takes, and it is not dragged before a tap', async () => {
  const { rerender } = render(scene('freeUnits.0'))
  expect(bar()).toBeNull() // opened, or come back to: nothing is chosen
  tap({ unit: 'freeUnits.0' })
  expect(bar()).toHaveTextContent('C1')
  expect(draggable()).toBe('freeUnits.0')
  listed = 1
  rerender(scene('freeUnits.1'))
  expect(bar()).toHaveTextContent('C2')
  expect(draggable()).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Remove the unit' }))
  expect(moves.remove).toHaveBeenCalledWith('freeUnits.1')
  expect(bar()).toBeNull()
})

it('a tap makes a listed unit draggable; a tap on the empty floor lets go', () => {
  const { rerender } = render(scene(null))
  listed = 1
  rerender(scene('freeUnits.1'))
  tap({ unit: 'freeUnits.1' })
  expect(draggable()).toBe('freeUnits.1')
  act(() => (part('onTap').onTap as (e: object) => void)({ delta: 0, stopPropagation: () => {}, intersections: [], object: { userData: {}, parent: null } }))
  expect(bar()).toBeNull()
})

it('leaving the tab and coming back chooses nothing', () => {
  const { rerender } = render(scene('freeUnits.0'))
  tap({ unit: 'freeUnits.0' })
  rerender(scene(null))
  rerender(scene('freeUnits.0'))
  expect(bar()).toBeNull()
})

it('a unit before it goes: the chosen one keeps its buttons; another one picked without a tap does not get them', async () => {
  const { rerender } = render(scene('freeUnits.1'))
  tap({ unit: 'freeUnits.1' })
  rerender(scene('freeUnits.0', [two[1]!]))
  expect(bar()).toHaveTextContent('C2')
  expect(draggable()).toBe('freeUnits.0')
  rerender(scene('freeUnits.1')) // Undo
  expect(bar()).toHaveTextContent('C2')
  pick++ // a refused Save opened the other one
  rerender(scene('freeUnits.0'))
  expect(bar()).toBeNull()
})

it('a renamed unit stays chosen', () => {
  const { rerender } = render(scene('freeUnits.1'))
  tap({ unit: 'freeUnits.1' })
  rerender(scene('freeUnits.1', [two[0]!, unit('Till', 3000)]))
  expect(bar()).toHaveTextContent('Till')
})

it('a row removed in the panel: the buttons do not slide on to the next row, nor come back with Undo', () => {
  const { rerender } = render(scene('freeUnits.0'))
  tap({ unit: 'freeUnits.0', tray: 0 })
  expect(bar()).toHaveTextContent('Ring tray')
  rerender(scene('freeUnits.0', [unit('C1', 1000, [tray(2)]), two[1]!]))
  expect(bar()).toBeNull()
  rerender(scene('freeUnits.0'))
  expect(bar()).toBeNull()
})

it('a new base takes a row up on top: the buttons do not slide on to the same prop on the next shelf', () => {
  const on = (onBase: number, shelf: number) => ({ ...tray(1), onBase, shelf })
  const { rerender } = render(scene('freeUnits.0', [unit('C1', 1000, [on(0, 0), on(0, 1)])]))
  tap({ unit: 'freeUnits.0', tray: 0 })
  expect(bar()).not.toBeNull()
  rerender(scene('freeUnits.0', [unit('C1', 1000, [on(0, 1), on(1, 0)])]))
  expect(bar()).toBeNull()
})

it('the background follows a light / dark switch', () => {
  render(scene(null))
  document.documentElement.style.setProperty('--sunken', '#111111')
  act(() => setTheme('dark'))
  expect(part('attach').args).toEqual(['#111111'])
  document.documentElement.style.removeProperty('--sunken')
  act(() => setTheme('system'))
})

/** Every Unit drawn, wherever it is in the picture. */
const unitsDrawn = (node: ReactNode = drawn): Record<string, never>[] => Children.toArray(node).flatMap((c) => (!isValidElement<{ children?: ReactNode }>(c) ? [] : c.type === Unit ? [c.props as never] : unitsDrawn(c.props.children ?? null)))
const paintOf = (more: object, themeId: number | null = null, cabinetColourId: number | null = null) => {
  render(<ShopScene {...({ shop: { walls: [], freeUnits: two, themeId, wallThicknessMm: 100 }, library: { ...library, ...more }, unitTypes: [{ id: 1, glass: 'Box' }] } as unknown as ShopSceneProps)} />)
  return (unitsDrawn()[0]!.look as { paint: (part: string, pick: number | null) => { hex: string } }).paint('cabinet', cabinetColourId).hex
}

it('a joined shop keeps the counters’ colours; a theme or a colour picked still wins; other shops stay as they were (task K.6)', () => {
  const picks = { colours: [{ id: 5, hex: '#123456', material: 'Paint' }, { id: 6, hex: '#654321', material: 'Paint' }], themes: [{ id: 7, picks: { Cabinet: 5 }, backdropId: null }] }
  expect(paintOf({ counterLook: true })).toBe(COUNTER_LOOK.cabinet.hex)
  expect(paintOf({ ...picks, counterLook: true }, 7)).toBe('#123456')
  expect(paintOf({ ...picks, counterLook: true }, 7, 6)).toBe('#654321')
  expect(paintOf({})).not.toBe(COUNTER_LOOK.cabinet.hex)
})

it('a hexagon on the wall draws its shelves and their lights', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}) // <mesh> is no HTML
  const hexagon = { ...unit('H1', 0), widthMm: 900, heightMm: 900, baseHeightMm: 0, glassHeightMm: 0, topShape: 'Hexagon', shelfHeights: [300, 600] }
  const meshes = (more: object) => render(<Unit unit={{ ...hexagon, ...more } as never} at={{ x: 0, z: 0, rotationY: 0 }} look={makeLook(library as never, null)} material={() => ({}) as never} unitTypes={[{ id: 1, glass: 'None' }] as never} />).container.querySelectorAll('mesh').length
  const bare = meshes({ shelfHeights: [] })
  expect(meshes({}) - bare).toBe(2)
  expect(meshes({ litShelves: true }) - bare).toBeGreaterThanOrEqual(4)
})
