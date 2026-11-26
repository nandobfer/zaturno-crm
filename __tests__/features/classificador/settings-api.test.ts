import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  settings: null as Record<string, unknown> | null,
  updateOne: vi.fn(),
  hasPurchase: true,
  hasNotas: true,
  drafts: [] as Array<{ _id: string; codigo: string }>,
  campaignUpdate: vi.fn(),
  recordAudit: vi.fn(),
  requestClassification: vi.fn(),
  publish: vi.fn(),
  globalOn: true,
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db/models/ClassificadorSettings', () => ({
  ClassificadorSettings: { findOne: () => chain(() => mocks.settings), findOneAndUpdate: () => chain(() => mocks.settings), updateOne: mocks.updateOne },
}))
vi.mock('@/lib/db/models/ClientPurchase', () => ({ ClientPurchase: { exists: vi.fn(async () => (mocks.hasPurchase ? { _id: 'x' } : null)) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { exists: vi.fn(async () => (mocks.hasNotas ? { _id: 'x' } : null)) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: () => chain(() => mocks.drafts), updateOne: mocks.campaignUpdate } }))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: vi.fn(async () => ({ settings: { enabled: false, provider: null, model: null } })),
  availabilityOf: vi.fn(async () => ({ available: false, reason: 'off' })),
}))
vi.mock('@/features/classificador/services/classification-service', () => ({ requestClassification: mocks.requestClassification }))
vi.mock('@/features/classificador/services/global-switch', () => ({ isClassificadorGlobalOn: vi.fn(async () => mocks.globalOn) }))
vi.mock('@/features/classificador/services/catalog', () => ({ publishClassificadorEvent: mocks.publish }))
vi.mock('@/features/classificador/services/purchase-store-service', () => ({
  recomputeAllPurchaseFacts: vi.fn(),
}))

import { GET, PATCH } from '@/app/api/[slug]/settings/classificador/route'
import { POST as TOGGLE } from '@/app/api/[slug]/settings/classificador/toggle/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const json = (url: string, body: unknown, method = 'POST') => new NextRequest(url, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const OURO = 'aaaaaaaaaaaaaaaaaaaaaaa1'
const PRATA = 'aaaaaaaaaaaaaaaaaaaaaaa2'
const BRONZE = 'aaaaaaaaaaaaaaaaaaaaaaa3'
const saved = () => ({
  ativo: false,
  janelaMeses: 12,
  pesos: { recencia: 30, frequencia: 30, valor: 30, variedade: 10, resposta: 0 },
  classes: [{ _id: OURO, nome: 'Ouro', cor: 'amarelo', notaMin: 70 }, { _id: PRATA, nome: 'Prata', cor: 'cinza', notaMin: 40 }, { _id: BRONZE, nome: 'Bronze', cor: 'laranja', notaMin: 0 }],
  recompra: { periodoMeses: 12, tolerancia: 20 },
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = saved()
  mocks.hasPurchase = true
  mocks.hasNotas = true
  mocks.drafts = []
  mocks.globalOn = true
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin'], []))
})

describe('Configurações › Agente Classificador (API)', () => {
  it('slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await GET(new NextRequest('http://x/api/acme/settings/classificador'), params)).status).toBe(404)
  })

  it('sem "Configurar Classificador" → 403', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    expect((await GET(new NextRequest('http://x/api/acme/settings/classificador'), params)).status).toBe(403)
  })

  it('começa desligado e devolve a configuração padrão (mínimo de compras incluído)', async () => {
    const body = await (await GET(new NextRequest('http://x/api/acme/settings/classificador'), params)).json()
    expect(body.data.ativo).toBe(false)
    expect(body.data.global).toBe(true)
    expect(body.data.config.classes.map((item: { nome: string }) => item.nome)).toEqual(['Ouro', 'Prata', 'Bronze'])
    expect(body.data.config.recompra).toEqual({ periodoMeses: 12, tolerancia: 20, minimoCompras: 2 })
    expect(body.data.faltando).toEqual([])
  })

  it('empresa sem compra nos últimos 12 meses não liga (422 com o que falta)', async () => {
    mocks.hasPurchase = false
    const res = await TOGGLE(json('http://x/api/acme/settings/classificador/toggle', { ativo: true }), params)
    expect(res.status).toBe(422)
    expect((await res.json()).error).toBe('Para ligar o Classificador, falta: ao menos uma compra nos últimos 12 meses.')
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('interruptor global desligado: a empresa não liga (409) e nada é gravado', async () => {
    mocks.globalOn = false
    const res = await TOGGLE(json('http://x/api/acme/settings/classificador/toggle', { ativo: true }), params)
    expect(res.status).toBe(409)
    expect(JSON.stringify(await res.json())).toContain('CLASSIFICADOR_GLOBAL_OFF')
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('interruptor global desligado: a tela mostra o da empresa (ligado) e o global desligado; desligar na empresa continua permitido', async () => {
    mocks.globalOn = false
    mocks.settings = { ...saved(), ativo: true }
    const body = await (await GET(new NextRequest('http://x/api/acme/settings/classificador'), params)).json()
    expect(body.data).toMatchObject({ ativo: true, global: false })
    const res = await TOGGLE(json('http://x/api/acme/settings/classificador/toggle', { ativo: false }), params)
    expect(res.status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalled()
    expect(mocks.requestClassification).not.toHaveBeenCalled()
  })

  it('ligar audita e pede a classificação da base', async () => {
    const res = await TOGGLE(json('http://x/api/acme/settings/classificador/toggle', { ativo: true }), params)
    expect(res.status).toBe(200)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'AgenteClassificador', antes: { ativo: false }, depois: { ativo: true } }))
    expect(mocks.requestClassification).toHaveBeenCalledWith(IDS.companyA)
  })




  it('Variedade conta famílias por padrão; trocar para produtos grava, audita e reclassifica', async () => {
    const before = (await (await GET(new NextRequest('http://x/api/acme/settings/classificador'), params)).json()).data
    expect(before.config.variedadeBase).toBe('familias')
    mocks.settings = { ...saved(), ativo: true }
    const res = await PATCH(json('http://x/api/acme/settings/classificador', { sinais: { janelaMeses: 12, pesos: saved().pesos, variedadeBase: 'produtos' } }, 'PATCH'), params)
    expect(res.status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ variedadeBase: 'produtos' }) }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: { variedadeBase: 'familias' }, depois: { variedadeBase: 'produtos' } }))
    expect(mocks.requestClassification).toHaveBeenCalled()
  })



  it('pesos que somam 90% não gravam nada', async () => {
    const res = await PATCH(json('http://x/api/acme/settings/classificador', { sinais: { janelaMeses: 12, pesos: { recencia: 30, frequencia: 30, valor: 20, variedade: 10, resposta: 0 } } }, 'PATCH'), params)
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toContain('Os pesos somam 90%. Ajuste para 100%.')
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('salvar com o Classificador ligado audita antes/depois e reclassifica', async () => {
    mocks.settings = { ...saved(), ativo: true }
    const res = await PATCH(json('http://x/api/acme/settings/classificador', { recompra: { periodoMeses: 24, tolerancia: 10, minimoCompras: 2 } }, 'PATCH'), params)
    expect(res.status).toBe(200)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: { recompra: { periodoMeses: 12, tolerancia: 20, minimoCompras: 2 } }, depois: { recompra: { periodoMeses: 24, tolerancia: 10, minimoCompras: 2 } } }))
    expect(mocks.requestClassification).toHaveBeenCalled()
  })

  it('excluir classe usada em rascunhos pede confirmação; confirmada, tira o filtro das campanhas', async () => {
    mocks.drafts = [{ _id: 'cccccccccccccccccccccccc', codigo: 'CMP-1' }, { _id: 'dddddddddddddddddddddddd', codigo: 'CMP-2' }]
    const classes = [{ id: OURO, nome: 'Ouro', cor: 'amarelo', notaMin: 70 }, { id: BRONZE, nome: 'Bronze', cor: 'laranja', notaMin: 0 }]
    const res = await PATCH(json('http://x/api/acme/settings/classificador', { classes: { classes } }, 'PATCH'), params)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('2 campanhas em rascunho filtram por Prata. O filtro será removido delas.')
    expect(mocks.updateOne).not.toHaveBeenCalled()

    const confirmed = await PATCH(json('http://x/api/acme/settings/classificador', { classes: { classes }, confirmar: true }, 'PATCH'), params)
    expect(confirmed.status).toBe(200)
    expect(mocks.campaignUpdate).toHaveBeenCalledTimes(2)
  })
})
