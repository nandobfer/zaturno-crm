/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { ProductStockRow, StockCell } from '@/features/stock/types'

const mocks = vi.hoisted(() => ({
  access: { enabled: true, isLoading: false, fonte: { nome: 'Planilha', conector: 'planilha' } } as { enabled: boolean; isLoading: boolean; fonte: unknown },
  rows: [] as ProductStockRow[],
  goalTypes: [] as Array<{ id: string; metrica: string | null }>,
  demand: { data: undefined, isLoading: false, isError: false, refetch: () => undefined } as { data: unknown; isLoading: boolean; isError: boolean; refetch: () => void },
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/stock/hooks/useStock', () => ({
  useStockAccess: () => mocks.access,
  useStockLookup: () => ({ data: { ativo: mocks.access.enabled, filiais: [], clienteFilialId: null, items: mocks.rows }, isLoading: false }),
}))
vi.mock('@/features/stock/hooks/useStockRealtime', () => ({ useStockRealtime: () => undefined }))
vi.mock('@/features/offers/hooks/useOffers', () => ({ useOffer: () => ({ data: undefined, isLoading: false }) }))
vi.mock('@/features/goal-types/hooks/useGoalTypes', () => ({ useGoalTypes: () => ({ data: mocks.goalTypes }) }))
vi.mock('@/features/stock/hooks/useStockDemand', () => ({ useStockDemand: () => mocks.demand }))
vi.mock('@/components/motion/AnimatedNumber', () => ({ AnimatedNumber: ({ value }: { value: number }) => <span>{String(value)}</span> }))

import { StockStatusBadge } from '@/features/stock/components/StockStatusBadge'
import { QuoteItemStockInfo } from '@/features/stock/components/QuoteItemStockInfo'
import { CampaignStockCoverage } from '@/features/stock/components/CampaignStockCoverage'
import { StockUpdatedDot } from '@/features/stock/components/StockUpdatedDot'
import { StockMatrixCell } from '@/features/stock/components/StockMatrixTable'

const cell = (filialId: string, disponivel: number, situacao: StockCell['situacao']): StockCell => ({
  filialId,
  disponivel,
  reservado: null,
  emTransito: null,
  previsaoChegada: null,
  estoqueMinimo: null,
  atualizadoEm: '2026-10-23T12:00:00.000Z',
  situacao,
  desatualizado: false,
})

beforeEach(() => {
  mocks.access = { enabled: true, isLoading: false, fonte: { nome: 'Planilha', conector: 'planilha' } }
  mocks.rows = [{ productId: 'p1', sku: '443664', nome: 'Pneu 295', categoria: 'Pneus', unidade: 'un', saldos: [cell('cvel', 0, 'sem_estoque'), cell('tol', 30, 'disponivel')] }]
  mocks.goalTypes = [{ id: 'g-conv', metrica: 'conversao' }]
  mocks.demand = { data: { disponivel: true, motivo: null, produtos: [{ productId: 'p1', total12m: 20 }] }, isLoading: false, isError: false, refetch: () => undefined }
})

const values = (metas: Array<{ goalTypeId: string; valor: number }> = []) => ({ oferta: { modo: 'produtos', productIds: ['p1'] }, offerId: null, segmento: { filiais: 'todas', filtros: {} }, metas }) as never
afterEach(cleanup)

describe('selos e avisos de estoque', () => {
  it('a situação vem com "Desatualizado" ao lado quando passou de 24 horas', () => {
    render(<StockStatusBadge situacao="baixo" desatualizado />)
    expect(screen.getByText('Estoque baixo')).toBeTruthy()
    expect(screen.getByText('Desatualizado')).toBeTruthy()
  })

  it('item da cotação: disponível na filial, Insuficiente e as outras filiais (critério 4)', () => {
    render(<QuoteItemStockInfo stock={{ cell: cell('cvel', 12, 'disponivel'), flag: 'insuficiente', outrasFiliais: 'Disponível em outras filiais: Toledo (30)' }} />)
    expect(screen.getByText('Disponível na filial: 12')).toBeTruthy()
    expect(screen.getByText('Insuficiente')).toBeTruthy()
    expect(screen.getByText('Disponível em outras filiais: Toledo (30)')).toBeTruthy()
    // Regressão #153: "Atualizado em" sempre ao lado do saldo, também na cotação.
    expect(screen.getByTestId('quote-item-stock').textContent).toMatch(/Atualizado em 23\/10\/2026/)
  })

  it('regressão #153: bolinha do "Atualizado em" (verde; âmbar quando desatualizado) com o texto completo e o "chegando"', () => {
    render(<StockUpdatedDot cell={{ ...cell('cvel', 5, 'disponivel'), emTransito: 4, previsaoChegada: '2026-10-30' }} />)
    const dot = screen.getByTestId('stock-updated-dot')
    expect(dot.getAttribute('data-stale')).toBe('false')
    expect(dot.textContent).toMatch(/^Atualizado em 23\/10\/2026 \d{2}:\d{2} · \+4 chegando em 30\/10$/)
    cleanup()
    render(<StockUpdatedDot cell={{ ...cell('cvel', 5, 'disponivel'), desatualizado: true }} />)
    expect(screen.getByTestId('stock-updated-dot').getAttribute('data-stale')).toBe('true')
    cleanup()
    const { container } = render(<StockUpdatedDot cell={{ ...cell('cvel', 5, 'disponivel'), atualizadoEm: null }} />)
    expect(screen.queryByTestId('stock-updated-dot')).toBeNull()
    expect(container.textContent).toBe('A fonte não trouxe o produto nesta filial')
  })

  it('regressão #153: na tela Estoque a data aparece na célula (não só no title ao passar o mouse)', () => {
    const { container } = render(<StockMatrixCell cell={cell('cvel', 12, 'disponivel')} />)
    expect(container.querySelector('[title]')).toBeNull()
    expect(screen.getByTestId('stock-updated-dot').textContent).toMatch(/Atualizado em 23\/10\/2026/)
  })

  it('cobertura da campanha sem meta: disponível somado nas filiais, demanda = todo o público e Cobre, com o aviso', () => {
    render(<CampaignStockCoverage values={values()} />)
    expect(screen.getByText('Cobertura do estoque')).toBeTruthy()
    expect(screen.getByText('30')).toBeTruthy()
    expect(screen.getByText('Sem estoque')).toBeTruthy()
    expect(screen.getByText('Sem meta de conversão: considerando todo o público.')).toBeTruthy()
    expect(screen.getByTestId('demanda-p1').textContent).toBe('20')
    expect(screen.getByTestId('cobertura-p1').textContent).toBe('Cobre')
    expect(screen.queryByText('Em desenvolvimento')).toBeNull()
  })

  it('com meta de conversão: demanda = total × meta e Cobre parcialmente com o percentual (nunca bloqueia)', () => {
    mocks.demand = { ...mocks.demand, data: { disponivel: true, motivo: null, produtos: [{ productId: 'p1', total12m: 100 }] } }
    render(<CampaignStockCoverage values={values([{ goalTypeId: 'g-conv', valor: 50 }])} />)
    expect(screen.getByText('Meta de conversão: 50%')).toBeTruthy()
    expect(screen.getByTestId('demanda-p1').textContent).toBe('50')
    expect(screen.getByTestId('cobertura-p1').textContent).toBe('Cobre parcialmente (60%)')
  })

  it('produto sem histórico: "Sem histórico para prever"', () => {
    mocks.demand = { ...mocks.demand, data: { disponivel: true, motivo: null, produtos: [{ productId: 'p1', total12m: null }] } }
    render(<CampaignStockCoverage values={values()} />)
    expect(screen.getByTestId('cobertura-p1').textContent).toBe('Sem histórico para prever')
  })

  it('histórico de compras sem fonte: demanda e cobertura indisponíveis com o motivo, sem dados simulados', () => {
    mocks.demand = { ...mocks.demand, data: { disponivel: false, motivo: 'Configure o histórico de compras em Fontes de dados.', produtos: [{ productId: 'p1', total12m: null }] } }
    render(<CampaignStockCoverage values={values()} />)
    expect(screen.getByText(/Demanda prevista e cobertura indisponíveis: Configure o histórico de compras em Fontes de dados\./)).toBeTruthy()
    expect(screen.getByTestId('demanda-p1').textContent).toBe('—')
    expect(screen.getByTestId('cobertura-p1').textContent).toBe('—')
  })

  it('sem "Ver estoque" ou sem fonte de estoque: a cobertura não aparece', () => {
    mocks.access = { enabled: false, isLoading: false, fonte: null }
    const { container } = render(<CampaignStockCoverage values={{ oferta: { modo: 'produtos', productIds: ['p1'] }, offerId: null, segmento: { filiais: 'todas', filtros: {} }, metas: [] } as never} />)
    expect(container.innerHTML).toBe('')
  })
})
