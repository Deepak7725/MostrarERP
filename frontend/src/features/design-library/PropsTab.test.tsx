import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { LIBRARY_KEY, type DesignLibrary, type DesignProp } from './designLibraryApi'
import { PropsTab } from './PropsTab'

const api = vi.hoisted(() => ({ getLibrary: vi.fn(), getModelFile: vi.fn(), removeModel: vi.fn(), uploadModel: vi.fn() }))
vi.mock('./designLibraryApi', async (real) => ({ ...(await real<typeof import('./designLibraryApi')>()), ...api }))
vi.mock('./libraryRights', () => ({ useLibraryRights: () => ({ canCreate: true, canEdit: true, canDelete: true }) }))
vi.mock('./PropViewDialog', () => ({ PropViewDialog: () => null }))

/** The server's props; the api mocks change them. */
let props: DesignProp[]
const change = (id: number, to: Partial<DesignProp>) => {
  props = props.map((p) => (p.id === id ? { ...p, ...to, version: p.version + 1 } : p))
}
const model = (id: number, name: string) =>
  ({
    id, variantId: id, productId: id, productCode: `P${id}`, productName: name, variantLabel: 'Small', lengthMm: 100, widthMm: 100, heightMm: 200,
    photoId: null, propTypeId: 1, defaultPerUnit: null, source: 'Uploaded', modelBytes: 1000, triangles: 500, sizeWarning: null, isActive: true, sizeActive: true, version: 1,
  }) as DesignProp
const files: Record<number, File> = { 1: new File(['one'], 'prop-1.glb'), 2: new File(['two'], 'prop-2.glb') }

function Page({ open }: { open: boolean }) {
  const library = useQuery<DesignLibrary>({ queryKey: LIBRARY_KEY, queryFn: () => api.getLibrary() })
  return open ? <PropsTab library={library.data} /> : null
}
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const page = (open: boolean) => <QueryClientProvider client={client}><ToastProvider><Page open={open} /></ToastProvider></QueryClientProvider>
  const { rerender } = render(page(true))
  return { user: userEvent.setup(), leave: () => rerender(page(false)) }
}
const removeButton = (name: string) => screen.findByRole('button', { name: `Remove the 3D model of ${name}` })
const undo = () => screen.findByRole('button', { name: 'Undo' })

Element.prototype.hasPointerCapture ??= () => false // jsdom has none; the toast asks for it on every click

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
  props = [model(1, 'Neck bust'), model(2, 'Ring cone')]
  api.getLibrary.mockImplementation(async () => ({ props, options: { propTypes: [] } }))
  api.getModelFile.mockImplementation(async (p: DesignProp) => files[p.id])
  api.removeModel.mockImplementation(async (id: number) => change(id, { source: 'PhotoCard' }))
  api.uploadModel.mockImplementation(async (id: number) => change(id, { source: 'Uploaded' }))
})

describe('Undo after removing a 3D model (task F.40)', () => {
  it('sends the same file back for that prop', async () => {
    const { user } = show()
    await user.click(await removeButton('Neck bust'))
    await user.click(await undo())
    expect(await screen.findByText('3D model is back')).toBeInTheDocument()
    expect(api.uploadModel.mock.calls).toEqual([[1, files[1]]])
    expect(api.uploadModel.mock.calls[0]?.[1]).toBe(files[1])
    expect(await removeButton('Neck bust')).toBeEnabled()
  })

  it('keeps an Undo for each of two removed models', async () => {
    const { user } = show()
    await user.click(await removeButton('Neck bust'))
    await undo()
    await user.click(await removeButton('Ring cone'))
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(2))
    for (const button of screen.getAllByRole('button', { name: 'Undo' })) await user.click(button)
    await waitFor(() => expect(api.uploadModel).toHaveBeenCalledTimes(2))
    for (const [id, file] of api.uploadModel.mock.calls) expect(file).toBe(files[id as number])
  })

  it('reads the model that is on the server now, not the one the page was loaded with', async () => {
    const { user } = show()
    const button = await removeButton('Neck bust')
    change(1, {})
    await user.click(button)
    await undo()
    expect(api.getModelFile).toHaveBeenCalledWith(expect.objectContaining({ id: 1, version: 2 }))
  })

  it('does not overwrite a model someone uploaded meanwhile, nor a prop that is gone', async () => {
    const { user } = show()
    await user.click(await removeButton('Neck bust'))
    change(1, { source: 'Uploaded' })
    await user.click(await undo())
    expect(await screen.findByText('Neck bust already has a 3D model. It was not changed')).toBeInTheDocument()

    await user.click(await removeButton('Ring cone'))
    const button = await undo()
    props = props.filter((p) => p.id !== 2)
    await user.click(button)
    expect(await screen.findByText('Ring cone is no longer in the props')).toBeInTheDocument()
    expect(api.uploadModel).not.toHaveBeenCalled()
  })

  it('removes a model whose file is missing on the server, without Undo', async () => {
    api.getModelFile.mockRejectedValue(new ApiError(404, { detail: 'The file is missing on the server.' }))
    const { user } = show()
    await user.click(await removeButton('Neck bust'))
    expect(await screen.findByText('3D model removed. The prop shows as a grey block')).toBeInTheDocument()
    expect(api.removeModel).toHaveBeenCalledWith(1)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('removes nothing when the server cannot be reached', async () => {
    api.getModelFile.mockRejectedValue(new ApiError(0, { title: 'The server could not be reached' }))
    const { user } = show()
    await user.click(await removeButton('Neck bust'))
    expect(await screen.findByText('Could not remove the model. Try again.')).toBeInTheDocument()
    expect(api.removeModel).not.toHaveBeenCalled()
  })

  it('works after the page was left, and can be tried again when it fails', async () => {
    api.uploadModel.mockRejectedValueOnce(new ApiError(0, { detail: 'The server could not be reached.' }))
    const { user, leave } = show()
    await user.click(await removeButton('Neck bust'))
    const button = await undo()
    leave()
    await user.click(button)
    expect(await screen.findByText('Could not put back the 3D model of Neck bust')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('3D model is back')).toBeInTheDocument()
    expect(api.uploadModel).toHaveBeenLastCalledWith(1, files[1])
  })
})
