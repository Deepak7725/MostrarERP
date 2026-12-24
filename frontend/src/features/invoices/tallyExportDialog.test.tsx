import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TallyExportDialog } from './TallyExportDialog'

const rights = vi.hoisted(() => ({ hidden: [] as string[] }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: (screen: string) => !rights.hidden.includes(screen) }))

describe('Export for Tally without every View right (task F.46)', () => {
  beforeEach(() => { rights.hidden = [] })

  it('says what is missing in the file', () => {
    rights.hidden = ['billing.receipt', 'billing.creditnote']
    render(<TallyExportDialog onClose={() => {}} />)
    expect(screen.getByText('Receipts and credit notes are not in this file: you do not have access to them.')).toBeInTheDocument()
  })

  it('says nothing when everything is in it', () => {
    render(<TallyExportDialog onClose={() => {}} />)
    expect(screen.queryByText(/not in this file/)).not.toBeInTheDocument()
  })
})
