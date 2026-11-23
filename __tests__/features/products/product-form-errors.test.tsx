/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'

const mocks = vi.hoisted(() => ({ replace: vi.fn(), save: vi.fn(), toastError: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/stock/hooks/useStock', () => ({ useStockAccess: () => ({ enabled: false, isLoading: false, fonte: null }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: mocks.toastError } }))
vi.mock('next/navigation', async () => ({ ...(await import('../../helpers/tab-route')).nextNavigationMock(), useRouter: () => ({ push: vi.fn(), replace: mocks.replace }), useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/products/hooks/useProducts', () => ({
  useSaveProduct: () => ({ mutateAsync: mocks.save, isPending: false }),
  useProductImage: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('@/features/products/components/prices/ProductPricesTab', () => ({ ProductPricesTab: () => null }))
vi.mock('@/features/products/components/offers/ProductOffersTab', () => ({ ProductOffersTab: () => null }))
vi.mock('@/features/products/components/ProductDeleteDialog', () => ({ ProductDeleteDialog: () => null }))
vi.mock('@/features/products/components/form/ProductSummaryCard', () => ({ ProductSummaryCard: () => null }))
vi.mock('@/features/products/components/form/ProductImageField', () => ({ ProductImageField: () => null }))

import { ProductForm } from '@/features/products/components/form/ProductForm'

const MESSAGE = 'Já existe um produto com o SKU QA-0001'

function skuTaken() {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('falha', '409', config, null, {
    status: 409, statusText: '', headers: {}, config,
    data: { success: false, error: MESSAGE, code: 'SKU_TAKEN', details: { fieldErrors: [{ field: 'sku', reason: MESSAGE }] } },
  })
}

beforeEach(() => vi.clearAllMocks())
afterEach(() => cleanup())

function fill() {
  fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Pneu 295/80' } })
  fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'Pneus' } })
  fireEvent.change(screen.getByLabelText('SKU'), { target: { value: 'qa-0001' } })
  fireEvent.change(screen.getByLabelText('Unidade'), { target: { value: 'un' } })
  fireEvent.change(screen.getByLabelText(/Preço à vista/), { target: { value: '150000' } })
}

describe('erros do produto no campo (#76)', () => {
  it('SKU duplicado aparece abaixo do campo SKU, com o foco nele (BUG-24)', async () => {
    mocks.save.mockRejectedValue(skuTaken())
    render(<ProductForm product={null} defs={[]} />)
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    const sku = screen.getByLabelText('SKU')
    await waitFor(() => expect(mocks.save).toHaveBeenCalled())
    expect(await screen.findByText(MESSAGE)).toBeTruthy()
    expect(sku.getAttribute('aria-invalid')).toBe('true')
    await waitFor(() => expect(document.activeElement).toBe(sku))
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('corrigir o SKU tira o erro na hora', async () => {
    mocks.save.mockRejectedValue(skuTaken())
    render(<ProductForm product={null} defs={[]} />)
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText(MESSAGE)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('SKU'), { target: { value: 'QA-0002' } })
    await waitFor(() => expect(screen.queryByText(MESSAGE)).toBeNull())
  })

  it('salvar com campos vazios marca o primeiro campo e leva o foco a ele', async () => {
    render(<ProductForm product={null} defs={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    const nome = screen.getByLabelText('Nome')
    await waitFor(() => expect(nome.getAttribute('aria-invalid')).toBe('true'))
    await waitFor(() => expect(document.activeElement).toBe(nome))
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('erro no formulário marca a aba Geral com o ponto vermelho ("Com erro" para o leitor de tela)', async () => {
    render(<ProductForm product={null} defs={[]} />)
    const geral = screen.getByRole('tab', { name: /Geral/ })
    expect(geral.hasAttribute('data-invalid-tab')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(geral.getAttribute('data-invalid-tab')).toBe('true'))
    expect(geral.getAttribute('aria-describedby')).toBeTruthy()
  })
})
