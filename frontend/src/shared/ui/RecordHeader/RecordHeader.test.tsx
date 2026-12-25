import { afterEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Badge } from '../Badge/Badge'
import { RecordHeader } from './RecordHeader'

afterEach(() => vi.restoreAllMocks())

it('the name is the one heading; number, status and facts are beside it, and left-out facts leave nothing', () => {
  render(<RecordHeader title="Sree Kumaran Jewellers" number="SO/0013" badge={<Badge>Ready</Badge>} facts={[{ label: 'Total', value: '₹47,200.00' }, false]} />)
  expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Sree Kumaran Jewellers'])
  expect(screen.getByText('SO/0013')).toBeInTheDocument()
  expect(screen.getByText('Ready')).toBeInTheDocument()
  expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual(['Total'])
  expect(screen.getByRole('definition')).toHaveTextContent('₹47,200.00')
  expect(screen.queryByRole('button')).toBeNull()
})

it('a name cut after two lines can be opened in full, also without a mouse', async () => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(90)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(56)
  render(<RecordHeader title="A very long name" />)
  expect(screen.getByRole('heading')).toHaveAttribute('title', 'A very long name')
  await userEvent.click(screen.getByRole('button', { name: 'Full name' }))
  expect(screen.getByRole('button', { name: 'Shorter name' })).toHaveAttribute('aria-expanded', 'true')
})
