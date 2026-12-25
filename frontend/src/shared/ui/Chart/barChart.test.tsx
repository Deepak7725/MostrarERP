import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { axisSteps } from './axisSteps'
import { BarChart } from './BarChart'

it('puts round numbers on the axis, up to the biggest value (task H.6)', () => {
  expect(axisSteps(410_000)).toEqual([0, 200_000, 400_000, 600_000])
  expect(axisSteps(100)).toEqual([0, 25, 50, 75, 100])
  expect(axisSteps(3)).toEqual([0, 1, 2, 3])
  expect(axisSteps(0)).toEqual([0])
  for (const max of [0.7, 7, 99, 12_345, 9_999_999]) {
    const steps = axisSteps(max)
    expect(steps.length).toBeLessThanOrEqual(5)
    expect(steps.at(-1)).toBeGreaterThanOrEqual(max)
  }
})

it('has a name and every value for a screen reader, and bars as high as their value', () => {
  const { container } = render(<BarChart label="Sales by month" format={(v) => `₹${v}`} data={[{ label: 'Nov', value: 50 }, { label: 'Dec', value: 100 }, { label: 'Jan', value: -5 }]} />)
  const chart = screen.getByRole('figure', { name: 'Sales by month' })
  expect(within(chart).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Nov: ₹50', 'Dec: ₹100', 'Jan: ₹-5'])
  expect([...container.querySelectorAll<HTMLElement>('.bar')].map((b) => b.style.height)).toEqual(['50%', '100%', '0%'])
})
