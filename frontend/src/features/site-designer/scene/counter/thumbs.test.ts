import { renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { DesignProp } from '../../../design-library/designLibraryApi'
import type { Library } from '../look'
import { usePropThumb } from './thumbs'

const { make, dispose, thumbMaker } = vi.hoisted(() => {
  const make = vi.fn((p: { id: number }) => (p.id === 9 ? Promise.reject(new Error('no model')) : Promise.resolve(`picture ${p.id}`)))
  const dispose = vi.fn()
  return { make, dispose, thumbMaker: vi.fn(() => ({ make, dispose })) }
})
vi.mock('./thumbMaker', () => ({ thumbMaker }))
const prop = (id: number, source = 'Uploaded') => ({ id, version: 1, source }) as DesignProp

it('makes each picture once with one renderer, lets it go, and leaves out what is not in view or has no model', async () => {
  const thumbs = renderHook(() => [prop(1), prop(2), prop(1), prop(9), prop(3, 'Block'), prop(4)].map((p) => usePropThumb(p, {} as Library, p.id !== 4)))
  expect(thumbs.result.current).toEqual([null, null, null, null, null, null])
  await waitFor(() => expect(dispose).toHaveBeenCalledTimes(1))
  expect(thumbs.result.current).toEqual(['picture 1', 'picture 2', 'picture 1', null, null, null])
  expect(make.mock.calls.map(([p]) => p.id)).toEqual([1, 2, 9])
  expect(thumbMaker).toHaveBeenCalledTimes(1)
  // back online: only what failed is made again
  make.mockImplementation((p) => Promise.resolve(`picture ${p.id}`))
  window.dispatchEvent(new Event('online'))
  await waitFor(() => expect(thumbs.result.current[3]).toBe('picture 9'))
  expect(make.mock.calls.map(([p]) => p.id)).toEqual([1, 2, 9, 9])
  expect(renderHook(() => usePropThumb(prop(2), {} as Library)).result.current).toBe('picture 2')
})
