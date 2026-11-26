/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ options: vi.fn(), clients: vi.fn(), filters: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyBranches: () => ({ data: [] }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => false, canAny: () => false, isLoading: false }) }))
vi.mock('@/features/products/hooks/useProducts', () => ({ useProductOptions: (...args: unknown[]) => mocks.options(...args) }))
vi.mock('@/features/portfolio/components/ClientActionsMenu', () => ({ ClientActionsMenu: () => null }))
vi.mock('@/features/portfolios/hooks/usePortfolios', () => ({
  portfoliosClientsParams: () => ({}),
  usePortfoliosClients: () => mocks.clients(),
  usePortfolioSellers: () => ({ data: [] }),
}))
vi.mock('@/features/portfolios/hooks/usePortfolioMutations', () => ({ useTransferClients: () => ({ mutate: vi.fn(), isPending: false, progress: null }) }))
vi.mock('@/features/portfolios/hooks/usePortfoliosUrlState', () => ({ usePortfoliosFilters: () => mocks.filters() }))
vi.mock('@/features/portfolios/components/clients/TransferDialog', () => ({ TransferDialog: () => null }))
vi.mock('@/components/crm/infinite-row-list', () => ({
  InfiniteRowList: ({ items, renderRow, getKey }: { items: unknown[]; renderRow: (item: unknown) => React.ReactNode; getKey: (item: unknown) => string }) =>
    React.createElement('div', null, items.map((item) => React.createElement('div', { key: getKey(item) }, renderRow(item)))),
}))

import { PortfolioClientsList } from '@/features/portfolios/components/clients/PortfolioClientsList'
import { PortfolioClientsTab } from '@/features/portfolios/components/clients/PortfolioClientsTab'
import { ProductPurchaseFilter } from '@/features/portfolios/components/clients/ProductPurchaseFilter'
import type { PortfoliosClientItemDto } from '@/features/portfolios/types'

const item = (over: Partial<PortfoliosClientItemDto> = {}): PortfoliosClientItemDto => ({
  id: 'c1',
  razaoSocial: 'RODOCUNHA TRANSPORTES LTDA',
  nomeFantasia: null,
  cidade: 'Uberlândia',
  uf: 'MG',
  filialId: null,
  filialNome: null,
  vendedorId: 'u1',
  vendedorNome: 'Aniangelis Mendes',
  situacaoCompra: { status: 'ativo', filial: null, ativoMeses: 6, inativoMeses: 12 },
  ultimaCompraEm: '2026-11-05T03:00:00.000Z',
  cobertura: null,
  voltaAoBolsaoEm: null,
  semVendaVoltaEm: null,
  ...over,
})

const FILTERS = { busca: '', vendedor: [], filial: [], cidade: [], compras: [], alerta: [], produtos: ['p1'], meses: '12' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.options.mockReturnValue({ data: [{ id: 'p1', nome: 'PNEU 295/80 R22.5', sku: '872295', ativo: true, imagemUrl: null }], isLoading: false, isFetching: false })
  mocks.filters.mockReturnValue({ filters: FILTERS, setFilters: vi.fn(), reset: vi.fn() })
})
afterEach(cleanup)

describe('tela Carteiras: "Comprou o produto"', () => {
  it('com o filtro, a última coluna mostra o produto e o dia (dd/mm/aaaa); sem o dia, o mês (mm/aaaa); sem compra, "—"', () => {
    render(
      <PortfolioClientsList
        items={[
          item({ compraProduto: { produto: 'PNEU 295/80 R22.5', em: '2026-10-23T00:00:00.000Z', mes: '2026-10' } }),
          item({ id: 'c2', razaoSocial: 'ALFA FRETES', compraProduto: { produto: 'PNEU 295/80 R22.5', em: null, mes: '2026-09' } }),
          item({ id: 'c3', razaoSocial: 'BETA CARGAS', compraProduto: null }),
        ]}
        hasMore={false}
        isFetchingMore={false}
        onLoadMore={vi.fn()}
        onOpenProfile={vi.fn()}
        productPurchase
      />,
    )
    expect(screen.getByText('Compra do produto')).toBeTruthy()
    expect(screen.getByText('23/10/2026')).toBeTruthy()
    expect(screen.getByText('09/2026')).toBeTruthy()
    expect(screen.getByText('—')).toBeTruthy()
  })

  it('sem o filtro, a coluna continua "Última compra"', () => {
    render(<PortfolioClientsList items={[item()]} hasMore={false} isFetchingMore={false} onLoadMore={vi.fn()} onOpenProfile={vi.fn()} />)
    expect(screen.getByText('Última compra')).toBeTruthy()
    expect(screen.queryByText('Compra do produto')).toBeNull()
  })

  it('o período aparece depois do primeiro produto; histórico fora do ar desliga o filtro com o motivo', () => {
    const { rerender } = render(<ProductPurchaseFilter produtos={[]} meses="12" onChange={vi.fn()} disabledReason={null} />)
    expect(screen.getByText('Comprou o produto')).toBeTruthy()
    expect(screen.queryByLabelText('Período do filtro Comprou o produto')).toBeNull()

    rerender(<ProductPurchaseFilter produtos={['p1']} meses="12" onChange={vi.fn()} disabledReason={null} />)
    expect(screen.getByLabelText('Período do filtro Comprou o produto')).toBeTruthy()

    rerender(<ProductPurchaseFilter produtos={[]} meses="12" onChange={vi.fn()} disabledReason="Configure o histórico de compras em Fontes de dados." />)
    expect(screen.getByText('Configure o histórico de compras em Fontes de dados.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Adicionar produto/ }).hasAttribute('disabled')).toBe(true)
  })

  it('sem resultado com o filtro de produto, o vazio diz que ninguém comprou no período', () => {
    mocks.clients.mockReturnValue({
      data: { pages: [{ items: [], total: 0, nextOffset: null, cidades: [], faixaEmRisco: true, devolucaoAtiva: false, podeVerBolsao: false, historicoCompras: { disponivel: true, motivo: null } }] },
      isLoading: false,
      isError: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    })
    render(<PortfolioClientsTab />)
    expect(screen.getByText('Nenhum cliente comprou esses produtos no período.')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Limpar filtros' }).length).toBeGreaterThan(0)
  })
})
