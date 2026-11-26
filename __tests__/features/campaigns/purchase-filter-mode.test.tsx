/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/campaigns/components/wizard/purchase/ProductPurchaseRules', () => ({ ProductPurchaseRules: () => <p>Compra de produtos</p> }))
vi.mock('@/features/campaigns/components/wizard/ProductsBoughtFilter', () => ({
  ProductsBoughtFilter: ({ indisponivel }: { indisponivel?: string | null }) => <p>{indisponivel ? `Comprou o produto (${indisponivel})` : 'Comprou o produto'}</p>,
}))

import { PurchaseFilters } from '@/features/campaigns/components/wizard/PurchaseFilters'
import { purchaseFilterKinds } from '@/features/campaigns/utils/purchase-filter-mode'

afterEach(cleanup)

const RULE = { tipo: 'comprou' as const, produtos: { atalho: 'campanha' as const }, periodoMeses: 12 as const }
const BOUGHT = { productIds: ['64b00000000000000000e001'], meses: 6 }

describe('qual filtro de compra o segmento mostra', () => {
  it('histórico configurado → "Compra de produtos"; sem histórico → "Comprou o produto" do Classificador', () => {
    expect(purchaseFilterKinds(true, {})).toEqual(['compraProdutos'])
    expect(purchaseFilterKinds(false, {})).toEqual(['produtosComprados'])
  })

  it('filtro já gravado continua visível mesmo depois que a empresa muda a fonte', () => {
    expect(purchaseFilterKinds(true, { produtosComprados: BOUGHT })).toEqual(['compraProdutos', 'produtosComprados'])
    expect(purchaseFilterKinds(false, { compraProdutos: [RULE] })).toEqual(['compraProdutos', 'produtosComprados'])
  })
})

describe('filtros de compra do segmento na tela', () => {
  const renderFilters = (configurada: boolean, value = {}) =>
    render(<PurchaseFilters value={value} onChange={vi.fn()} riskBand={false} historicoCompras={{ disponivel: configurada, configurada, motivo: configurada ? null : 'Configure o histórico de compras em Fontes de dados.' }} />)

  it('histórico configurado: só "Compra de produtos"', () => {
    renderFilters(true)
    expect(screen.getByText('Compra de produtos')).toBeTruthy()
    expect(screen.queryByText(/Comprou o produto/)).toBeNull()
  })

  it('sem histórico: "Comprou o produto" do Classificador', () => {
    renderFilters(false)
    expect(screen.getByText('Comprou o produto')).toBeTruthy()
    expect(screen.queryByText('Compra de produtos')).toBeNull()
  })



  it('campanha gravada com "Comprou o produto" mostra os dois depois de configurar o histórico', () => {
    renderFilters(true, { produtosComprados: BOUGHT })
    expect(screen.getByText('Compra de produtos')).toBeTruthy()
    expect(screen.getByText('Comprou o produto')).toBeTruthy()
  })
})
