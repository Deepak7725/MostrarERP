import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render as rtlRender, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { JobMoves, type MoveTarget } from './JobMoves'

const moveJob = vi.hoisted(() => vi.fn())
vi.mock('./jobCardsApi', async (real) => ({ ...(await real<typeof import('./jobCardsApi')>()), moveJob }))

Element.prototype.hasPointerCapture ??= () => false // jsdom has none; the message's swipe asks for it

const SLOW = { timeout: 5000 }
const client = new QueryClient()
const render = (ui: ReactNode) => rtlRender(ui, {
  wrapper: ({ children }) => <QueryClientProvider client={client}><ToastProvider><div data-testid="moves">{children}</div></ToastProvider></QueryClientProvider>,
})

const job = (over: Partial<MoveTarget>): MoveTarget => ({
  id: 1, number: 'JC/0001', version: 1, status: 'Open', stages: ['Cutting', 'QC', 'Packing'], currentStage: -1, atQc: false, nextStage: 'Cutting', onHold: false, ...over,
})

describe('Production board buttons (task 2.4)', () => {
  it('shows one button for the next step', () => {
    const { rerender } = render(<JobMoves job={job({})} canMove canMoveBack={false} />)
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()

    rerender(<JobMoves job={job({ status: 'InProduction', currentStage: 0, nextStage: 'QC' })} canMove canMoveBack={false} />)
    expect(screen.getByRole('button', { name: 'Done → QC' })).toBeInTheDocument()

    rerender(<JobMoves job={job({ status: 'QC', currentStage: 1, atQc: true, nextStage: 'Packing' })} canMove canMoveBack />)
    expect(screen.getByRole('button', { name: 'QC check' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move back' })).toBeInTheDocument()

    rerender(<JobMoves job={job({ status: 'InProduction', currentStage: 2, nextStage: null })} canMove canMoveBack={false} />)
    expect(screen.getByRole('button', { name: 'Done → Packed' })).toBeInTheDocument()
  })

  it('shows nothing while the order is on hold or without the right', () => {
    const { rerender } = render(<JobMoves job={job({ onHold: true })} canMove canMoveBack />)
    expect(screen.getByTestId('moves')).toBeEmptyDOMElement()
    rerender(<JobMoves job={job({ status: 'InProduction', currentStage: 0 })} canMove={false} canMoveBack={false} />)
    expect(screen.getByTestId('moves')).toBeEmptyDOMElement()
  })
})

describe('One tap with Undo (task F.46)', () => {
  const cutting = job({ version: 4, status: 'InProduction', currentStage: 0, nextStage: 'QC' })
  beforeEach(() => {
    moveJob.mockReset()
    moveJob.mockResolvedValue({ version: 5 })
  })

  it('starts at once, without a box, and Undo sends the version the server gave back', async () => {
    const user = userEvent.setup()
    const refresh = vi.spyOn(client, 'invalidateQueries')
    render(<JobMoves job={job({})} canMove canMoveBack={false} />)
    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(moveJob).toHaveBeenCalledExactlyOnceWith(1, 'start', { version: 1 })

    await waitFor(() => expect(getComputedStyle(screen.getByRole('button', { name: 'Undo' })).pointerEvents).not.toBe('none'), SLOW) // busy for a moment after the tap
    await user.click(await screen.findByRole('button', { name: 'Undo' }, SLOW))
    expect(moveJob).toHaveBeenLastCalledWith(1, 'undo-move', { version: 5 })
    expect(await screen.findByText('JC/0001: undone', undefined, SLOW)).toBeInTheDocument()
    expect(refresh).toHaveBeenCalled()
  })

  it('takes two quick taps as one', async () => {
    const user = userEvent.setup()
    render(<JobMoves job={cutting} canMove canMoveBack={false} />)
    await user.dblClick(screen.getByRole('button', { name: 'Done → QC' }))
    await screen.findByText('JC/0001: Cutting done', undefined, SLOW)
    expect(moveJob).toHaveBeenCalledTimes(1)
  })

  it('says so and reads the board again when the job has moved on', async () => {
    const user = userEvent.setup()
    moveJob.mockRejectedValue(new ApiError(409, { detail: 'stale' }))
    render(<JobMoves job={cutting} canMove canMoveBack={false} />)
    const refresh = vi.spyOn(client, 'invalidateQueries').mockClear()
    await user.click(screen.getByRole('button', { name: 'Done → QC' }))
    expect(await screen.findByText('JC/0001 has already moved')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('after a lost answer never says "not moved", and Try again repeats the same step, not the next one', async () => {
    const user = userEvent.setup()
    moveJob.mockRejectedValueOnce(new ApiError(0, { detail: 'offline' }))
    const { rerender } = render(<JobMoves job={cutting} canMove canMoveBack={false} />)
    await user.click(screen.getByRole('button', { name: 'Done → QC' }))
    expect(await screen.findByText('No answer for JC/0001')).toBeInTheDocument()
    expect(screen.queryByText(/not moved/)).not.toBeInTheDocument()

    // The server had saved it: the page now shows the next stage. Try again still sends the first step with its old version.
    rerender(<JobMoves job={job({ version: 5, status: 'InProduction', currentStage: 2, nextStage: null })} canMove canMoveBack={false} />)
    moveJob.mockRejectedValueOnce(new ApiError(409, { detail: 'stale' }))
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(moveJob).toHaveBeenLastCalledWith(1, 'finish-stage', { version: 4 })
    expect(await screen.findByText('JC/0001 has already moved')).toBeInTheDocument()
  })

  it('keeps the box for QC and Move back', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<JobMoves job={job({ status: 'QC', currentStage: 1, atQc: true, nextStage: 'Packing' })} canMove canMoveBack />)
    await user.click(screen.getByRole('button', { name: 'QC check' }))
    expect(screen.getByRole('dialog', { name: 'QC check: JC/0001' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    rerender(<JobMoves job={cutting} canMove canMoveBack />)
    await user.click(screen.getByRole('button', { name: 'Move back' }))
    expect(screen.getByRole('dialog', { name: 'Move JC/0001 back?' })).toBeInTheDocument()
    expect(moveJob).not.toHaveBeenCalled()
  })
})
