import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChoiceChips } from '../../shared/ui'
import { callLink, daysBetween, groupFollowUps, whatsAppLink, type FollowUpItem } from './followUpsApi'

const item = (id: number, date: string): FollowUpItem => ({
  id, number: `LD/000${id}`, businessName: `Shop ${id}`, contactName: 'Mr Raju', mobile: '9847012345', city: null,
  assignedTo: null, status: 'New', nextFollowUpDate: date, version: 1, lastActivity: null,
})

describe('My follow-ups (task 1.3)', () => {
  it('groups by date: before today is overdue, today, later is upcoming', () => {
    const groups = groupFollowUps([item(1, '2026-11-17'), item(2, '2026-11-20'), item(3, '2026-11-20'), item(4, '2026-11-27')], '2026-11-20')
    expect(groups.overdue.map((i) => i.id)).toEqual([1])
    expect(groups.today.map((i) => i.id)).toEqual([2, 3])
    expect(groups.upcoming.map((i) => i.id)).toEqual([4])
  })

  it('counts days late and builds the call and WhatsApp links', () => {
    expect(daysBetween('2026-11-17', '2026-11-20')).toBe(3)
    expect(daysBetween('2026-11-20', '2026-11-20')).toBe(0)
    expect(daysBetween('2026-10-31', '2026-11-01')).toBe(1)
    expect(callLink('9847012345')).toBe('tel:+919847012345')
    expect(whatsAppLink('9847012345')).toBe('https://wa.me/919847012345')
  })
})

describe('Choice chips', () => {
  it('picks one option with a tap', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const options = [{ value: 'Call', label: 'Call' }, { value: 'Visit', label: 'Visit' }]
    render(<ChoiceChips aria-label="How" options={options} value="Call" onChange={onChange} />)
    expect(screen.getByRole('radiogroup', { name: 'How' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Call' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Visit' }))
    expect(onChange).toHaveBeenCalledWith('Visit')
  })
})
