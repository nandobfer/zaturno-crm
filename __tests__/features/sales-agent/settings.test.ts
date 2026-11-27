import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  settings: null as Record<string, unknown> | null,
  updateOne: vi.fn(),
  activeSessions: 0,
  returned: 0,
  products: 1,
  aiAvailable: true,
  recordAudit: vi.fn(),
  publish: vi.fn(),
  closeAll: vi.fn(),
  robo: { fonte: 'jev', provider: null, model: null, variant: null, instructions: 'x' } as Record<string, unknown>,
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/stock/services/stock-service', () => ({ getStockSettings: vi.fn(async () => ({ ativo: false, fonte: null })) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/db/models/SalesAgentSettings', () => ({ SalesAgentSettings: { findOne: () => chain(() => mocks.settings), updateOne: mocks.updateOne } }))
vi.mock('@/lib/db/models/AgentSession', () => ({ AgentSession: { countDocuments: vi.fn(async () => mocks.activeSessions) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { countDocuments: vi.fn(async () => mocks.returned) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { countDocuments: vi.fn(async () => mocks.products) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { countDocuments: vi.fn(async () => 0) } }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: vi.fn(async () => ({})), purchaseStatusFilter: vi.fn(() => ({})) }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: vi.fn(async () => [{ chave: 'custo', rotulo: 'Custo', tipo: 'moeda', opcoes: [], interno: true, permissao: null }]) }))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: vi.fn(async () => ({ settings: { enabled: true, provider: 'gemini', model: 'm', robo: mocks.robo } })),
  availabilityOf: vi.fn(async () => (mocks.aiAvailable ? { available: true, reason: null } : { available: false, reason: 'off' })),
}))
vi.mock('@/features/sales-agent/services/session-service', () => ({ closeAllSessionsOnDisable: mocks.closeAll }))

import { GET, PATCH } from '@/app/api/[slug]/settings/sales-agent/route'
import { POST as TOGGLE } from '@/app/api/[slug]/settings/sales-agent/toggle/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const json = (url: string, body: unknown) => new NextRequest(url, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const ready = { geral: { nome: 'Ana', apresentarComoAssistente: true, tom: 'cordial', emojis: false, saudacao: '', instrucoesEstilo: '', espelharFormalidade: true }, qualificacao: [{ id: 'q1', informacao: 'Medida', obrigatoria: true, atributo: null }] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = null
  mocks.activeSessions = 0
  mocks.returned = 0
  mocks.products = 1
  mocks.aiAvailable = true
  mocks.robo = { fonte: 'jev', provider: null, model: null, variant: null, instructions: 'x' }
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin'], []))
})

describe('Configurações › Agente Vendedor (API)', () => {
  it('slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    const res = await GET(new NextRequest('http://x/api/acme/settings/sales-agent'), params)
    expect(res.status).toBe(404)
  })

  it('sem sales_agent.configure → 403', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    const res = await GET(new NextRequest('http://x/api/acme/settings/sales-agent'), params)
    expect(res.status).toBe(403)
  })

  it('devolve a configuração com o que falta para ligar', async () => {
    const res = await GET(new NextRequest('http://x/api/acme/settings/sales-agent'), params)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.ativo).toBe(false)
    expect(body.data.faltando.map((item: { tab: string }) => item.tab)).toEqual(['geral', 'qualificacao'])
  })

  it('configuração antiga, sem gatilhos salvos, vale com todos os gatilhos ligados', async () => {
    mocks.settings = { ativo: false, ...ready, assuntos: { permitidos: 'produtos', proibidos: [], insatisfeito: true, semAvanco: { ativo: true, mensagens: 10 } } }
    const body = await (await GET(new NextRequest('http://x/api/acme/settings/sales-agent'), params)).json()
    expect(body.data.config.assuntos.permitidos).toBe('produtos')
    expect(body.data.config.assuntos.gatilhos).toEqual({ pedido_cotacao: true, pedido_preco: true, quer_comprar: true, pediu_pessoa: true, nao_entendeu: true, consulta_estoque: true, pergunta_tecnica_sem_resposta: true })
  })

  it('ZC-51: configuração antiga sem "Parar de responder quando uma pessoa responder" vale desligado; ligado, grava e audita', async () => {
    mocks.settings = { ativo: false, ...ready, assuntos: { permitidos: '', proibidos: [], insatisfeito: true, semAvanco: { ativo: true, mensagens: 10 } } }
    const body = await (await GET(new NextRequest('http://x/api/acme/settings/sales-agent'), params)).json()
    expect(body.data.config.assuntos.pararAoResponder).toBe(false)
    const assuntos = { ...body.data.config.assuntos, pararAoResponder: true }
    expect((await PATCH(json('http://x/api/acme/settings/sales-agent', { assuntos }), params)).status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ assuntos: expect.objectContaining({ pararAoResponder: true }) }) }), { upsert: true })
    const audit = mocks.recordAudit.mock.calls[0]![0] as { antes: { assuntos: { pararAoResponder: boolean } }; depois: { assuntos: { pararAoResponder: boolean } } }
    expect([audit.antes.assuntos.pararAoResponder, audit.depois.assuntos.pararAoResponder]).toEqual([false, true])
  })

  it('ZC-69: configuração antiga sem "Ignorar mensagens de robô" vale ligada (com a IA); desligada, grava e audita', async () => {
    mocks.settings = { ativo: false, ...ready, assuntos: { permitidos: '', proibidos: [], insatisfeito: true, semAvanco: { ativo: true, mensagens: 10 } } }
    const body = await (await GET(new NextRequest('http://x/api/acme/settings/sales-agent'), params)).json()
    expect(body.data.config.assuntos.robo).toEqual({ ignorar: true, confirmarIa: true })
    const assuntos = { ...body.data.config.assuntos, robo: { ignorar: false, confirmarIa: true } }
    expect((await PATCH(json('http://x/api/acme/settings/sales-agent', { assuntos }), params)).status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ assuntos: expect.objectContaining({ robo: { ignorar: false, confirmarIa: true } }) }) }), { upsert: true })
  })

  it('ZC-69 (D6): o verificador "é robô?" só está disponível com o JEV ligado no card ou com um modelo de texto', async () => {
    let body = await (await GET(new NextRequest('http://x/api/acme/settings/sales-agent'), params)).json()
    expect(body.data.roboIa).toEqual({ disponivel: false })
    mocks.robo = { ...mocks.robo, fonte: 'agente' }
    body = await (await GET(new NextRequest('http://x/api/acme/settings/sales-agent'), params)).json()
    expect(body.data.roboIa).toEqual({ disponivel: true })
  })

  it('grava o gatilho desligado e audita antes/depois', async () => {
    const assuntos = { permitidos: '', proibidos: [], gatilhos: { pedido_cotacao: true, pedido_preco: false, quer_comprar: true, pediu_pessoa: true, nao_entendeu: true }, insatisfeito: true, semAvanco: { ativo: true, mensagens: 10 } }
    const res = await PATCH(json('http://x/api/acme/settings/sales-agent', { assuntos }), params)
    expect(res.status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ assuntos: expect.objectContaining({ gatilhos: expect.objectContaining({ pedido_preco: false }) }) }) }), { upsert: true })
    const audit = mocks.recordAudit.mock.calls[0]![0] as { antes: { assuntos: { gatilhos: Record<string, boolean> } }; depois: { assuntos: { gatilhos: Record<string, boolean> } } }
    expect(audit.antes.assuntos.gatilhos.pedido_preco).toBe(true)
    expect(audit.depois.assuntos.gatilhos.pedido_preco).toBe(false)
  })

  it('sem "Pedido de cotação", grava preço e compra desligados e a validade da cotação do agente', async () => {
    const assuntos = { permitidos: '', proibidos: [], gatilhos: { pedido_cotacao: false, pedido_preco: true, quer_comprar: true, pediu_pessoa: true, nao_entendeu: true }, cotacaoPrazoDias: 7, insatisfeito: true, semAvanco: { ativo: true, mensagens: 10 } }
    expect((await PATCH(json('http://x/api/acme/settings/sales-agent', { assuntos }), params)).status).toBe(200)
    const saved = mocks.updateOne.mock.calls[0]![1].$set.assuntos
    expect(saved.gatilhos).toEqual({ pedido_cotacao: false, pedido_preco: false, quer_comprar: false, pediu_pessoa: true, nao_entendeu: true, consulta_estoque: true, pergunta_tecnica_sem_resposta: true })
    expect(saved.cotacaoPrazoDias).toBe(7)
  })

  it('validade da cotação do agente fora de 1 a 30 dias é recusada (400)', async () => {
    const assuntos = { permitidos: '', proibidos: [], gatilhos: { pedido_cotacao: false, pedido_preco: false, quer_comprar: false, pediu_pessoa: true, nao_entendeu: true }, cotacaoPrazoDias: 45, insatisfeito: true, semAvanco: { ativo: true, mensagens: 10 } }
    expect((await PATCH(json('http://x/api/acme/settings/sales-agent', { assuntos }), params)).status).toBe(400)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('atributo interno não pode ser usado pelo agente (422)', async () => {
    const res = await PATCH(json('http://x/api/acme/settings/sales-agent', { conhecimento: { familiaAtributo: 'custo' } }), params)
    expect(res.status).toBe(422)
    expect((await res.json()).code).toBe('ATTRIBUTE_INTERNAL')
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('ligar sem os pré-requisitos → 422 com a lista', async () => {
    const res = await TOGGLE(json('http://x/api/acme/settings/sales-agent/toggle', { ativo: true }), params)
    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.error).toBe('Para ligar o agente, falta: o nome do agente e uma pergunta de qualificação.')
  })

  it('liga com tudo pronto e audita', async () => {
    mocks.settings = { ativo: false, ...ready }
    const res = await TOGGLE(json('http://x/api/acme/settings/sales-agent/toggle', { ativo: true }), params)
    expect(res.status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ ativo: true }) }, { upsert: true })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'AgenteVendedor', antes: { ativo: false }, depois: { ativo: true } }))
  })

  it('desligar com conversas em andamento pede confirmação (409) e, confirmado, devolve as conversas', async () => {
    mocks.settings = { ativo: true, ...ready }
    mocks.activeSessions = 3
    const res = await TOGGLE(json('http://x/api/acme/settings/sales-agent/toggle', { ativo: false }), params)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('3 conversas estão com o agente agora')
    const confirmed = await TOGGLE(json('http://x/api/acme/settings/sales-agent/toggle', { ativo: false, confirmar: true }), params)
    expect(confirmed.status).toBe(200)
    expect(mocks.closeAll).toHaveBeenCalledWith(IDS.companyA)
  })

  it('conversas devolvidas ao agente (sem mensagem do cliente) também contam como "com o agente" ao desligar', async () => {
    mocks.settings = { ativo: true, ...ready }
    mocks.activeSessions = 1
    mocks.returned = 2
    const res = await TOGGLE(json('http://x/api/acme/settings/sales-agent/toggle', { ativo: false }), params)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('3 conversas estão com o agente agora')
  })
})
