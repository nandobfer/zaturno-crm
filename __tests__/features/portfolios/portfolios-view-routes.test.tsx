/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import { RoutedTab, tabRouter } from '../../helpers/tab-route'

const mocks = vi.hoisted(() => ({ perms: new Set<string>() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ isLoading: false, can: (key: string) => mocks.perms.has(key), canAny: (keys: readonly string[]) => keys.some((key) => mocks.perms.has(key)) }),
}))
vi.mock('@/features/portfolios/hooks/usePortfolios', () => ({ usePending: () => ({ data: { pedidos: [{}], pertoDoBolsaoTotal: 2 } }), usePortfoliosRealtime: vi.fn() }))
vi.mock('@/features/clients/hooks/useClientBolsao', () => ({ DEFAULT_CLIENT_BOLSAO_FILTERS: {}, useClientBolsao: () => ({ data: { pages: [{ total: 7 }] } }) }))
vi.mock('@/features/portfolios/components/clients/PortfolioClientsTab', () => ({ PortfolioClientsTab: () => <p>Aba Clientes</p> }))
vi.mock('@/features/portfolios/components/coverages/CoveragesTab', () => ({ CoveragesTab: () => <p>Aba Coberturas</p> }))
vi.mock('@/features/portfolios/components/pending/PendingTab', async (importOriginal) => ({ ...(await importOriginal<object>()), PendingTab: () => <p>Aba Pendências</p> }))
vi.mock('@/features/portfolio/components/bolsao/BolsaoTab', () => ({ BolsaoTab: () => <p>Aba Bolsão</p> }))

import { PortfoliosView } from '@/features/portfolios/components/PortfoliosView'
import { fulfillHref } from '@/features/portfolios/components/pending/PendingTab'

const BASE = '/acme/carteiras'
const renderView = () => render(<RoutedTab base={BASE}>{(aba) => <PortfoliosView aba={aba} />}</RoutedTab>)

beforeEach(() => {
  mocks.perms = new Set(['portfolios.view', 'conversations.bolsao'])
  tabRouter.reset(BASE)
})
afterEach(cleanup)

describe('Carteiras — cada aba no caminho (ZC-27)', () => {
  it('a base abre Clientes; trocar de aba navega e mostra a aba', () => {
    renderView()
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/clientes`, { scroll: false })
    expect(screen.getByText('Aba Clientes')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Pendências/ }))
    expect(tabRouter.path).toBe(`${BASE}/pendencias`)
    expect(screen.getByText('Aba Pendências')).toBeTruthy()
  })

  it('endereço antigo ?aba=bolsao vai para /bolsao com os filtros; sem "Ver o Bolsão" cai em Clientes', () => {
    tabRouter.reset(`${BASE}?aba=bolsao&pedido=p1`)
    renderView()
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/bolsao?pedido=p1`, { scroll: false })
    expect(screen.getByText('Aba Bolsão')).toBeTruthy()
    cleanup()
    mocks.perms = new Set(['portfolios.view'])
    tabRouter.reset(`${BASE}/bolsao`)
    renderView()
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/clientes`, { scroll: false })
    expect(screen.queryByRole('tab', { name: /Bolsão/ })).toBeNull()
  })

  it('atender "Pedir mais clientes" abre o Bolsão pelo caminho, com o pedido e os filtros', () => {
    expect(fulfillHref('acme', { id: 'p1', filialIds: ['f1', 'f2'], cidades: ['Toledo'] })).toBe('/acme/carteiras/bolsao?pedido=p1&filial_bolsao=f1%2Cf2&cidade=Toledo')
  })
})
