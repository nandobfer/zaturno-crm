import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  clients: [] as Array<{ _id: string; documento: string }>,
  products: [] as Array<{ sku: string }>,
  branches: [] as Array<{ _id: string; codigo: string }>,
  stored: [] as Array<{ clientId: string; filialId: string; itemRef: string; mes: string; quantidade: number }>,
  find: vi.fn(),
  deleteMany: vi.fn(async () => ({ deletedCount: 0 })),
  insertMany: vi.fn(async () => []),
  source: { id: '64b0000000000000000000f2', nome: 'Planilha', conector: 'planilha' } as null | { id: string; nome: string; conector: string },
  markSuccess: vi.fn(async () => undefined),
  recordAudit: vi.fn(async () => undefined),
  publish: vi.fn(async () => undefined),
  requireCompany: vi.fn(),
}))
const chain = (value: () => unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => chain(() => mocks.clients) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(() => mocks.products) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => mocks.branches) } }))
vi.mock('@/lib/db/models/PurchaseHistory', () => ({
  PurchaseHistory: { find: (filter: unknown) => chain(() => (mocks.find(filter), mocks.stored)), deleteMany: mocks.deleteMany, insertMany: mocks.insertMany },
}))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ getEntitySource: vi.fn(async () => mocks.source), markSyncSuccess: mocks.markSuccess }))

import { applyExternalPurchases, PURCHASE_REASONS } from '@/features/purchase-history/engine/purchase-history'
import { importPurchases, sheetMonth, validatePurchaseImport } from '@/features/purchase-history/services/purchase-import-service'
import { POST as importRoute } from '@/app/api/[slug]/purchase-history/import/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const COMPANY = '64b0000000000000000000c1'
const CLIENT = '64b00000000000000000a001'
const CASCAVEL = '64b00000000000000000b001'
const DOC = '11222333000181'
const API = { id: '64b0000000000000000000f3', nome: 'API de entrada', conector: 'api' as const }
const ctx = companyCtx(['admin'])
const item = (overrides: Record<string, unknown> = {}) => ({ cliente: '11.222.333/0001-81', produto: '443664', filial: 'cascavel', mes: '2026-09', quantidade: 12, ...overrides })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = [{ _id: CLIENT, documento: DOC }]
  mocks.products = [{ sku: '443664' }]
  mocks.branches = [{ _id: CASCAVEL, codigo: 'CASCAVEL' }]
  mocks.stored = []
  mocks.source = { id: '64b0000000000000000000f2', nome: 'Planilha', conector: 'planilha' }
})

describe('API de entrada do histórico de compras', () => {
  it('grava o agregado mensal e substitui o mês DO CLIENTE naquela filial (lote de até 1.000 itens em várias chamadas)', async () => {
    mocks.stored = [{ clientId: CLIENT, filialId: CASCAVEL, itemRef: '443664', mes: '2026-09', quantidade: 5 }]
    const result = await applyExternalPurchases({ companyId: ctx.companyId, source: API, items: [item(), item({ mes: '2026-08', quantidade: 2.5 })], now: new Date('2026-10-26T12:00:00Z'), token: 'crm_x' })
    expect(result).toMatchObject({ recebidos: 2, criados: 1, atualizados: 1, ignorados: {} })
    const [[deleteFilter]] = mocks.deleteMany.mock.calls as unknown as [[{ cargaId?: null; $or: Array<Record<string, unknown>> }]]
    expect(deleteFilter).not.toHaveProperty('cargaId')
    // Escopo "cliente": cada grupo apagado leva o cliente junto com a filial e o mês.
    expect(deleteFilter.$or).toHaveLength(2)
    for (const group of deleteFilter.$or) expect(Object.keys(group).sort()).toEqual(['clientId', 'filialId', 'mes'])
    const [[docs]] = mocks.insertMany.mock.calls as unknown as [[Array<Record<string, unknown>>]]
    expect(docs[1]).toMatchObject({ origem: 'api', itemRef: '443664', chaves: { sku: '443664' }, mes: '2026-08', quantidade: 2.5 })
    expect(mocks.markSuccess).toHaveBeenCalledWith(API.id, 'historicoCompras', expect.any(Date))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'SincronizacaoFonte', entidadeId: 'historicoCompras', depois: expect.objectContaining({ token: 'crm_x' }) }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'purchase-history-updated', payload: { origem: 'api' } }))
  })

  it('ignora com o motivo: dados inválidos, cliente, produto ou filial inexistentes, mês futuro e repetido no lote', async () => {
    const result = await applyExternalPurchases({
      companyId: ctx.companyId,
      source: API,
      items: [item({ quantidade: 0 }), item({ cliente: '000.000.001-91' }), item({ produto: 'NAO-EXISTE' }), item({ filial: 'X' }), item({ mes: '2026-11' }), item(), item()],
      now: new Date('2026-10-26T12:00:00Z'),
    })
    expect(result.ignorados).toEqual({
      [PURCHASE_REASONS.invalid]: 1,
      [PURCHASE_REASONS.client]: 1,
      [PURCHASE_REASONS.product]: 1,
      [PURCHASE_REASONS.branch]: 1,
      [PURCHASE_REASONS.future]: 1,
      [PURCHASE_REASONS.repeated]: 1,
    })
    expect(result.criados).toBe(1)
  })
})

describe('planilha do histórico de compras', () => {
  const sheet = (overrides: Record<string, unknown> = {}) => ({ documento_do_cliente: '11.222.333/0001-81', codigo_do_produto: '443664', codigo_da_filial: 'CASCAVEL', mes: '09/2026', quantidade: '12', ...overrides })

  it('mês: mm/aaaa, aaaa-mm ou a data em que o Excel transforma 09/2026', () => {
    expect(sheetMonth('09/2026')).toBe('2026-09')
    expect(sheetMonth('2026-09-01T03:00:00.000Z')).toBe('2026-09')
    expect(sheetMonth(46266)).toBe('2026-09')
    expect(sheetMonth('set/2026')).toBeNull()
  })

  it('prévia: nova, atualização com a quantidade anterior riscada e erro com o motivo', async () => {
    mocks.stored = [{ clientId: CLIENT, filialId: CASCAVEL, itemRef: '443664', mes: '2026-08', quantidade: 3 }]
    const preview = await validatePurchaseImport(ctx, [sheet(), sheet({ mes: '08/2026', quantidade: '4,5' }), sheet({ codigo_do_produto: 'X1' }), sheet({ mes: '2026' }), sheet()])
    expect(preview.rows.map((row) => row.status)).toEqual(['nova', 'atualizacao', 'erro', 'erro', 'erro'])
    expect(preview.rows[1]!.dados).toMatchObject({ mes: '08/2026', quantidade: 4.5, antes: { quantidade: 3 } })
    expect(preview.rows[2]!.motivo).toBe('Produto X1: produto inexistente no CRM')
    expect(preview.rows[3]!.motivo).toBe('Mês inválido: use mm/aaaa')
    expect(preview.rows[4]!.motivo).toBe('Cliente, produto, filial e mês repetidos na planilha')
    // A planilha substitui o mês inteiro da filial: compara pelo mês e filial, sem o cliente.
    const [[filter]] = mocks.find.mock.calls as unknown as [[{ $or: Array<Record<string, unknown>> }]]
    for (const group of filter.$or) expect(Object.keys(group).sort()).toEqual(['filialId', 'mes'])
  })

  it('confirmar grava só as válidas, substitui o mês de cada filial, audita e avisa em tempo real', async () => {
    const result = await importPurchases(ctx, [sheet(), sheet({ documento_do_cliente: '123' })], 'compras.xlsx')
    expect(result).toMatchObject({ criadas: 1, atualizadas: 0, recusadas: 1, erros: [{ linha: 3, motivo: 'Documento do cliente inválido: informe um CPF ou CNPJ válido' }] })
    expect(mocks.insertMany).toHaveBeenCalledTimes(1)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ImportacaoHistoricoCompras', acao: 'IMPORTAR', depois: expect.objectContaining({ arquivoNome: 'compras.xlsx', mesesSubstituidos: 1 }) }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'purchase-history-updated', payload: { origem: 'planilha' } }))
  })

  it('só com a fonte = Planilha (409 com a orientação)', async () => {
    mocks.source = null
    await expect(validatePurchaseImport(ctx, [sheet()])).rejects.toMatchObject({ status: 409, code: 'SOURCE_NOT_SPREADSHEET', message: expect.stringContaining('não usa histórico de compras') })
  })

  it('rota: slug inexistente ou sem acesso 404; sem `purchase_history.import` 403', async () => {
    const req = () => new NextRequest('http://x/api/acme/purchase-history/import', { method: 'POST', body: JSON.stringify({ rows: [sheet()] }) })
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await importRoute(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValue({ ...companyCtx(['gerente']), can: (key: string) => key === 'settings.datasources.view' })
    expect((await importRoute(req(), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValue({ ...companyCtx(['gerente']), can: (key: string) => key === 'purchase_history.import' })
    expect((await importRoute(req(), params)).status).toBe(200)
    void COMPANY
  })
})
