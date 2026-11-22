import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  tokenFindOne: vi.fn(),
  tokenUpdateOne: vi.fn(),
  tokenSave: vi.fn(),
  tokenFindOneAndUpdate: vi.fn(),
  lastToken: null as Record<string, unknown> | null,
  company: vi.fn(),
  source: vi.fn(),
  clients: vi.fn(),
  purchases: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))
const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/auth/server', () => ({ findActiveCompanyBySlug: mocks.company }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ getEntitySource: mocks.source }))
vi.mock('@/features/data-sources/engine/clients', () => ({ applyExternalClients: mocks.clients }))
vi.mock('@/features/purchase-history/engine/purchase-history', () => ({ applyExternalPurchases: mocks.purchases }))
vi.mock('@/features/data-sources/engine/custom-fields', () => ({ sourceCustomFields: async () => [{ chave: 'classe_abc', rotulo: 'Classe ABC', tipo: 'lista', opcoes: ['A', 'B'], preenchidoPor: 'fonte' }] }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: async () => [{ chave: 'marca', rotulo: 'Marca', tipo: 'texto', opcoes: [], preenchidoPor: 'usuarios' }] }))
vi.mock('@/features/products/services/payment-condition-service', () => ({
  listPaymentConditions: async () => [
    { chave: 'a_vista', rotulo: 'À vista', parcelas: 1, valorInformado: 'total', arquivado: false, base: true },
    { chave: '2x', rotulo: '2x', parcelas: 2, valorInformado: 'parcela', arquivado: false },
    { chave: '7x', rotulo: '7x', parcelas: 7, valorInformado: 'parcela', arquivado: true },
  ],
}))
vi.mock('@/lib/db/models/CompanyApiToken', () => {
  function CompanyApiToken(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'cccccccccccccccccccccccc', createdAt: new Date('2026-10-01T10:00:00Z') })
    mocks.lastToken = this
  }
  CompanyApiToken.prototype.set = vi.fn()
  CompanyApiToken.prototype.save = function () {
    return mocks.tokenSave(this)
  }
  CompanyApiToken.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(CompanyApiToken, {
    findOne: (filter: unknown) => chain(mocks.tokenFindOne(filter)),
    updateOne: mocks.tokenUpdateOne,
    findOneAndUpdate: (...args: unknown[]) => chain(mocks.tokenFindOneAndUpdate(...args)),
  })
  return { CompanyApiToken }
})

import { authenticateApiToken, createApiToken, revokeApiToken } from '@/features/data-sources/services/api-tokens'
import { POST as clientesRoute } from '@/app/api/entrada/v1/[slug]/clientes/route'
import { POST as produtosRoute } from '@/app/api/entrada/v1/[slug]/produtos/route'
import { GET as statusRoute } from '@/app/api/entrada/v1/[slug]/status/route'
import { POST as historicoRoute } from '@/app/api/entrada/v1/[slug]/historico-compras/route'
import type { CompanyContext } from '@/lib/auth/context'
import { PlanLimitError } from '@/features/company-plan/services/plan-limits'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const ctx = { companyId: COMPANY, auth: { userId: 'u1', authId: 'k1' } } as unknown as CompanyContext
const API = { id: 'ffffffffffffffffffffff02', conector: 'api', nome: 'API de entrada' }
const TOKEN = 'crm_' + 'x'.repeat(43)
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

const post = (path: string, body: unknown, token: string | null = TOKEN) =>
  new NextRequest(`http://x/api/entrada/v1/${path}`, { method: 'POST', body: JSON.stringify(body), headers: token ? { authorization: `Bearer ${token}` } : {} })
const params = (slug = 'acme') => ({ params: Promise.resolve({ slug }) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tokenFindOne.mockImplementation((filter: { hash: string }) => (filter.hash === hash(TOKEN) ? { _id: 't1', companyId: COMPANY, prefixo: 'crm_xxxxxxxx', entidades: ['clientes'], ultimoUsoEm: null } : null))
  mocks.company.mockResolvedValue({ id: COMPANY, slug: 'acme' })
  mocks.source.mockResolvedValue(API)
  mocks.clients.mockResolvedValue({ recebidos: 2, criados: 1, atualizados: 0, ignorados: { 'documento inválido': 1 }, detalhes: [{ indice: 1, codigo: 'C-2', motivo: 'documento inválido' }] })
})

describe('tokens da API de entrada', () => {
  it('gera crm_…, guarda só o hash e o prefixo, e audita; o valor só vem na resposta', async () => {
    const { token, item } = await createApiToken(ctx, { nome: ' ERP da empresa ', entidades: ['clientes', 'clientes', 'produtos'] })
    expect(token).toMatch(/^crm_[A-Za-z0-9_-]{43}$/)
    expect(mocks.lastToken).toMatchObject({ nome: 'ERP da empresa', prefixo: token.slice(0, 12), hash: hash(token), entidades: ['clientes', 'produtos'] })
    expect(JSON.stringify(mocks.lastToken)).not.toContain(token)
    expect(item).toMatchObject({ prefixo: token.slice(0, 12), entidades: ['clientes', 'produtos'] })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'TokenApiEntrada', acao: 'CRIAR' }))
  })

  it('autentica só Bearer crm_… não revogado e marca o último uso (no máximo a cada 5 min)', async () => {
    expect(await authenticateApiToken(null)).toBeNull()
    expect(await authenticateApiToken('Bearer outro_token')).toBeNull()
    expect(await authenticateApiToken(`Bearer crm_errado`)).toBeNull()
    expect(await authenticateApiToken(`Bearer ${TOKEN}`)).toMatchObject({ companyIds: [COMPANY], sistema: false, entidades: ['clientes'] })
    expect(mocks.tokenFindOne).toHaveBeenLastCalledWith({ hash: hash(TOKEN), revogadoEm: null })
    expect(mocks.tokenUpdateOne).toHaveBeenCalledTimes(1)

    mocks.tokenUpdateOne.mockClear()
    const now = new Date()
    mocks.tokenFindOne.mockReturnValue({ _id: 't1', companyId: COMPANY, prefixo: 'p', entidades: [], ultimoUsoEm: new Date(now.getTime() - 60_000) })
    await authenticateApiToken(`Bearer ${TOKEN}`, now)
    expect(mocks.tokenUpdateOne).not.toHaveBeenCalled()
  })

  it('revogar: só da própria empresa; inexistente ou já revogado → 404', async () => {
    mocks.tokenFindOneAndUpdate.mockReturnValue({ nome: 'ERP', prefixo: 'crm_abc' })
    await revokeApiToken(ctx, 'cccccccccccccccccccccccc')
    expect(mocks.tokenFindOneAndUpdate.mock.calls[0]![0]).toEqual({ _id: 'cccccccccccccccccccccccc', companyId: COMPANY, revogadoEm: null })
    mocks.tokenFindOneAndUpdate.mockReturnValue(null)
    await expect(revokeApiToken(ctx, 'cccccccccccccccccccccccc')).rejects.toMatchObject({ status: 404 })
    await expect(revokeApiToken(ctx, 'nao-e-id')).rejects.toMatchObject({ status: 404 })
  })
})

describe('rotas /api/entrada/v1/{slug}', () => {
  it('lote válido: chama o motor da entidade com a fonte da API e devolve contagens e ignorados com o motivo', async () => {
    const res = await clientesRoute(post('acme/clientes', { itens: [{ codigoExterno: 'C-1' }, { codigoExterno: 'C-2' }] }), params())
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ recebidos: 2, criados: 1, atualizados: 0, ignorados: 1, detalhes: [{ indice: 1, codigo: 'C-2', motivo: 'documento inválido' }] })
    expect(mocks.clients).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, source: API, desde: null, items: [{ codigoExterno: 'C-1' }, { codigoExterno: 'C-2' }] }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, event: 'data-sources-updated' }))
  })

  it('limite de clientes do plano (ZC-12): o lote inteiro é recusado com 409 PLAN_LIMIT_REACHED e o saldo em details', async () => {
    mocks.clients.mockRejectedValueOnce(new PlanLimitError({ feature: 'clientes', plano: 'Lua', limite: 10, necessario: 3, saldo: 1 }, true))
    const res = await clientesRoute(post('acme/clientes', { itens: [{ codigoExterno: 'C-1' }] }), params())
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({
      success: false,
      code: 'PLAN_LIMIT_REACHED',
      error: 'Seu plano Lua permite 10 clientes cadastrados. Para continuar, melhore o seu plano. Esta operação precisa de 3, e restam 1.',
      details: { feature: 'clientes', limite: 10, necessario: 3, saldo: 1, lote: true },
    })
  })

  it('slug com a barra colada (`/acme`, como no Swagger) funciona igual', async () => {
    expect((await clientesRoute(post('%2Facme/clientes', { itens: [{}] }), params('/acme'))).status).toBe(200)
    expect(mocks.company).toHaveBeenCalledWith('acme')
  })

  it('sem token ou token inválido → 401; token de outra empresa ou slug inexistente → a mesma 404 genérica', async () => {
    expect((await clientesRoute(post('acme/clientes', { itens: [{}] }, null), params())).status).toBe(401)
    expect((await clientesRoute(post('acme/clientes', { itens: [{}] }, 'crm_outro'), params())).status).toBe(401)
    mocks.company.mockResolvedValue({ id: 'bbbbbbbbbbbbbbbbbbbbbbbb', slug: 'outra' })
    const other = await clientesRoute(post('outra/clientes', { itens: [{}] }), params('outra'))
    mocks.company.mockResolvedValue(null)
    const missing = await clientesRoute(post('nao-existe/clientes', { itens: [{}] }), params('nao-existe'))
    expect([other.status, missing.status]).toEqual([404, 404])
    expect(await other.json()).toEqual(await missing.json())
    expect(mocks.clients).not.toHaveBeenCalled()
  })

  it('token do sistema: vale para as empresas escolhidas nele (a do slug decide) e dá a 404 genérica nas demais', async () => {
    const SYSTEM = 'crm_sys_' + 'y'.repeat(43)
    const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
    mocks.tokenFindOne.mockImplementation((filter: { hash: string }) =>
      filter.hash === hash(SYSTEM) ? { _id: 's1', companyId: null, companyIds: [COMPANY, B], prefixo: 'crm_sys_yyyyyyyy', entidades: ['clientes'], ultimoUsoEm: null } : null,
    )
    expect(await authenticateApiToken(`Bearer ${SYSTEM}`)).toMatchObject({ companyIds: [COMPANY, B], sistema: true })
    expect((await clientesRoute(post('acme/clientes', { itens: [{}] }, SYSTEM), params())).status).toBe(200)
    mocks.company.mockResolvedValue({ id: B, slug: 'outra' })
    expect((await clientesRoute(post('outra/clientes', { itens: [{}] }, SYSTEM), params('outra'))).status).toBe(200)
    expect(mocks.clients).toHaveBeenLastCalledWith(expect.objectContaining({ companyId: B, token: 'crm_sys_yyyyyyyy' }))
    mocks.company.mockResolvedValue({ id: 'cccccccccccccccccccccccc', slug: 'fora' })
    expect((await clientesRoute(post('fora/clientes', { itens: [{}] }, SYSTEM), params('fora'))).status).toBe(404)
  })

  it('token sem a entidade → 403; fonte da entidade não é a API → 409 com a orientação; lote vazio ou grande → 400', async () => {
    expect((await produtosRoute(post('acme/produtos', { itens: [{}] }), params())).status).toBe(403)

    mocks.source.mockResolvedValue({ id: 'f1', conector: 'planilha', nome: 'ERP' })
    const conflict = await clientesRoute(post('acme/clientes', { itens: [{}] }), params())
    expect(conflict.status).toBe(409)
    expect((await conflict.json()).error).toMatch(/^Clientes desta empresa vêm do ERP\. .*Configurações › Fontes de dados/)

    mocks.source.mockResolvedValue(API)
    expect((await clientesRoute(post('acme/clientes', { itens: [] }), params())).status).toBe(400)
    expect((await clientesRoute(post('acme/clientes', { itens: Array.from({ length: 1001 }, () => ({})) }), params())).status).toBe(400)
    expect((await clientesRoute(post('acme/clientes', 'não é json'), params())).status).toBe(400)
    expect(mocks.clients).not.toHaveBeenCalled()
  })

  it('status: o que o token pode enviar e se a API é a fonte de cada entidade', async () => {
    const res = await statusRoute(new NextRequest('http://x/api/entrada/v1/acme/status', { headers: { authorization: `Bearer ${TOKEN}` } }), params())
    expect(res.status).toBe(200)
    expect((await res.json()).data.entidades).toEqual([
      { entidade: 'clientes', permitida: true, recebePelaApi: true },
      { entidade: 'produtos', permitida: false, recebePelaApi: true },
      { entidade: 'ofertas', permitida: false, recebePelaApi: true },
      { entidade: 'estoque', permitida: false, recebePelaApi: true },
      { entidade: 'historicoCompras', permitida: false, recebePelaApi: true },
    ])
  })

  it('histórico de compras (issue #125): token sem a entidade 403; fonte que não é a API 409 com a orientação; lote válido vai ao motor', async () => {
    const item = { cliente: '11.222.333/0001-81', produto: '443664', filial: 'CASCAVEL', mes: '2026-09', quantidade: 12 }
    const scope = await historicoRoute(post('acme/historico-compras', { itens: [item] }), params())
    expect(scope.status).toBe(403)
    expect((await scope.json()).code).toBe('TOKEN_SCOPE')

    mocks.tokenFindOne.mockReturnValue({ _id: 't1', companyId: COMPANY, prefixo: 'crm_xxxxxxxx', entidades: ['historicoCompras'], ultimoUsoEm: null })
    mocks.source.mockResolvedValue(null)
    const conflict = await historicoRoute(post('acme/historico-compras', { itens: [item] }), params())
    expect(conflict.status).toBe(409)
    expect((await conflict.json()).error).toMatch(/^Esta empresa não usa histórico de compras\. .*Fontes de dados/)

    mocks.source.mockResolvedValue(API)
    mocks.purchases.mockResolvedValue({ recebidos: 1, criados: 1, atualizados: 0, ignorados: {}, detalhes: [] })
    const res = await historicoRoute(post('acme/historico-compras', { itens: [item] }), params())
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ recebidos: 1, criados: 1, atualizados: 0, ignorados: 0, detalhes: [] })
    expect(mocks.purchases).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, items: [item], token: 'crm_xxxxxxxx' }))

    // Slug de outra empresa (ou inexistente): a mesma 404.
    mocks.company.mockResolvedValue(null)
    expect((await historicoRoute(post('outra/historico-compras', { itens: [item] }), params('outra'))).status).toBe(404)
  })

  it('status lista os campos personalizados que a fonte preenche (chave, tipo e opções)', async () => {
    const res = await statusRoute(new NextRequest('http://x/api/entrada/v1/acme/status', { headers: { authorization: `Bearer ${TOKEN}` } }), params())
    expect((await res.json()).data.campos).toEqual([{ chave: 'classe_abc', rotulo: 'Classe ABC', tipo: 'lista', opcoes: ['A', 'B'] }])
  })

  it('status lista as condições de pagamento ativas (chaves de precos) e os campos de produto', async () => {
    const res = await statusRoute(new NextRequest('http://x/api/entrada/v1/acme/status', { headers: { authorization: `Bearer ${TOKEN}` } }), params())
    const data = (await res.json()).data
    expect(data.condicoes.map((item: { chave: string }) => item.chave)).toEqual(['a_vista', '2x'])
    expect(data.camposProdutos).toEqual([{ chave: 'marca', rotulo: 'Marca', tipo: 'texto', opcoes: [] }])
  })
})
