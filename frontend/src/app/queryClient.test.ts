import { afterEach, expect, it, vi } from 'vitest'
import { onlineManager, QueryObserver } from '@tanstack/react-query'
import { apiFetch } from '../shared/api/http'
import { createQueryClient } from './queryClient'

// Task F.48: when the internet comes back, a page with data (perhaps an open form) is left alone; one without data heals itself.
afterEach(() => onlineManager.setOnline(true))

it('fetches again only what has nothing to show', async () => {
  const client = createQueryClient()
  client.mount()
  const open = vi.fn(async () => 'lead')
  const failed = vi.fn(async () => { throw new Error('no internet') })
  const stops = [
    new QueryObserver(client, { queryKey: ['open'], queryFn: open }).subscribe(() => {}),
    new QueryObserver(client, { queryKey: ['failed'], queryFn: failed, retry: false }).subscribe(() => {}),
  ]
  await vi.waitFor(() => expect(client.getQueryState(['failed'])?.status).toBe('error'))
  onlineManager.setOnline(false)
  onlineManager.setOnline(true)
  await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(2))
  expect(open).toHaveBeenCalledTimes(1)
  stops.forEach((stop) => stop())
  client.unmount()
})

it('a save refused because the record changed: the lists and pages are read again, so opening it again gives the new copy', async () => {
  const client = createQueryClient()
  const read = vi.fn(async () => 'branch')
  const stop = new QueryObserver(client, { queryKey: ['branches'], queryFn: read }).subscribe(() => {})
  await vi.waitFor(() => expect(client.getQueryData(['branches'])).toBe('branch'))
  const answer = (code: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ detail: 'No.', code }), { status: 409, headers: { 'Content-Type': 'application/problem+json' } })))
  answer('other')
  await expect(apiFetch('/api/x', { method: 'PUT' })).rejects.toThrow('No.')
  expect(read).toHaveBeenCalledTimes(1)
  answer('stale')
  await expect(apiFetch('/api/x', { method: 'PUT' })).rejects.toThrow('No.')
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2))
  stop()
  vi.unstubAllGlobals()
})

it('asks once for names and choices two parts of a page need, but again for money and after a save (task H.6)', async () => {
  const client = createQueryClient()
  const mountTwice = async (queryKey: readonly unknown[]) => {
    const read = vi.fn(async () => 'x')
    const mount = () => new QueryObserver(client, { queryKey, queryFn: read }).subscribe(() => {})
    const stops = [mount()]
    await vi.waitFor(() => expect(client.getQueryData(queryKey)).toBe('x'))
    stops.push(mount())
    await vi.waitFor(() => expect(client.isFetching()).toBe(0))
    return { read, stop: () => stops.forEach((s) => s()) }
  }
  const options = await mountTwice(['orders', 'options'])
  expect(options.read).toHaveBeenCalledTimes(1)
  await client.invalidateQueries({ queryKey: ['orders'] })
  expect(options.read).toHaveBeenCalledTimes(2)
  options.stop()
  for (const key of [['orders', 'one', 1], ['quotations', 'options'], ['receipts', 'options'], ['products', 'options']]) {
    const { read, stop } = await mountTwice(key)
    expect(read, key.join()).toHaveBeenCalledTimes(2)
    stop()
  }
})
