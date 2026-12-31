import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
import { NextRequest } from 'next/server'

type LeanLead = Record<string, unknown> & { _id: string; etapa: string }

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  leads: [] as LeanLead[],
  leadFind: vi.fn(),
  leadFindOneAndUpdate: vi.fn(),
  quotes: [] as Array<Record<string, unknown>>,
  quoteExists: vi.fn(),
  quoteDistinct: vi.fn(),
  conversations: [] as Array<Record<string, unknown>>,
  names: new Map<string, string>(),
  planQuoteRules: vi.fn(),
  applyQuoteRules: vi.fn(),
  leadEventCreate: vi.fn(),
  recordAudit: vi.fn(),
  publishToChannels: vi.fn(),
  publishCompanyEvent: vi.fn(),
  isMember: vi.fn(),
  fields: [] as Array<Record<string, unknown>>,
  loadUnclosed: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({
  publishToChannels: mocks.publishToChannels,
  publishCompanyEvent: mocks.publishCompanyEvent,
  companyAllChannel: (id: string) => `private-company-${id}-all`,
  companyBranchChannel: (id: string, filial: string) => `private-company-${id}-branch-${filial}`,
  userChannel: (id: string) => `private-user-${id}`,
}))
vi.mock('@/features/users/services/company-members', () => ({ isCompanyMember: mocks.isMember }))
vi.mock('@/features/unclosed-quotes/services/unclosed-quotes-service', () => ({ loadUnclosedQuotes: mocks.loadUnclosed }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getVisibleCustomFields: vi.fn(async () => mocks.fields) }))
vi.mock('@/features/funnel/services/lead-quote-rules', () => ({ planQuoteRules: mocks.planQuoteRules, applyQuoteRules: mocks.applyQuoteRules, acceptQuote: async () => null }))
vi.mock('@/features/funnel/services/lead-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/funnel/services/lead-query')>()
  return {
    ...actual,
    loadCardContext: vi.fn(async () => ({})),
    toCard: (lead: LeanLead) => ({ id: String(lead._id), razaoSocial: mocks.names.get(String(lead._id)) ?? 'Lead', etapa: lead.etapa, interesse: 0, responsavelId: null }),
    leadDisplayNames: vi.fn(async (_companyId: string, leads: LeanLead[]) => new Map(leads.map((lead) => [String(lead._id), mocks.names.get(String(lead._id)) ?? 'Lead']))),
    getLeadCard: vi.fn(async (_ctx: unknown, id: string) => ({ id })),
  }
})
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: {
    find: (filter: unknown) => {
      mocks.leadFind(filter)
      return chain(() => mocks.leads)
    },
    findOne: () => chain(() => null),
    findOneAndUpdate: (filter: { _id: string }, update: { $set: Record<string, unknown> }) => chain(() => mocks.leadFindOneAndUpdate(filter, update)),
    updateOne: vi.fn(async () => ({ modifiedCount: 1 })),
  },
}))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { find: () => chain(() => mocks.quotes), exists: mocks.quoteExists, distinct: mocks.quoteDistinct } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: () => chain(() => mocks.conversations) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/LeadEvent', () => ({ LeadEvent: { create: mocks.leadEventCreate } }))

import { GET as tableRoute } from '@/app/api/[slug]/leads/table/route'
import { POST as bulkRoute } from '@/app/api/[slug]/leads/bulk/route'
import { POST as exportRoute } from '@/app/api/[slug]/leads/export/route'
import { DomainError } from '@/lib/auth/company-route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const NOW = Date.now()
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000)
const id = (n: number) => `0000000000000000000000${String(n).padStart(2, '0')}`
const lead = (n: number, over: Record<string, unknown> = {}): LeanLead => ({
  _id: id(n),
  companyId: IDS.companyA,
  clientId: null,
  contactId: null,
  filialId: IDS.branch1,
  etapa: 'lead',
  ordem: n,
  responsavelId: null,
  campanhaOrigemId: null,
  interesse: 1,
  respondeuEm: null,
  ultimaMovimentacaoEm: daysAgo(n),
  ...over,
})

const params = { params: Promise.resolve({ slug: 'acme' }) }
const get = (query: string) => tableRoute(new NextRequest(`http://x/api/acme/leads/table?${query}`), params)
const post = (route: typeof bulkRoute, body: unknown) => route(new NextRequest('http://x', { method: 'POST', body: JSON.stringify(body) }), params)
const andOf = (filter: unknown) => (filter as { $and: Array<Record<string, unknown>> }).$and

/** Cotação não fechada já classificada (a regra comum tem testes próprios em features/unclosed-quotes). */
const unclosedQuote = (n: number, over: Record<string, unknown> = {}) => ({
  quoteId: id(60 + n),
  leadId: id(n),
  clientId: `c000000000000000000000${String(n).padStart(2, '0')}`,
  total: 1000 * n,
  productIds: [],
  enviadaEm: daysAgo(30 - n),
  validaAte: daysAgo(10),
  situacao: 'vencida',
  motivo: null,
  motivoTexto: null,
  ...over,
})
const unclosedData = (quotes: Array<ReturnType<typeof unclosedQuote>>, compraIgnorada = false) => {
  const porCliente = new Map<string, Array<ReturnType<typeof unclosedQuote>>>()
  for (const quote of quotes) porCliente.set(quote.clientId, [...(porCliente.get(quote.clientId) ?? []), quote])
  return { porCliente, compraIgnorada }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.leads = []
  mocks.quotes = []
  mocks.conversations = []
  mocks.fields = []
  mocks.names = new Map()
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
  mocks.isMember.mockResolvedValue(true)
  mocks.loadUnclosed.mockResolvedValue(unclosedData([]))
  mocks.quoteExists.mockResolvedValue(null)
  mocks.quoteDistinct.mockResolvedValue([])
  mocks.planQuoteRules.mockResolvedValue({})
  mocks.leadFindOneAndUpdate.mockImplementation((filter: { _id: string }, update: { $set: Record<string, unknown> }) => ({ ...mocks.leads.find((item) => item._id === filter._id), ...update.$set }))
})

describe('GET /api/{slug}/leads/table', () => {
  it('slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await get('')).status).toBe(404)
  })

  it('sem etapa escolhida mostra as 4 etapas ativas; "Perdido" traz os perdidos', async () => {
    await get('')
    expect(andOf(mocks.leadFind.mock.calls[0]![0])).toContainEqual({ etapa: { $in: ['prospeccao', 'lead', 'venda_quente', 'convertido'] } })
    await get('etapa=perdido')
    expect(andOf(mocks.leadFind.mock.calls[1]![0])).toContainEqual({ etapa: { $in: ['perdido'] } })
  })

  it('Dias parado "Mais de 30" com Etapa Lead filtra no Mongo pela última mudança de etapa', async () => {
    await get('etapa=lead&parado=mais30')
    const and = andOf(mocks.leadFind.mock.calls[0]![0])
    expect(and).toContainEqual({ etapa: { $in: ['lead'] } })
    const range = and.find((item) => 'ultimaMovimentacaoEm' in item)!.ultimaMovimentacaoEm as { $lte: Date; $gt?: Date }
    expect(range.$gt).toBeUndefined()
    expect(Math.round((NOW - range.$lte.getTime()) / 86_400_000)).toBe(31)
  })

  it('pagina no servidor: total do filtro e a página pedida', async () => {
    mocks.leads = Array.from({ length: 60 }, (_, index) => lead(index + 1))
    const body = await (await get('porPagina=25&pagina=3')).json()
    expect(body.pagination).toEqual({ page: 3, limit: 25, total: 60, totalPages: 3 })
    expect(body.data).toHaveLength(10)
  })

  it('ordena por Dias parado do menor para o maior e, de novo, ao contrário', async () => {
    mocks.leads = [lead(1, { ultimaMovimentacaoEm: daysAgo(10) }), lead(2, { ultimaMovimentacaoEm: daysAgo(2) }), lead(3, { ultimaMovimentacaoEm: daysAgo(40) })]
    const asc = await (await get('ordem=diasParado:asc')).json()
    expect(asc.data.map((row: { diasParado: number }) => row.diasParado)).toEqual([2, 10, 40])
    const desc = await (await get('ordem=diasParado:desc')).json()
    expect(desc.data.map((row: { diasParado: number }) => row.diasParado)).toEqual([40, 10, 2])
  })

  it('filtros de cotação e janela de 24 h usam as cotações abertas e a conversa', async () => {
    mocks.leads = [lead(1, { clientId: 'c00000000000000000000001' }), lead(2, { clientId: 'c00000000000000000000002' })]
    mocks.quotes = [{ leadId: id(1), total: 500, origem: 'agente', envios: [{ em: daysAgo(1), validaAte: daysAgo(-2) }], itens: [] }]
    mocks.conversations = [{ clientId: 'c00000000000000000000002', ultimaMensagemEm: daysAgo(0.1), janelaExpiraEm: daysAgo(-0.5) }]
    const vencendo = await (await get('cotacao=vencendo')).json()
    expect(vencendo.data.map((row: { id: string }) => row.id)).toEqual([id(1)])
    expect(vencendo.data[0].cotacao).toMatchObject({ valor: 500, situacao: 'vencendo', origemValidade: 'envio', doAgente: true })
    const aberta = await (await get('janela=aberta')).json()
    expect(aberta.data.map((row: { id: string }) => row.id)).toEqual([id(2)])
    expect(aberta.data[0].janelaAberta).toBe(true)
  })

  it('ordenação inválida → 400', async () => {
    expect((await get('ordem=acoes:asc')).status).toBe(400)
  })
})

describe('GET /api/{slug}/leads/table: Cotação "Não fechada"', () => {
  const clientOf = (n: number) => `c000000000000000000000${String(n).padStart(2, '0')}`

  beforeEach(() => {
    mocks.leads = [lead(1, { etapa: 'perdido', clientId: clientOf(1), motivoPerda: 'Preço acima do esperado' }), lead(2, { etapa: 'lead', clientId: clientOf(2) })]
    mocks.loadUnclosed.mockResolvedValue(
      unclosedData([
        unclosedQuote(1, { situacao: 'perdida', motivo: 'preco', motivoTexto: 'Preço acima do esperado' }),
        unclosedQuote(1, { quoteId: id(70), total: 400, enviadaEm: daysAgo(40) , situacao: 'perdida', motivo: 'preco', motivoTexto: 'Preço acima do esperado' }),
        unclosedQuote(2),
      ]),
    )
  })

  it('os leads Perdidos entram mesmo sem a etapa Perdido marcada; com etapas escolhidas, Perdido se soma a elas', async () => {
    await get('cotacao=nao_fechada')
    expect(andOf(mocks.leadFind.mock.calls[0]![0])).toContainEqual({ etapa: { $in: ['prospeccao', 'lead', 'venda_quente', 'convertido', 'perdido'] } })
    await get('cotacao=nao_fechada&etapa=lead')
    expect(andOf(mocks.leadFind.mock.calls[1]![0])).toContainEqual({ etapa: { $in: ['lead', 'perdido'] } })
    // Sem "Não fechada", Perdido continua fora do padrão.
    await get('cotacao=com')
    expect(andOf(mocks.leadFind.mock.calls[2]![0])).toContainEqual({ etapa: { $in: ['prospeccao', 'lead', 'venda_quente', 'convertido'] } })
  })

  it('restringe aos leads das cotações que atendem aos recortes (situação, motivo, valor) e lê a empresa da sessão', async () => {
    await get('cotacao=nao_fechada&ncSituacao=perdida')
    const filter = JSON.stringify(andOf(mocks.leadFind.mock.calls[0]![0]))
    expect(filter).toContain(id(1))
    expect(filter).not.toContain(id(2))
    expect(mocks.loadUnclosed).toHaveBeenCalledWith(IDS.companyA, expect.anything())
    await get('cotacao=nao_fechada&ncMotivo=concorrente')
    expect(JSON.stringify(andOf(mocks.leadFind.mock.calls[1]![0]))).not.toContain(id(1))
    await get('cotacao=nao_fechada&ncValorDe=1500')
    const byValue = JSON.stringify(andOf(mocks.leadFind.mock.calls[2]![0]))
    expect(byValue).toContain(id(2))
    expect(byValue).not.toContain(id(1))
  })

  it('a linha traz a cotação mais recente com o selo, o motivo e o "+N" das outras', async () => {
    const body = await (await get('cotacao=nao_fechada&ncSituacao=perdida&ncSituacao=vencida')).json()
    const first = body.data.find((row: { id: string }) => row.id === id(1))
    expect(first.cotacaoNaoFechada).toMatchObject({ valor: 1000, situacao: 'perdida', motivo: 'Preço acima do esperado', extras: 1 })
    expect(typeof first.cotacaoNaoFechada.enviadaEm).toBe('string')
  })

  it('sem histórico de compras, o aviso volta na resposta; com histórico, não', async () => {
    mocks.loadUnclosed.mockResolvedValue(unclosedData([unclosedQuote(2)], true))
    expect((await (await get('cotacao=nao_fechada')).json()).meta).toEqual({ cotacaoCompraIgnorada: true })
    mocks.loadUnclosed.mockResolvedValue(unclosedData([unclosedQuote(2)], false))
    expect((await (await get('cotacao=nao_fechada')).json()).meta).toBeUndefined()
  })

  it('recortes sem a opção "Não fechada" são ignorados e nada é lido', async () => {
    await get('cotacao=com&ncSituacao=perdida')
    expect(mocks.loadUnclosed).not.toHaveBeenCalled()
  })

  it('a coluna só carrega as cotações da página quando está visível (ncColuna=1)', async () => {
    const without = await (await get('')).json()
    expect(mocks.loadUnclosed).not.toHaveBeenCalled()
    expect(without.data.every((row: { cotacaoNaoFechada: unknown }) => row.cotacaoNaoFechada === null)).toBe(true)
    const withColumn = await (await get('ncColuna=1')).json()
    expect(mocks.loadUnclosed).toHaveBeenCalledWith(IDS.companyA, expect.objectContaining({ clientIds: expect.arrayContaining([clientOf(1), clientOf(2)]) }))
    expect(withColumn.data.find((row: { id: string }) => row.id === id(2)).cotacaoNaoFechada).toMatchObject({ situacao: 'vencida', extras: 0 })
  })

  it('ordena pela data de envio da cotação não fechada mais recente', async () => {
    const body = await (await get('ordem=cotacaoNaoFechada:desc')).json()
    // O lead 2 enviou depois (daysAgo(28)) do lead 1 (daysAgo(29)); vazios ficam por último.
    expect(body.data.map((row: { id: string }) => row.id)).toEqual([id(2), id(1)])
  })

  it('recortes inválidos → 400', async () => {
    expect((await get('cotacao=nao_fechada&ncSituacao=aceita')).status).toBe(400)
    expect((await get('cotacao=nao_fechada&ncPeriodo=ontem')).status).toBe(400)
    expect((await get('cotacao=nao_fechada&ncProduto=abc')).status).toBe(400)
    expect((await get('cotacao=nao_fechada&ncValorDe=-1')).status).toBe(400)
  })

  it('regressão F2: a Lista valida os recortes pelo mesmo schema do Segmento (400 com mensagem) e não lê cotações', async () => {
    const bad = async (query: string) => {
      const res = await get(`cotacao=nao_fechada&${query}`)
      expect(res.status).toBe(400)
      return JSON.stringify(await res.json())
    }
    expect(await bad('ncPeriodo=entre&ncDe=2026-10-01')).toContain('Informe a data Até')
    expect(await bad('ncPeriodo=entre&ncAte=2026-10-01')).toContain('Informe a data De')
    expect(await bad('ncPeriodo=entre&ncDe=2026-10-10&ncAte=2026-10-01')).toContain('De não pode ser depois de Até')
    expect(await bad('ncPeriodo=entre&ncDe=2026-10-01&ncAte=2999-01-01')).toContain('Até não pode ser depois de hoje')
    expect(await bad('ncValorDe=5000&ncValorAte=1000')).toContain('De não pode ser maior que Até')
    expect(await bad('ncSituacao=vencida&ncMotivo=preco')).toContain('Motivo da perda só vale para cotações Perdidas')
    expect(mocks.loadUnclosed).not.toHaveBeenCalled()
    // Recortes válidos passam; sem "Não fechada", os recortes soltos no endereço não são validados.
    expect((await get('cotacao=nao_fechada&ncPeriodo=entre&ncDe=2026-09-01&ncAte=2026-09-30&ncValorDe=100&ncValorAte=900')).status).toBe(200)
    expect((await get('cotacao=com&ncPeriodo=entre&ncDe=2026-10-01')).status).toBe(200)
  })

  it('regressão F2: o corpo da seleção em lote e da exportação recusa os mesmos recortes inválidos', async () => {
    const selecao = { tipo: 'filtro', filtros: { cotacao: 'nao_fechada', ncValorDe: 5000, ncValorAte: 1000 } }
    expect((await post(exportRoute, { selecao, colunas: ['cliente'] })).status).toBe(400)
    expect((await post(bulkRoute, { acao: 'perder', selecao, motivoPerda: 'Sem retorno do cliente' })).status).toBe(400)
  })

  it('slug inexistente ou sem acesso → 404, sem ler cotação nenhuma', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await get('cotacao=nao_fechada')).status).toBe(404)
    expect(mocks.loadUnclosed).not.toHaveBeenCalled()
  })
})

describe('POST /api/{slug}/leads/bulk', () => {
  const selecao = { tipo: 'filtro', filtros: { etapa: ['venda_quente'] } }

  it('Vendedor não tem as ações em lote → 403', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await post(bulkRoute, { acao: 'mover', selecao, etapa: 'lead', justificativa: 'x' })).status).toBe(403)
  })

  it('mover de Venda quente para Lead: uma justificativa para todos, histórico de cada lead com caminho "lote", um só evento', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['supervisor']))
    mocks.leads = [lead(1, { etapa: 'venda_quente' }), lead(2, { etapa: 'venda_quente' })]
    const res = await post(bulkRoute, { acao: 'mover', selecao, etapa: 'lead', justificativa: 'Cliente pediu para esperar', cancelarCotacoes: true })
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ total: 2, aplicados: 2, ignorados: [] })
    expect(mocks.leadEventCreate).toHaveBeenCalledTimes(2)
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ de: 'venda_quente', para: 'lead', caminho: 'lote', justificativa: 'Cliente pediu para esperar' }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'MOVER', depois: expect.objectContaining({ caminho: 'lote' }) }))
    expect(mocks.planQuoteRules).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ cancelarCotacoes: true }), expect.anything())
    expect(mocks.publishCompanyEvent).not.toHaveBeenCalled()
    expect(mocks.publishToChannels).toHaveBeenCalledTimes(1)
    expect(mocks.publishToChannels).toHaveBeenCalledWith(expect.arrayContaining([`private-company-${IDS.companyA}-all`]), 'leads-bulk-updated', { acao: 'mover', total: 2 }, IDS.companyA)
  })

  it('sem justificativa, quem não é dispensado tem os leads que exigem justificativa no resumo', async () => {
    const seller = companyCtx(['vendedor'])
    mocks.requireCompany.mockResolvedValue({ ...seller, can: (key: string) => key === 'funnel.move_bulk' || seller.can(key as never) })
    mocks.leads = [lead(1, { etapa: 'venda_quente' })]
    mocks.names.set(id(1), 'Agro Silva')
    const body = await (await post(bulkRoute, { acao: 'mover', selecao, etapa: 'lead' })).json()
    expect(body.data).toEqual({ total: 1, aplicados: 0, ignorados: [{ leadId: id(1), nome: 'Agro Silva', motivo: 'Este movimento exige justificativa.' }] })
    expect(mocks.leadEventCreate).not.toHaveBeenCalled()
  })

  it('Convertido segue os requisitos de cada lead: quem não cumpre fica de fora com o motivo', async () => {
    mocks.leads = [lead(1, { etapa: 'venda_quente' }), lead(2, { etapa: 'venda_quente' })]
    mocks.planQuoteRules.mockImplementation(async (_ctx: unknown, current: LeanLead) => {
      if (current._id === id(2)) throw new DomainError(409, 'Escolha', 'QUOTE_CHOICE_REQUIRED')
      return {}
    })
    const body = await (await post(bulkRoute, { acao: 'mover', selecao, etapa: 'convertido' })).json()
    expect(body.data.aplicados).toBe(1)
    expect(body.data.ignorados).toEqual([expect.objectContaining({ leadId: id(2), motivo: expect.stringContaining('Mais de uma cotação aberta') })])
  })

  it('Convertido em lote não escolhe itens: cotação com alternativas fica de fora com o motivo (#122)', async () => {
    mocks.leads = [lead(1, { etapa: 'venda_quente' })]
    mocks.planQuoteRules.mockRejectedValue(new DomainError(409, 'Marque', 'QUOTE_ITEMS_CHOICE_REQUIRED'))
    const body = await (await post(bulkRoute, { acao: 'mover', selecao, etapa: 'convertido' })).json()
    expect(body.data.aplicados).toBe(0)
    expect(body.data.ignorados).toEqual([expect.objectContaining({ leadId: id(1), motivo: 'Cotação com mais de um item: marque os itens aceitos na ficha do lead.' })])
  })

  it('marcar como perdido aplica o mesmo motivo a todos', async () => {
    mocks.leads = [lead(1), lead(2, { etapa: 'prospeccao' })]
    const body = await (await post(bulkRoute, { acao: 'perder', selecao: { tipo: 'ids', ids: [id(1), id(2)] }, motivoPerda: 'Sem retorno do cliente' })).json()
    expect(body.data.aplicados).toBe(2)
    expect(mocks.leadFindOneAndUpdate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ etapa: 'perdido', motivoPerda: 'Sem retorno do cliente' }) }))
  })

  it('seleção por ids fica no escopo do perfil (filtro do escopo + ids, qualquer etapa)', async () => {
    mocks.leads = []
    await post(bulkRoute, { acao: 'atribuir', selecao: { tipo: 'ids', ids: [id(1)] }, responsavelId: IDS.user })
    const and = andOf(mocks.leadFind.mock.calls[0]![0])
    // Qualquer etapa, sem lista fixa de colunas (ZC-29): a seleção por ids não filtra etapa.
    expect(and).not.toContainEqual(expect.objectContaining({ etapa: { $in: expect.anything() } }))
    expect(JSON.stringify(and)).toContain(id(1))
    expect(JSON.stringify(and)).toContain(IDS.branch1)
  })
})

describe('POST /api/{slug}/leads/export', () => {
  it('sem permissão de exportar → 403', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await post(exportRoute, { selecao: { tipo: 'filtro', filtros: {} }, colunas: ['cliente'] })).status).toBe(403)
  })

  it('sem seleção exporta todos os leads do filtro, só com as colunas visíveis, e audita', async () => {
    mocks.leads = [lead(1), lead(2)]
    const res = await post(exportRoute, { selecao: { tipo: 'filtro', filtros: {} }, colunas: ['cliente', 'diasParado', 'bolsaoMotivo'] })
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Disposition')).toContain('funil-')
    const XLSX = await import('xlsx')
    const workbook = XLSX.read(new Uint8Array(await res.arrayBuffer()), { type: 'array' })
    const rows = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[workbook.SheetNames[0]!]!, { header: 1 })
    expect(rows[0]).toEqual(['Cliente', 'Etapa', 'Dias parado'])
    expect(rows).toHaveLength(3)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'EXPORTAR', entidade: 'Lead', depois: expect.objectContaining({ total: 2 }) }))
  })

  it('"Não fechada" com a coluna: a planilha leva valor, data, situação e motivo', async () => {
    mocks.leads = [lead(1, { etapa: 'perdido', clientId: 'c00000000000000000000001' })]
    mocks.loadUnclosed.mockResolvedValue(unclosedData([unclosedQuote(1, { situacao: 'perdida', motivo: 'preco', motivoTexto: 'Preço acima do esperado' })]))
    const res = await post(exportRoute, { selecao: { tipo: 'filtro', filtros: { cotacao: 'nao_fechada', ncSituacao: ['perdida'] } }, colunas: ['cliente', 'cotacaoNaoFechada'] })
    expect(res.status).toBe(200)
    const XLSX = await import('xlsx')
    const workbook = XLSX.read(new Uint8Array(await res.arrayBuffer()), { type: 'array' })
    const rows = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[workbook.SheetNames[0]!]!, { header: 1 })
    expect(rows[0]).toEqual(['Cliente', 'Etapa', 'Cotação não fechada'])
    expect(rows[1]![2]).toContain('Perdida (Preço acima do esperado)')
  })
})
