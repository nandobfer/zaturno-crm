/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/products/hooks/useProducts', () => ({ useProductOptions: () => ({ data: [{ id: 'p1', nome: 'Pneu aro 22' }] }) }))
vi.mock('@/features/offers/components/form/ProductPicker', () => ({
  ProductPicker: ({ disabled }: { disabled?: boolean }) => <button type="button" disabled={disabled}>Escolher produto</button>,
}))

import { ProductsBoughtFilter } from '@/features/campaigns/components/wizard/ProductsBoughtFilter'

afterEach(cleanup)

const VALUE = { productIds: ['p1'], meses: 6 }

describe('"Comprou o produto"', () => {
  it('lê as compras guardadas pela conversão: escolher produto e meses', () => {
    const onChange = vi.fn()
    render(<ProductsBoughtFilter value={VALUE} onChange={onChange} />)
    expect(screen.getByText('Pneu aro 22')).toBeTruthy()
    expect(screen.getByText(/Pelo histórico de compras guardado no CRM/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Nos últimos/), { target: { value: '12' } })
    expect(onChange).toHaveBeenCalledWith({ productIds: ['p1'], meses: 12 })
  })
})
