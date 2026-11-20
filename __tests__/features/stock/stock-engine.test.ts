import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  products: [] as Array<Record<string, unknown>>,
  branches: [] as Array<Record<string, unknown>>,
  balances: [] as Array<Record<string, unknown>>,
  bulkWrite: vi.fn(async (ops: unknown[]) => ({ upsertedCount: ops.length })),
  recordAudit: vi.fn(),
  publish: vi.fn(async () => undefined),
  markSync: vi.fn(),
  markFailure: vi.fn(),
  deleteMany: vi.fn(async (...args: unknown[]) => ({ deletedCount: args.length ? 2 : 0 })),
  source: null as null | { id: string; nome: string; conector: string },
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: mocks.publish }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(() => mocks.products) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => mocks.branches) } }))
vi.mock('@/lib/db/models/StockBalance', () => ({ StockBalance: { find: () => chain(() => mocks.balances), bulkWrite: mocks.bulkWrite, deleteMany: mocks.deleteMany } }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ markSyncSuccess: mocks.markSync, markSyncFailure: mocks.markFailure, getEntitySource: vi.fn(async () => mocks.source) }))

import { applyExternalStock } from '@/features/stock/engine/stock'
import { importStock, validateStockImport } from '@/features/stock/services/stock-import-service'
import { companyCtx, IDS } from '../../helpers/auth'

const PRODUCT = '64b000000000000000000001'
const BRANCH = '64b0000000000000000000b1'
const ctx = companyCtx(['admin'])
const NOW = new Date('2026-10-23T12:00:00.000Z')

type Op = { updateOne: { filter: Record<string, unknown>; update: { $set: Record<string, unknown>; $setOnInsert: Record<string, unknown> } } }
const ops = () => mocks.bulkWrite.mock.calls[0]![0] as unknown as Op[]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.products = [{ _id: PRODUCT, sku: '443664' }]
  mocks.branches = [{ _id: BRANCH, codigo: 'CASCAVEL' }]
  mocks.balances = []
  mocks.source = { id: '64b0000000000000000000f1', nome: 'API de entrada', conector: 'api' }
})

describe('estoque pela API de entrada', () => {
  it('grava por produto e filial com a data da atualização; produto ou filial que não existe é recusado com o motivo', async () => {
    const result = await applyExternalStock({
      companyId: IDS.companyA,
      source: mocks.source as never,
      now: NOW,
      items: [
        { produto: '443664', filial: 'cascavel', disponivel: 5, estoqueMinimo: 10, emTransito: 20, previsaoChegada: '2026-11-05' },
        { produto: 'NAO-EXISTE', filial: 'CASCAVEL', disponivel: 1 },
        { produto: '443664', filial: 'TOLEDO', disponivel: 1 },
        { produto: '443664', filial: 'CASCAVEL', disponivel: 7 },
        { produto: '443664', filial: 'CASCAVEL' },
      ],
    })

    expect(result).toMatchObject({ recebidos: 5, criados: 1, atualizados: 0 })
    expect(result.detalhes.map((item) => item.motivo)).toEqual(['produto inexistente no CRM', 'filial inexistente ou inativa no CRM', 'produto e filial repetidos no lote', 'dados inválidos'])
    const set = ops()[0]!.updateOne.update.$set
    expect(set).toMatchObject({ disponivel: 5, estoqueMinimo: 10, emTransito: 20, atualizadoEm: NOW, origem: 'api' })
    expect(set.previsaoChegada).toEqual(new Date('2026-11-05T12:00:00.000Z'))
    // Omitido não mexe: reservado fica de fora do $set (e nasce vazio num saldo novo).
    expect(set).not.toHaveProperty('reservado')
    expect(ops()[0]!.updateOne.update.$setOnInsert).toMatchObject({ reservado: null })
    expect(mocks.markSync).toHaveBeenCalledWith(mocks.source!.id, 'estoque', NOW)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'SincronizacaoFonte', entidadeId: 'estoque', acao: 'IMPORTAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'stock-updated', { origem: 'api' })
  })

  it('null limpa o campo opcional', async () => {
    await applyExternalStock({ companyId: IDS.companyA, source: mocks.source as never, now: NOW, items: [{ produto: '443664', filial: 'CASCAVEL', disponivel: 0, estoqueMinimo: null }] })
    expect(ops()[0]!.updateOne.update.$set).toMatchObject({ disponivel: 0, estoqueMinimo: null })
  })
})


describe('estoque por planilha', () => {
  const linha = (overrides: Record<string, unknown> = {}) => ({ codigo_do_produto: '443664', codigo_da_filial: 'CASCAVEL', disponivel: '5', estoque_minimo: '10', ...overrides })

  beforeEach(() => {
    mocks.source = { id: '64b0000000000000000000f2', nome: 'Planilha', conector: 'planilha' }
  })

  it('prévia: produto inexistente é erro com o motivo e as demais linhas são gravadas (critério 5)', async () => {
    const rows = [linha(), linha({ codigo_do_produto: 'XYZ' })]
    const { rows: preview, totais } = await validateStockImport(ctx, rows)

    expect(preview.map((row) => row.status)).toEqual(['nova', 'erro'])
    expect(preview[1]!.motivo).toBe('Produto XYZ: produto inexistente no CRM')
    expect(totais).toMatchObject({ nova: 1, erro: 1 })

    const result = await importStock(ctx, rows, 'estoque.xlsx')
    expect(result).toMatchObject({ criadas: 1, atualizadas: 0, recusadas: 1 })
    expect(ops()).toHaveLength(1)
    expect(ops()[0]!.updateOne.update.$set).toMatchObject({ disponivel: 5, estoqueMinimo: 10, origem: 'planilha', reservado: null })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ImportacaoEstoque', acao: 'IMPORTAR' }))
  })

  it('saldo existente é atualização com o valor anterior; Disponível em branco ou negativo é erro', async () => {
    mocks.balances = [{ productId: PRODUCT, branchId: BRANCH, disponivel: 8, reservado: null, emTransito: null, previsaoChegada: null, estoqueMinimo: 10 }]
    const { rows } = await validateStockImport(ctx, [linha(), linha({ codigo_da_filial: 'CASCAVEL', disponivel: '' }), linha({ disponivel: '-1' })])
    expect(rows[0]).toMatchObject({ status: 'atualizacao', dados: { disponivel: 5, antes: { disponivel: 8 } } })
    expect(rows[1]).toMatchObject({ status: 'erro', motivo: 'Disponível obrigatório' })
    expect(rows[2]).toMatchObject({ status: 'erro', motivo: 'Disponível inválido: informe um número a partir de 0' })
  })

  it('fonte do estoque que não é a Planilha: 409 e nada é gravado', async () => {
    mocks.source = { id: 'x', nome: 'API de entrada', conector: 'api' }
    await expect(importStock(ctx, [linha()])).rejects.toMatchObject({ status: 409, code: 'SOURCE_NOT_SPREADSHEET' })
    mocks.source = null
    await expect(validateStockImport(ctx, [linha()])).rejects.toMatchObject({ status: 409, message: expect.stringContaining('Esta empresa não usa estoque') })
    expect(mocks.bulkWrite).not.toHaveBeenCalled()
  })
})
