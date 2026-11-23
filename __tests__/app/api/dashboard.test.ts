import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  conversations: [] as Array<Record<string, unknown>>,
  leads: [] as Array<Record<string, unknown>>,
  events: [] as Array<Record<string, unknown>>,
  quotes: [] as Array<Record<string, unknown>>,
  conversationFind: vi.fn(),
  leadFind: vi.fn(),
  campaigns: [] as Array<Record<string, unknown>>,
  campaignFind: vi.fn(),
  goalSummaries: new Map<string, Record<string, unknown>>(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({
  logApiError: vi.fn(),
  // O painel lê a sessão do Agente Vendedor, que monta o contexto do turno (Engramind) e usa o logger da empresa.
  loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: (f: unknown) => (mocks.conversationFind(f), chain(mocks.conversations)) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: (f: unknown) => (mocks.leadFind(f), chain(mocks.leads)) } }))
type EventFilter = { tipo?: string | { $in: string[] }; para?: string; em?: { $gte?: Date; $lte?: Date } }
const eventsWhere = (f: EventFilter) => mocks.events.filter((e) => {
  const tipos = typeof f.tipo === 'string' ? [f.tipo] : f.tipo?.$in
  const em = e.em as Date
  return (!tipos || tipos.includes(e.tipo as string)) && (!f.para || e.para === f.para) && (!f.em?.$gte || em >= f.em.$gte) && (!f.em?.$lte || em <= f.em.$lte)
})
vi.mock('@/lib/db/models/LeadEvent', () => ({ LeadEvent: { find: (f: EventFilter) => chain(eventsWhere(f)) } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { find: (f: { leadId?: { $in: unknown[] } }) => chain(mocks.quotes.filter((q) => !f.leadId || f.leadId.$in.map(String).includes(String(q.leadId)))) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain([{ _id: 'ct1', nome: 'Maria' }]) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => chain([{ _id: 'cl1', razaoSocial: 'Acme' }]) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain([{ _id: '111111111111111111111111', nome: 'Curitiba', regionalId: 'rrrrrrrrrrrrrrrrrrrrrrrr' }]) } }))
vi.mock('@/lib/db/models/Region', () => ({ Region: { find: () => chain([{ _id: 'rrrrrrrrrrrrrrrrrrrrrrrr', nome: 'Sul' }]) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: (f: unknown) => chain(mocks.campaignFind(f) ?? mocks.campaigns) } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { find: () => chain([]), aggregate: vi.fn(async () => []) } }))
vi.mock('@/lib/db/models/DashboardSettings', () => ({ DashboardSettings: { findOne: () => chain(null) } }))
vi.mock('@/features/dashboard/services/sales-agent-dashboard', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  agentCampaignSummaries: async () => null,
}))
vi.mock('@/features/campaigns/services/campaign-goal-summary', () => ({
  financialGoalSummaries: async (_companyId: string, campaigns: Array<{ _id: string }>) => new Map(campaigns.filter((c) => mocks.goalSummaries.has(c._id)).map((c) => [c._id, mocks.goalSummaries.get(c._id)])),
}))

import { GET as myDayRoute } from '@/app/api/[slug]/dashboard/my-day/route'
import { GET as teamRoute } from '@/app/api/[slug]/dashboard/team/route'
import { GET as resultsRoute } from '@/app/api/[slug]/dashboard/results/route'
import { myDay } from '@/features/dashboard/services/my-day'
import { results } from '@/features/dashboard/services/results'
import { campaignsDashboard } from '@/features/dashboard/services/campaigns-dashboard'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const now = new Date('2026-09-24T18:00:00Z')
const req = (qs = '') => new NextRequest(`http://x/api/acme/dashboard${qs}`)
const params = { params: Promise.resolve({ slug: 'acme' }) }
const query = { periodo: '30d' as const }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversations = []
  mocks.leads = []
  mocks.events = []
  mocks.quotes = []
  mocks.campaigns = []
  mocks.goalSummaries = new Map()
})

describe('Meu dia', () => {
  it('próximas ações: cada conversa uma vez, pelo motivo mais urgente na ordem de prioridade', async () => {
    mocks.conversations = [
      { _id: 'a', contactId: 'ct1', responsavelId: IDS.user, vez: 'nos', ultimaInteracaoClienteEm: new Date('2026-09-24T17:00:00Z'), janelaExpiraEm: new Date('2026-09-24T19:00:00Z'), ultimaMensagemEm: new Date('2026-09-24T17:00:00Z') },
      { _id: 'b', contactId: 'ct1', responsavelId: IDS.user, vez: 'cliente', janelaExpiraEm: new Date('2026-09-25T15:00:00Z'), ultimaMensagemEm: new Date('2026-09-18T12:00:00Z') },
    ]
    const dto = await myDay(companyCtx(['vendedor']), query, now)
    expect(dto.proximasAcoes.map((p) => [p.conversationId, p.motivo])).toEqual([['a', 'janela_expirando'], ['b', 'parada']])
    expect(dto.filas.aguardando_resposta).toBe(1)
    expect(dto.criticas).toContain('janela_expirando')
  })

  it('usa só as conversas do próprio usuário dentro do escopo da empresa', async () => {
    await myDay(companyCtx(['vendedor']), query, now)
    const filter = JSON.stringify(mocks.conversationFind.mock.calls[0]![0])
    expect(filter).toContain(IDS.companyA)
    expect(filter).toContain(IDS.user)
  })

  it('slug inexistente → 404', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await myDayRoute(req('/my-day'), params)).status).toBe(404)
  })
})

describe('permissões das abas', () => {
  it('Vendedor não acessa Time nem Resultados (403)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await teamRoute(req('/team'), params)).status).toBe(403)
    expect((await resultsRoute(req('/results'), params)).status).toBe(403)
  })
})

describe('Resultados', () => {
  it('declara ausência de dado (null) em vez de zero e não expõe nomes de clientes', async () => {
    mocks.leads = [{ _id: 'aaaaaaaaaaaaaaaaaaaaaaa1', etapa: 'convertido', filialId: '111111111111111111111111', campanhaOrigemId: 'cmp' }]
    mocks.events = [{ leadId: 'aaaaaaaaaaaaaaaaaaaaaaa1', tipo: 'etapa', para: 'convertido', em: new Date('2026-09-20T12:00:00Z') }]
    mocks.quotes = [{ leadId: 'aaaaaaaaaaaaaaaaaaaaaaa1', total: 500, status: 'aceita' }]
    const dto = await results(companyCtx(['diretoria']), query, now)
    expect(dto.convertido.valor).toBe(500)
    expect(dto.cotacaoAceitaCampanha.valor).toBe(500)
    expect(dto.funil.convertido).toBe(1)
    expect(dto.porFilial[0]).toMatchObject({ nome: 'Curitiba', convertido: 500 })
    expect(dto.mensal!.some((m) => m.anoAnterior === null)).toBe(true)
    expect(dto.metasCampanhas).toBeNull()
    expect(JSON.stringify(dto)).not.toContain('Acme')
  })


  it('funil por etapa conta só leads criados, movidos ou reabertos no período, na etapa atual (issue #127)', async () => {
    mocks.leads = [
      { _id: 'aaaaaaaaaaaaaaaaaaaaaaa1', etapa: 'venda_quente', filialId: '111111111111111111111111' },
      { _id: 'aaaaaaaaaaaaaaaaaaaaaaa2', etapa: 'convertido', filialId: '111111111111111111111111' },
      { _id: 'aaaaaaaaaaaaaaaaaaaaaaa3', etapa: 'perdido', filialId: '111111111111111111111111' },
      { _id: 'aaaaaaaaaaaaaaaaaaaaaaa4', etapa: 'lead', filialId: '111111111111111111111111' },
    ]
    const day20 = new Date('2026-10-20T15:00:00Z')
    mocks.events = [
      { leadId: 'aaaaaaaaaaaaaaaaaaaaaaa1', tipo: 'criacao', para: 'venda_quente', em: day20 },
      { leadId: 'aaaaaaaaaaaaaaaaaaaaaaa2', tipo: 'etapa', para: 'convertido', em: day20 },
      { leadId: 'aaaaaaaaaaaaaaaaaaaaaaa3', tipo: 'reabertura', para: 'perdido', em: day20 },
      { leadId: 'aaaaaaaaaaaaaaaaaaaaaaa4', tipo: 'responsavel', em: day20 },
    ]
    const at = new Date('2026-10-22T18:00:00Z')
    const range = (de: string, ate: string) => ({ periodo: 'personalizado' as const, de: new Date(de), ate: new Date(ate) })

    const empty = await results(companyCtx(['gerente']), range('2026-10-21T12:00:00Z', '2026-10-22T12:00:00Z'), at)
    expect(Object.values(empty.funil).every((count) => count === 0)).toBe(true)

    const withMoves = await results(companyCtx(['gerente']), range('2026-10-20T12:00:00Z', '2026-10-22T12:00:00Z'), at)
    expect(withMoves.funil).toMatchObject({ venda_quente: 1, convertido: 1, perdido: 1, lead: 0 })

    const all = await results(companyCtx(['gerente']), { periodo: 'todo' }, at)
    expect(all.funil).toMatchObject({ venda_quente: 1, convertido: 1, perdido: 1, lead: 1 })
  })

  it('Gerente não recebe comparativos da Diretoria', async () => {
    const dto = await results(companyCtx(['gerente']), query, now)
    expect(dto.mensal).toBeNull()
    expect(dto.porFilial).toEqual([])
  })
})

describe('metas das campanhas (issue #69)', () => {
  const summary = (valor: number, realizado: number, status: string) => ({ valor, realizado, progresso: realizado / valor, status })

  it('Resultados: quantas campanhas do período atingiram a meta financeira e o total realizado × meta', async () => {
    mocks.campaigns = [{ _id: 'c1' }, { _id: 'c2' }]
    mocks.goalSummaries = new Map([['c1', summary(10000, 12000, 'atingida')], ['c2', summary(10000, 3000, 'no_ritmo')]])
    const dto = await results(companyCtx(['diretoria']), query, now)
    expect(dto.metasCampanhas).toEqual({ total: 2, atingiram: 1, realizado: 15000, meta: 20000 })
    // Só campanhas aprovadas, com meta financeira e período cruzando os últimos 30 dias.
    const filter = mocks.campaignFind.mock.calls[0]![0] as Record<string, Record<string, unknown>>
    expect(filter['metas.metrica']).toBe('financeira')
    expect(filter['periodo.inicio']).toMatchObject({ $lte: '2026-09-24' })
    expect(filter['periodo.fim']).toMatchObject({ $gte: '2026-08-26' })
  })

  it('Resultados: sem campanha com meta financeira no período → null (card "Nenhuma campanha com meta no período.")', async () => {
    mocks.campaigns = [{ _id: 'c1' }]
    expect((await results(companyCtx(['diretoria']), query, now)).metasCampanhas).toBeNull()
  })

  it('Campanhas: coluna Meta financeira com % e status, e null (—) na campanha sem meta', async () => {
    mocks.campaigns = [
      { _id: 'a1a1a1a1a1a1a1a1a1a1a1a1', codigo: 'CMP-1', nome: 'Com meta', status: 'em_disparo', disparo: {}, periodo: null },
      { _id: 'a2a2a2a2a2a2a2a2a2a2a2a2', codigo: 'CMP-2', nome: 'Sem meta', status: 'em_disparo', disparo: {}, periodo: null },
    ]
    mocks.goalSummaries = new Map([['a1a1a1a1a1a1a1a1a1a1a1a1', summary(150000, 60000, 'no_ritmo')]])
    const dto = await campaignsDashboard(companyCtx(['gerente']), query, now)
    expect(dto.tabela.find((row) => row.id === 'a1a1a1a1a1a1a1a1a1a1a1a1')?.metaFinanceira).toEqual({ progresso: 0.4, status: 'no_ritmo' })
    expect(dto.tabela.find((row) => row.id === 'a2a2a2a2a2a2a2a2a2a2a2a2')?.metaFinanceira).toBeNull()
  })

  it('Campanhas: convertido pela regra do relatório — cotações aceitas dos leads da campanha em Convertido', async () => {
    const CMP = 'a1a1a1a1a1a1a1a1a1a1a1a1'
    mocks.campaigns = [{ _id: CMP, codigo: 'CMP-1', nome: 'Black', status: 'concluida', disparo: {}, periodo: null }]
    mocks.leads = [
      { _id: 'aaaaaaaaaaaaaaaaaaaaaaa1', campanhaOrigemId: CMP, clientId: 'cA', etapa: 'convertido' },
      { _id: 'aaaaaaaaaaaaaaaaaaaaaaa2', campanhaOrigemId: CMP, clientId: 'cB', etapa: 'opt_out' },
      { _id: 'aaaaaaaaaaaaaaaaaaaaaaa3', campanhaOrigemId: CMP, clientId: 'cC', etapa: 'convertido' },
    ]
    mocks.quotes = [
      { leadId: 'aaaaaaaaaaaaaaaaaaaaaaa1', total: 500, status: 'aceita' },
      { leadId: 'aaaaaaaaaaaaaaaaaaaaaaa3', total: 300, status: 'aceita' },
    ]
    const dto = await campaignsDashboard(companyCtx(['gerente']), query, now)
    // 500 (cotação de cA) + 300 (cotação de cC); cB em Opt-out não converte.
    expect(dto.tabela.find((row) => row.id === CMP)?.convertido).toBe(800)
  })
})

describe('Campanhas: acompanhamento dos disparos (#134)', () => {
  const campaign = (id: string, status: string) => ({ _id: id, codigo: `CMP-${id}`, nome: id, status, disparo: {}, periodo: null })
  const isDispatchQuery = (f: Record<string, unknown>) => 'status' in f
  afterEach(() => mocks.campaignFind.mockReset())

  it('traz em envio, agendadas e pausadas pelo estado atual, sem o período, nessa ordem', async () => {
    // A consulta do período não traz nada: o disparo foi criado antes dos últimos 30 dias.
    mocks.campaignFind.mockImplementation((f: Record<string, unknown>) =>
      isDispatchQuery(f) ? [campaign('p1', 'pausada'), campaign('a1', 'agendada'), campaign('e1', 'em_disparo'), campaign('p2', 'pausada')] : [],
    )
    const dto = await campaignsDashboard(companyCtx(['gerente']), query, now)
    expect(dto.ativas.map((row) => row.id)).toEqual(['e1', 'a1', 'p1', 'p2'])
    expect(dto.tabela).toEqual([])
    const filter = mocks.campaignFind.mock.calls.map(([f]) => f as Record<string, unknown>).find(isDispatchQuery)!
    expect(filter).toEqual({ companyId: companyCtx(['gerente']).companyId, status: { $in: ['em_disparo', 'agendada', 'pausada'] } })
  })

  it('respeita o filtro de campanha', async () => {
    mocks.campaignFind.mockImplementation(() => [])
    await campaignsDashboard(companyCtx(['gerente']), { ...query, campanha: ['a1a1a1a1a1a1a1a1a1a1a1a1'] }, now)
    const filter = mocks.campaignFind.mock.calls.map(([f]) => f as Record<string, { $in: unknown[] }>).find(isDispatchQuery)!
    expect(filter._id!.$in.map(String)).toEqual(['a1a1a1a1a1a1a1a1a1a1a1a1'])
    expect(filter).not.toHaveProperty('createdAt')
  })
})
