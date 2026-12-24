import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { todayIst } from '../crm/leadsApi'
import { ORDERS_KEY } from '../orders/ordersApi'
import { FittedDialog } from './FittedDialog'

// Task G.5: one box for photo, fitted by and signed by; it makes the visit once and goes on with one that is there.
const api = vi.hoisted(() => ({ getInstallation: vi.fn(), getInstallations: vi.fn(), saveInstallation: vi.fn(), markInstallationDone: vi.fn() }))
const files = vi.hoisted(() => ({ getAttachments: vi.fn(), uploadAttachment: vi.fn() }))
vi.mock('./dispatchApi', async (real) => ({ ...(await real<typeof import('./dispatchApi')>()), ...api, getDispatchOptions: async () => ({ siteContactName: 'Mr Ravi' }) }))
vi.mock('../../shared/records/recordsApi', async (real) => ({ ...(await real<typeof import('../../shared/records/recordsApi')>()), ...files }))

const lost = () => new ApiError(0, { detail: 'The server could not be reached.' })
const photo = () => new File(['x'], 'done.jpg', { type: 'image/jpeg' })

// A small stand-in for the server.
let visit: Record<string, unknown> | null
let photos: string[]
const plan = (more = {}) => { visit = { id: 3, orderId: 7, status: 'Planned', doneBy: null, notes: null, version: 1, ...more }; return visit }
const done = (input: object) => { visit = { ...visit, ...input, status: 'Done', version: 2 }; return visit }

beforeEach(() => {
  visit = null
  photos = []
  Object.values({ ...api, ...files }).forEach((f) => f.mockReset())
  api.getInstallation.mockImplementation(async () => visit)
  api.getInstallations.mockImplementation(async () => ({ items: visit ? [visit] : [] }))
  api.saveInstallation.mockImplementation(async (_: null, input: { doneBy: string | null }) => plan({ doneBy: input.doneBy }))
  api.markInstallationDone.mockImplementation(async (_: number, input: object) => done(input))
  files.uploadAttachment.mockImplementation(async (_: string, __: number, f: File) => { photos.push(f.name) })
  files.getAttachments.mockImplementation(async (type: string) => ({
    canUpload: true, maxSizeMb: 10, allowedTypes: ['.jpg'],
    items: (type === 'installation' ? photos : ['order.jpg']).map((fileName, id) => ({ id, fileName, contentType: 'image/jpeg', sizeBytes: 1, uploadedAtUtc: '2026-12-24T05:00:00Z', uploadedBy: 'Asha', canDelete: false })),
  }))
})

async function open(installationId: number | null = null) {
  const onClose = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ToastProvider><FittedDialog orderId={7} installationId={installationId} onClose={onClose} /></ToastProvider>
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  await screen.findByRole('button', { name: 'Choose files' })
  await waitFor(() => expect(screen.getByRole('textbox', { name: /^Signed by/ })).toHaveValue('Mr Ravi'))
  return {
    onClose, user, client,
    add: (...f: File[]) => user.upload(document.querySelector<HTMLInputElement>('input[type=file]')!, f),
    fitter: () => screen.getByRole('textbox', { name: /^Fitted by/ }),
    save: () => user.click(screen.getByRole('button', { name: 'Save as fitted' })),
  }
}

describe('the Fitted box', () => {
  it('no visit yet: two photos make one visit, then it is saved with the site contact', async () => {
    const box = await open()
    expect(screen.queryByText('order.jpg')).toBeNull() // the order's own files only lend their limits
    await box.user.type(box.fitter(), 'Murugan')
    await box.add(photo(), new File(['y'], 'sheet.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByText('sheet.jpg')).toBeInTheDocument()
    expect(api.saveInstallation).toHaveBeenCalledTimes(1)
    await box.save()
    await waitFor(() => expect(box.onClose).toHaveBeenCalled())
    expect(api.markInstallationDone).toHaveBeenCalledWith(3, { doneOn: todayIst(), doneBy: 'Murugan', signOffName: 'Mr Ravi', notes: null, version: 1 })
    expect(await screen.findByText('Fitted. The installation is done.')).toBeInTheDocument()
  })

  it('a photo saved without an answer does not block the save, and the order is read again for the visit that was found', async () => {
    api.saveInstallation.mockImplementationOnce(async () => { plan({ doneBy: 'Selvam' }); throw lost() })
    files.uploadAttachment.mockImplementationOnce(async (_: string, __: number, f: File) => { photos.push(f.name); throw lost() })
    const box = await open()
    const read = vi.spyOn(box.client, 'invalidateQueries')
    await box.add(photo())
    await screen.findByText(/could not be reached/)
    expect(read).not.toHaveBeenCalledWith({ queryKey: ORDERS_KEY })
    await box.add(photo())
    expect(await screen.findByText('done.jpg')).toBeInTheDocument()
    expect(read).toHaveBeenCalledWith({ queryKey: ORDERS_KEY })
    await box.save()
    await waitFor(() => expect(box.onClose).toHaveBeenCalled())
  })

  it('cannot be closed while a photo is on its way, so a failure is seen', async () => {
    let fail: (e: Error) => void = () => {}
    files.uploadAttachment.mockReturnValue(new Promise((_, no) => { fail = no }))
    const box = await open()
    await box.add(photo())
    await waitFor(() => expect(files.uploadAttachment).toHaveBeenCalled())
    await box.user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Finish later' })).toBeDisabled()
    expect(box.onClose).not.toHaveBeenCalled()
    fail(lost())
    expect(await screen.findByText(/could not be reached/)).toBeInTheDocument()
    await box.user.click(screen.getByRole('button', { name: 'Finish later' }))
    expect(box.onClose).toHaveBeenCalled()
  })

  it('the visit was deleted meanwhile: the next try makes a new one', async () => {
    plan()
    const box = await open(3)
    visit = null
    api.getInstallation.mockRejectedValueOnce(new ApiError(404, {}))
    await box.add(photo())
    expect(await screen.findByText(/The planned visit was deleted/)).toBeInTheDocument()
    await box.add(photo())
    expect(await screen.findByText('done.jpg')).toBeInTheDocument()
    expect(api.saveInstallation).toHaveBeenCalledTimes(1)
  })

  it('without a photo nothing is sent, not even a visit', async () => {
    const box = await open()
    await box.save()
    expect(await screen.findByText(/Add at least one photo first/)).toBeInTheDocument()
    expect(api.saveInstallation).not.toHaveBeenCalled()
  })

  it('goes on with a planned visit: its fitter, notes and photos', async () => {
    plan({ doneBy: 'Selvam', notes: 'Call first' })
    photos = ['before.jpg']
    const box = await open(3)
    await waitFor(() => expect(box.fitter()).toHaveValue('Selvam'))
    await screen.findByText('before.jpg')
    await box.save()
    await waitFor(() => expect(box.onClose).toHaveBeenCalled())
    expect(api.saveInstallation).not.toHaveBeenCalled()
    expect(api.markInstallationDone).toHaveBeenCalledWith(3, expect.objectContaining({ doneBy: 'Selvam', notes: 'Call first' }))
  })

  it('the answer of making the visit is lost: the next try takes that visit', async () => {
    api.saveInstallation.mockImplementationOnce(async () => { plan(); throw lost() })
    const box = await open()
    await box.add(photo())
    expect(await screen.findByText(/could not be reached/)).toBeInTheDocument()
    await box.add(photo())
    expect(await screen.findByText('done.jpg')).toBeInTheDocument()
    expect(api.saveInstallation).toHaveBeenCalledTimes(1)
  })

  it.each([['the answer of the save is lost', {}, 'Fitted. The installation is done.'], ['someone else was first', { signOffName: 'Mrs Devi' }, 'This was already saved as fitted']])(
    '%s: the box closes and says so', async (_, theirs, message) => {
      plan({ doneBy: 'Selvam' })
      photos = ['before.jpg']
      api.markInstallationDone.mockImplementation(async (__: number, input: object) => { done({ ...input, ...theirs }); throw lost() })
      const box = await open(3)
      await waitFor(() => expect(box.fitter()).toHaveValue('Selvam'))
      await screen.findByText('before.jpg')
      await box.save()
      await waitFor(() => expect(box.onClose).toHaveBeenCalled())
      expect(await screen.findByText(message)).toBeInTheDocument()
    })

  it('a refusal stays in the box beside its field', async () => {
    plan()
    photos = ['before.jpg']
    api.markInstallationDone.mockRejectedValue(new ApiError(400, { errors: { doneBy: ['Enter who fitted it.'] } }))
    const box = await open(3)
    await screen.findByText('before.jpg')
    await box.save()
    expect((await screen.findAllByText('Enter who fitted it.')).length).toBe(2)
    expect(box.onClose).not.toHaveBeenCalled()
  })
})
