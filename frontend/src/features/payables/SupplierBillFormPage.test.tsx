import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { SupplierBillFormPage } from './SupplierBillFormPage'

const api = vi.hoisted(() => ({ getBillFromReceipt: vi.fn(), createBill: vi.fn() }))
vi.mock('./payablesApi', async (real) => ({
  ...(await real<typeof import('./payablesApi')>()), ...api,
  getBillOptions: async () => ({ suppliers: [{ id: 3, name: 'Velvet House', isActive: true, paymentTermsDays: 30 }], gstPercents: [18], receipts: [] }),
}))

it('saving a bill made from a goods receipt does not read the receipt again: it can no longer be billed', async () => {
  api.getBillFromReceipt.mockResolvedValue({
    goodsReceiptId: 9, number: 'GRN/9', supplierId: 3, supplier: 'Velvet House', supplierInvoiceNo: 'VH-1', supplierInvoiceDate: '2026-12-20',
    lines: [{ description: 'Velvet', hsnCode: null, quantity: 2, rate: 100, gstPercent: 18 }],
  })
  api.createBill.mockResolvedValue({ id: 5, billNo: 'VH-1' })
  const router = createMemoryRouter([{ path: '/supplier-bills/new', element: <SupplierBillFormPage /> }, { path: '*', element: <p>Bill page</p> }], { initialEntries: ['/supplier-bills/new?grn=9'] })
  render(<QueryClientProvider client={new QueryClient()}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  const save = await screen.findByRole('button', { name: /^Save/ })
  expect(screen.getByText('No changes yet')).toBeInTheDocument() // nothing typed, and it can be saved as it is
  await userEvent.click(save)
  expect(await screen.findByText('Bill page')).toBeInTheDocument()
  expect(api.createBill).toHaveBeenCalledTimes(1)
  expect(api.getBillFromReceipt).toHaveBeenCalledTimes(1)
})
