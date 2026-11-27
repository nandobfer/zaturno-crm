import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  aggregate: vi.fn(),
  eventAggregate: vi.fn(async () => [] as unknown[]),
  quotes: [] as Array<Record<string, unknown>>,
  settings: null as Record<string, unknown> | null,
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/AgentSession', () => ({ AgentSession: { aggregate: mocks.aggregate } }))
vi.mock('@/lib/db/models/ConversationEvent', () => ({ ConversationEvent: { aggregate: mocks.eventAggregate } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { find: () => chain(mocks.quotes) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { collection: { name: 'leads' } } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain([{ _id: '111111111111111111111111', nome: 'Londrina' }]) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain([{ _id: 'ct1', nome: 'Maria' }]) } }))
vi.mock('@/lib/db/models/DashboardSettings', () => ({ DashboardSettings: { findOne: () => chain(mocks.settings) } }))
vi.mock('@/features/sales-agent/services/agent-usage', () => ({ isSalesAgentInUse: vi.fn(async () => true) }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ toSessionDto: async (row: { _id: string }, contato: string) => ({ id: String(row._id), contato }) }))

import { GET as blocksRoute } from '@/app/api/[slug]/dashboard/sales-agent/route'
import { GET as sessionsRoute } from '@/app/api/[slug]/dashboard/sales-agent/sessions/route'
import { agentCampaignSummaries, salesAgentDashboard } from '@/features/dashboard/services/sales-agent-dashboard'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

const LEAD = 'e10000000000000000000001'
const QUOTE = 'f10000000000000000000001'
const CAMPAIGN = 'cccccccccccccccccccccccc'
const at = (iso: string) => new Date(`${iso}-03:00`)
const now = at('2026-10-20T18:00:00')
const params = { params: Promise.resolve({ slug: 'acme' }) }

const session = (patch: Record<string, unknown> = {}) => ({
  _id: 's1',
  status: 'passado',
  quoteId: QUOTE,
  leadId: LEAD,
  filialId: IDS.branch1,
  campanhaId: CAMPAIGN,
  motivo: 'pedido_cotacao',
  destino: { tipo: 'vendedor', userId: IDS.user, nome: 'Milena' },
  segmento: 'recorrente',
  grupo: 'jogadas',
  jogadas: [],
  iniciadoEm: at('2026-09-28T10:00:00'),
  encerradoEm: at('2026-09-28T10:20:00'),
  ...patch,
})

/** Vendedor com a aba do agente (carteira restrita). */
function sellerWithAgent() {
  const role = makeRoleRow('vendedor', { permissoes: [...getBootstrapRolePermissions('vendedor'), 'sales_agent.view'] })
  return buildCompanyContext(buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [role] as never })), makeCompany())!
}

/** Primeiro `$match` de cada agregação: o que o serviço pediu ao banco. */
const firstMatch = (call: number) => (mocks.aggregate.mock.calls[call]![0] as Array<{ $match?: Record<string, unknown> }>)[0]!.$match!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = null
  mocks.quotes = []
  // Atendimentos do período (com `iniciadoEm`) e candidatos das cotações (com `$or`).
  mocks.aggregate.mockImplementation(async (pipeline: Array<{ $match?: Record<string, unknown>; $facet?: unknown }>) => {
    if (pipeline.some((stage) => stage.$facet)) return [{ rows: [session({ contactId: 'ct1' })], total: [{ n: 1 }] }]
    const match = pipeline[0]!.$match!
    if (match.$or) return [session()]
    // Atendimento do período (outubro), sem cotação: a conversão vem do atendimento de setembro.
    return [session({ _id: 's-out', iniciadoEm: at('2026-10-10T10:00:00'), quoteId: null })]
  })
})

describe('aba Agente Vendedor — servi\u00e7o', () => {
  it('cota\u00e7\u00e3o montada em setembro, ajustada e aceita em outubro conta em outubro pelo valor aceito', async () => {
    mocks.quotes = [{ _id: QUOTE, leadId: LEAD, total: 5200, origem: 'agente', aceitaEm: at('2026-10-05T15:00:00'), createdAt: at('2026-09-28T10:15:00'), envios: [] }]
    const dto = await salesAgentDashboard(companyCtx(['diretoria']), { periodo: 'personalizado', de: at('2026-10-01T12:00:00'), ate: at('2026-10-20T12:00:00') }, now)
    expect(dto.totais.valorConvertido?.valor).toBe(5200)
    expect(dto.funil.etapas.find((step) => step.id === 'convertidos')?.valor).toBe(1)
  })

  it('cota\u00e7\u00e3o montada pelo vendedor num lead atendido pelo agente n\u00e3o conta', async () => {
    mocks.quotes = [{ _id: QUOTE, leadId: LEAD, total: 5200, origem: null, aceitaEm: at('2026-10-05T15:00:00'), createdAt: at('2026-09-28T10:15:00'), envios: [{ em: at('2026-10-01T09:00:00'), userId: IDS.user, validaAte: null }] }]
    const dto = await salesAgentDashboard(companyCtx(['diretoria']), { periodo: '30d' }, now)
    expect(dto.totais.valorConvertido?.valor).toBe(0)
    expect(dto.totais.taxaConversao?.valor).toBe(0)
  })

  it('filtros de tela restringem a consulta (campanha, filial, motivo, destino, cota\u00e7\u00e3o, segmento e grupo)', async () => {
    await salesAgentDashboard(companyCtx(['diretoria']), { periodo: '30d', campanha: [CAMPAIGN], filial: [IDS.branch1], motivo: 'produto_nao_encontrado', destino: 'bolsao', cotacao: 'sem', segmento: 'inativo', grupo: 'controle' }, now)
    const match = JSON.stringify(firstMatch(0))
    for (const part of [IDS.companyA, CAMPAIGN, IDS.branch1, '"motivo":"produto_nao_encontrado"', '"destino.tipo":"bolsao"', '"quoteId":null', '"segmento":"inativo"', '"grupo":"controle"']) expect(match).toContain(part)
  })

  it('ZC-69: mensagens de robô ignoradas do período, por motivo, no mesmo escopo dos atendimentos', async () => {
    mocks.eventAggregate.mockResolvedValueOnce([{ _id: 'menu', total: 2 }, { _id: 'nao_suportada', total: 5 }])
    const dto = await salesAgentDashboard(sellerWithAgent(), { periodo: '30d', filial: [IDS.branch1] }, now)
    expect(dto.robo).toEqual({ total: 7, motivos: [{ motivo: 'nao_suportada', label: 'mensagem de botão ou lista', total: 5 }, { motivo: 'menu', label: 'menu automático', total: 2 }] })
    const pipeline = JSON.stringify(mocks.eventAggregate.mock.calls[0]![0])
    expect(pipeline).toContain('"tipo":"agente_robo"')
    expect(pipeline).toContain(IDS.branch1)
    expect(pipeline).toContain('_lead.responsavelId')
  })

  it('ZC-69: com filtro de campanha, nenhuma mensagem de robô (não é de campanha)', async () => {
    const dto = await salesAgentDashboard(companyCtx(['diretoria']), { periodo: '30d', campanha: [CAMPAIGN] }, now)
    expect(dto.robo).toEqual({ total: 0, motivos: [] })
    expect(mocks.eventAggregate).not.toHaveBeenCalled()
  })

  it('"Todo o per\u00edodo" n\u00e3o tem compara\u00e7\u00e3o', async () => {
    const dto = await salesAgentDashboard(companyCtx(['diretoria']), { periodo: 'todo' }, now)
    expect(dto.comparacao).toBe(false)
    expect(mocks.aggregate.mock.calls.filter(([pipeline]) => (pipeline as Array<{ $match?: { $or?: unknown } }>)[0]!.$match!.$or === undefined)).toHaveLength(1)
  })

  it('carteira restrita: pelo respons\u00e1vel do lead (padr\u00e3o) ou pelo destino da passagem, conforme a configura\u00e7\u00e3o', async () => {
    await salesAgentDashboard(sellerWithAgent(), { periodo: '30d' }, now)
    let pipeline = JSON.stringify(mocks.aggregate.mock.calls[0]![0])
    expect(pipeline).toContain('"from":"leads"')
    expect(pipeline).toContain('_lead.responsavelId')
    vi.clearAllMocks()
    mocks.settings = { agenteVendedor: { funil: 'independente', carteira: 'destino' } }
    await salesAgentDashboard(sellerWithAgent(), { periodo: '30d' }, now)
    pipeline = JSON.stringify(mocks.aggregate.mock.calls[0]![0])
    expect(pipeline).not.toContain('"from":"leads"')
    expect(pipeline).toContain('destino.userId')
  })

  it('agente nas campanhas: s\u00f3 com sales_agent.view; campanha sem atendimento fica fora', async () => {
    expect(await agentCampaignSummaries(companyCtx(['vendedor']), [CAMPAIGN])).toBeNull()
    const summaries = await agentCampaignSummaries(companyCtx(['diretoria']), [CAMPAIGN, 'dddddddddddddddddddddddd'])
    expect(summaries?.get(CAMPAIGN)).toMatchObject({ atendimentos: 1, passagens: 1 })
    expect(summaries?.has('dddddddddddddddddddddddd')).toBe(false)
  })
})

describe('aba Agente Vendedor — rotas', () => {
  it('blocos e lista com sales_agent.view; sem a permiss\u00e3o 403; slug sem acesso 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const blocks = await blocksRoute(new NextRequest('http://x/api/acme/dashboard/sales-agent?periodo=7d&motivo=pedido_cotacao'), params)
    expect(blocks.status).toBe(200)
    const list = await sessionsRoute(new NextRequest('http://x/api/acme/dashboard/sales-agent/sessions?periodo=30d'), params)
    expect(list.status).toBe(200)
    expect((await list.json()).data).toEqual([{ id: 's1', contato: 'Maria' }])
    expect((await blocksRoute(new NextRequest('http://x/api/acme/dashboard/sales-agent?motivo=qualquer'), params)).status).toBe(400)
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await blocksRoute(new NextRequest('http://x/api/acme/dashboard/sales-agent'), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await blocksRoute(new NextRequest('http://x/api/acme/dashboard/sales-agent'), params)).status).toBe(404)
  })
})
