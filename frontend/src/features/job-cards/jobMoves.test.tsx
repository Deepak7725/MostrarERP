import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { JobMoves, type MoveTarget } from './JobMoves'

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
    const { container, rerender } = render(<JobMoves job={job({ onHold: true })} canMove canMoveBack />)
    expect(container).toBeEmptyDOMElement()
    rerender(<JobMoves job={job({ status: 'InProduction', currentStage: 0 })} canMove={false} canMoveBack={false} />)
    expect(container).toBeEmptyDOMElement()
  })
})
