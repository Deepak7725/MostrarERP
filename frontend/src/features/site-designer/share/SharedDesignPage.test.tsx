import { render, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { SharedDesignPage } from './SharedDesignPage'

const loaded = vi.hoisted(() => ({ scene: false })) // not a vi.fn: its calls from before the test are cleared
vi.mock('../scene/ShopScene', () => { loaded.scene = true; return { default: () => null } })
vi.mock('./sharedDesignApi', async (real) => ({ ...(await real<typeof import('./sharedDesignApi')>()), getSharedDesign: () => new Promise(() => {}) }))

it('loads the 3D part while the design is still on its way (task F.49)', async () => {
  const router = createMemoryRouter([{ path: '/d/:token', element: <SharedDesignPage /> }], { initialEntries: ['/d/abc'] })
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>)
  await waitFor(() => expect(loaded.scene).toBe(true))
})
