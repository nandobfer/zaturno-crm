import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  sources: vi.fn(),
  findOne: vi.fn(),
  updateMany: vi.fn(),
  updateOne: vi.fn(),
  count: vi.fn(),
  ensureSource: vi.fn(),
  syncState: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  requireCompany: vi.fn(),
}))
const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/DataSource', () => ({
  DataSource: { find: () => chain(mocks.sources()), findOne: (filter: unknown) => chain(mocks.findOne(filter)), updateMany: mocks.updateMany, updateOne: mocks.updateOne },
}))
vi.mock('@/lib/db/models/Client', () => ({ Client: { countDocuments: (filter: unknown) => mocks.count('Client', filter) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { countDocuments: (filter: unknown) => mocks.count('Offer', filter) } }))
vi.mock('@/lib/db/models/StockBalance', () => ({ StockBalance: { countDocuments: (filter: unknown) => mocks.count('StockBalance', filter) } }))
vi.mock('@/lib/db/models/PurchaseHistory', () => ({ PurchaseHistory: { countDocuments: (filter: unknown) => mocks.count('PurchaseHistory', filter) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { countDocuments: (filter: unknown) => mocks.count('Product', filter) } }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ ensureSource: mocks.ensureSource, getSyncState: mocks.syncState }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))

import { getDataSourceSettings, setEntitySource } from '@/features/data-sources/services/data-source-settings'
import { GET } from '@/app/api/[slug]/settings/data-sources/route'
import { PUT } from '@/app/api/[slug]/settings/data-sources/[entidade]/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const API = { _id: 'ffffffffffffffffffffff01', conector: 'api', nome: 'API de entrada', entidades: ['clientes', 'historicoCompras'] }
const ctx = companyCtx(['admin'])

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sources.mockReturnValue([API])
  mocks.findOne.mockReturnValue(API)
  mocks.count.mockImplementation(async (model: string, filter: Record<string, unknown>) => (model === 'Client' ? ('externo.fonteId' in filter ? 120 : 130) : model === 'PurchaseHistory' ? 48 : 3))
  mocks.syncState.mockResolvedValue({ sincronizadoEm: new Date('2026-10-01T08:00:00Z'), falha: null })
  mocks.ensureSource.mockResolvedValue({ id: API._id, conector: 'api', nome: 'API de entrada' })
})

describe('aba Fontes de dados', () => {
  it('mostra a fonte de cada entidade, totais e o último recebimento; regionais e filiais não são fonte (cadastro da Administração)', async () => {
    const settings = await getDataSourceSettings(ctx)
    expect(settings.entidades.map((row) => row.entidade)).toEqual(['clientes', 'produtos', 'ofertas', 'estoque', 'historicoCompras'])
    const clientes = settings.entidades.find((row) => row.entidade === 'clientes')!
    expect(clientes).toMatchObject({ fonte: { id: API._id, nome: 'API de entrada', conector: 'api' }, total: 130, daFonte: 120, sincronizadoEm: '2026-10-01T08:00:00.000Z' })
    for (const row of settings.entidades) expect(row.opcoes.map((option) => option.valor)).toEqual(row.entidade === 'estoque' || row.entidade === 'historicoCompras' ? ['manual', 'planilha', 'api'] : ['manual', 'api'])
    const historico = settings.entidades.find((row) => row.entidade === 'historicoCompras')!
    expect(historico).toMatchObject({ total: 48 })
    expect(historico.opcoes[0]).toMatchObject({ rotulo: 'Não usar histórico de compras' })
  })

  it('trocar para cadastro e planilha tira a entidade da fonte, audita e avisa em tempo real', async () => {
    await setEntitySource(ctx, 'clientes', 'manual')
    expect(mocks.updateMany).toHaveBeenCalledWith({ companyId: ctx.companyId }, { $pull: { entidades: 'clientes' } })
    expect(mocks.ensureSource).not.toHaveBeenCalled()
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'FonteDeDados', acao: 'ATUALIZAR', antes: { clientes: 'api' }, depois: { clientes: 'manual' } }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: ctx.companyId, event: 'data-sources-updated' }))
  })

  it('trocar para a API dá a entidade à fonte da API (criada se preciso); repetir a mesma fonte não faz nada', async () => {
    mocks.findOne.mockReturnValue(null)
    await setEntitySource(ctx, 'produtos', 'api')
    expect(mocks.ensureSource).toHaveBeenCalledWith(ctx.companyId, 'api', [], expect.anything())
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: API._id }, { $addToSet: { entidades: 'produtos' }, $set: { ativo: true } })

    vi.clearAllMocks()
    mocks.findOne.mockReturnValue(API)
    mocks.sources.mockReturnValue([API])
    await setEntitySource(ctx, 'clientes', 'api')
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('fonte que a entidade não aceita é recusada (422): clientes por planilha só pelo cadastro', async () => {
    await expect(setEntitySource(ctx, 'clientes', 'planilha')).rejects.toMatchObject({ status: 422, code: 'SOURCE_UNAVAILABLE' })
  })
})

describe('rotas da aba Fontes de dados', () => {
  const params = (slug = 'acme', entidade = 'clientes') => ({ params: Promise.resolve({ slug, entidade }) })
  const put = (body: unknown) => new NextRequest('http://x/api/acme/settings/data-sources/clientes', { method: 'PUT', body: JSON.stringify(body) })

  it('slug inexistente ou sem acesso → 404 genérica', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await GET(new NextRequest('http://x/api/nao-existe/settings/data-sources'), params('nao-existe'))).status).toBe(404)
  })

  it('ver exige settings.datasources.view; trocar exige settings.datasources.manage (403); entidade desconhecida → 404', async () => {
    const viewer = companyCtx(['gerente'])
    mocks.requireCompany.mockResolvedValue({ ...viewer, can: (key: string) => key === 'settings.datasources.view' })
    expect((await GET(new NextRequest('http://x/api/acme/settings/data-sources'), params())).status).toBe(200)
    expect((await PUT(put({ fonte: 'manual' }), params())).status).toBe(403)

    mocks.requireCompany.mockResolvedValue({ ...viewer, can: (key: string) => key.startsWith('settings.datasources') })
    expect((await PUT(put({ fonte: 'manual' }), params('acme', 'pedidos'))).status).toBe(404)
    expect((await PUT(put({ fonte: 'qualquer' }), params())).status).toBe(400)
    expect((await PUT(put({ fonte: 'manual' }), params())).status).toBe(200)
  })
})
