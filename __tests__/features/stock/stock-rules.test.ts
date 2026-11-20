import { describe, expect, it } from 'vitest'
import { formatInTransit, formatStockUpdated, stockStatus } from '@/features/stock/utils/stock-status'
import { otherBranchesText, quoteItemStock } from '@/features/stock/utils/quote-stock'
import { availableInBranches, branchStockWarning, hasStockInBranches } from '@/features/stock/utils/branch-warning'
import { coverageLabel, coverageStatus, forecastDemand } from '@/features/stock/utils/stock-coverage'
import type { ProductStockRow, StockCell } from '@/features/stock/types'

const NOW = new Date('2026-10-23T12:00:00.000Z')
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000)

const cell = (filialId: string, disponivel: number | null, overrides: Partial<StockCell> = {}): StockCell => ({
  filialId,
  disponivel,
  reservado: null,
  emTransito: null,
  previsaoChegada: null,
  estoqueMinimo: null,
  atualizadoEm: disponivel === null ? null : NOW.toISOString(),
  situacao: disponivel === null ? 'sem_informacao' : disponivel <= 0 ? 'sem_estoque' : 'disponivel',
  desatualizado: false,
  ...overrides,
})

const FILIAIS = [
  { id: 'cvel', codigo: 'CVEL', nome: 'Cascavel' },
  { id: 'tol', codigo: 'TOL', nome: 'Toledo' },
  { id: 'pato', codigo: 'PATO', nome: 'Pato Branco' },
]

const row = (saldos: StockCell[]): ProductStockRow => ({ productId: 'p1', sku: '443664', nome: 'Pneu 295', categoria: 'Pneus', unidade: 'un', saldos })

describe('situação do estoque', () => {
  it('5 disponíveis com estoque mínimo 10 é Estoque baixo (critério 2)', () => {
    expect(stockStatus({ disponivel: 5, estoqueMinimo: 10, atualizadoEm: NOW }, NOW)).toEqual({ situacao: 'baixo', desatualizado: false })
  })

  it('acima do mínimo é Disponível; zero é Sem estoque; sem saldo da fonte é Sem informação', () => {
    expect(stockStatus({ disponivel: 11, estoqueMinimo: 10, atualizadoEm: NOW }, NOW).situacao).toBe('disponivel')
    expect(stockStatus({ disponivel: 10, estoqueMinimo: 10, atualizadoEm: NOW }, NOW).situacao).toBe('baixo')
    expect(stockStatus({ disponivel: 0, estoqueMinimo: 10, atualizadoEm: NOW }, NOW).situacao).toBe('sem_estoque')
    expect(stockStatus(null, NOW)).toEqual({ situacao: 'sem_informacao', desatualizado: false })
  })

  it('sem estoque mínimo informado não existe Estoque baixo', () => {
    expect(stockStatus({ disponivel: 1, estoqueMinimo: null, atualizadoEm: NOW }, NOW).situacao).toBe('disponivel')
  })

  it('atualizado há 30 horas vale como Desatualizado junto com a situação (critério 3); 24 horas ainda não', () => {
    expect(stockStatus({ disponivel: 5, estoqueMinimo: 2, atualizadoEm: hoursAgo(30) }, NOW)).toEqual({ situacao: 'disponivel', desatualizado: true })
    expect(stockStatus({ disponivel: 5, atualizadoEm: hoursAgo(24) }, NOW).desatualizado).toBe(false)
  })

  it('textos de atualização e de chegada', () => {
    expect(formatStockUpdated(new Date(2026, 9, 22, 14, 5))).toBe('Atualizado em 22/10/2026 14:05')
    expect(formatInTransit(20, '2026-11-05')).toBe('+20 chegando em 05/11')
    expect(formatInTransit(3, null)).toBe('+3 em trânsito')
    expect(formatInTransit(0, '2026-11-05')).toBeNull()
  })
})

describe('estoque na cotação', () => {
  it('20 unidades com 12 disponíveis na filial do cliente: Insuficiente, com as outras filiais (critério 4)', () => {
    const stock = quoteItemStock(20, row([cell('cvel', 12), cell('tol', 30), cell('pato', 0)]), FILIAIS, 'cvel')
    expect(stock.flag).toBe('insuficiente')
    expect(stock.cell?.disponivel).toBe(12)
    expect(stock.outrasFiliais).toBe('Disponível em outras filiais: Toledo (30)')
  })

  it('disponível zero é Sem estoque; quantidade coberta não ganha selo', () => {
    expect(quoteItemStock(1, row([cell('cvel', 0), cell('tol', 4)]), FILIAIS, 'cvel').flag).toBe('sem_estoque')
    expect(quoteItemStock(12, row([cell('cvel', 12)]), FILIAIS, 'cvel')).toMatchObject({ flag: null, outrasFiliais: null })
  })

  it('cliente sem filial ou sem saldo informado: nenhum aviso', () => {
    expect(quoteItemStock(5, row([cell('cvel', 0)]), FILIAIS, null)).toEqual({ cell: null, flag: null, outrasFiliais: null })
    expect(quoteItemStock(5, row([cell('cvel', null)]), FILIAIS, 'cvel').flag).toBeNull()
  })

  it('nenhuma outra filial com saldo: sem o texto das outras filiais', () => {
    expect(otherBranchesText(row([cell('cvel', 0), cell('tol', 0)]), FILIAIS, 'cvel')).toBeNull()
  })
})

describe('estoque nas filiais escolhidas (ofertas e campanhas)', () => {
  const product = row([cell('cvel', 0), cell('tol', 3, { situacao: 'baixo' }), cell('pato', 8)])

  it('avisa em quantas das filiais escolhidas o produto está sem estoque', () => {
    expect(branchStockWarning(product, null)).toEqual({ selo: 'sem_estoque', mensagem: 'Pneu 295 está sem estoque em 1 das filiais escolhidas.' })
  })

  it('só com estoque baixo: selo sem o aviso; filial sem estoque fora da escolha não conta', () => {
    expect(branchStockWarning(product, ['tol', 'pato'])).toEqual({ selo: 'baixo', mensagem: null })
    expect(branchStockWarning(product, ['pato'])).toBeNull()
  })

  it('"Com estoque" e o disponível somado olham só as filiais escolhidas', () => {
    expect(hasStockInBranches(product, ['cvel'])).toBe(false)
    expect(hasStockInBranches(product, ['cvel', 'pato'])).toBe(true)
    expect(availableInBranches(product, null)).toBe(11)
    expect(availableInBranches(undefined, null)).toBe(0)
  })
})

describe('cobertura da campanha (regra pronta para o histórico de compras)', () => {
  it('demanda 500 para 300 disponíveis: Cobre parcialmente (60%) (critério 6)', () => {
    const demanda = forecastDemand(2500, 20)
    expect(demanda).toBe(500)
    expect(coverageLabel(coverageStatus(300, demanda))).toBe('Cobre parcialmente (60%)')
  })

  it('sem meta considera todo o público; sem histórico não prevê', () => {
    expect(forecastDemand(2500, null)).toBe(2500)
    expect(coverageLabel(coverageStatus(10, forecastDemand(null, 20)))).toBe('Sem histórico para prever')
    expect(coverageLabel(coverageStatus(600, 500))).toBe('Cobre')
    expect(coverageLabel(coverageStatus(0, 500))).toBe('Não cobre')
  })
})
