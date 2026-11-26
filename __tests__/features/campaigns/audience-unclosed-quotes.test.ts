import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clients: [] as Array<Record<string, unknown>>,
  availability: vi.fn(),
  classificador: vi.fn(),
  loadUnclosed: vi.fn(),
}))
const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => chain(() => mocks.clients) } }))
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: { find: () => chain(() => mocks.clients.map((client) => ({ _id: `c-${client._id}`, clientId: client._id, whatsappValido: client._id !== 'semzap' }))) },
}))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(() => []) } }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: async () => ({}), clientPurchaseStatus: () => ({ status: 'ativo' }) }))
vi.mock('@/features/purchase-history/services/purchase-history-service', () => ({
  purchaseHistoryAvailability: mocks.availability,
  purchaseTotals: vi.fn(),
  clientsWhoPurchasedBetween: vi.fn(),
}))
vi.mock('@/features/classificador/services/audience-classificador', () => ({ loadClassificadorAudience: mocks.classificador, clientsWhoBought: vi.fn() }))
vi.mock('@/features/unclosed-quotes/services/unclosed-quotes-service', () => ({ loadUnclosedQuotes: mocks.loadUnclosed }))

import { computeAudience, evaluatePrepared, prepareAudience } from '@/features/campaigns/services/audience-service'
import { evaluateAudience, type AudienceClient } from '@/features/campaigns/utils/audience'
import { activeFilterKeys, filterGroupOf, filterText, groupSummary, removeFilter } from '@/features/campaigns/utils/segment-filters'
import { segmentSummary } from '@/features/campaigns/utils/segment-summary'
import { segmentSchema } from '@/features/campaigns/schemas'
import { companyCtx, IDS } from '../../helpers/auth'

const NOW = Date.now()
const quoteOf = (clientId: string, over: Record<string, unknown> = {}) => ({
  quoteId: `q-${clientId}`,
  leadId: `l-${clientId}`,
  clientId,
  total: 12_000,
  productIds: [],
  enviadaEm: new Date(NOW - 20 * 86_400_000),
  validaAte: new Date(NOW - 5 * 86_400_000),
  situacao: 'perdida',
  motivo: 'preco',
  motivoTexto: 'Preço acima do esperado',
  ...over,
})
const unclosedOf = (...quotes: Array<ReturnType<typeof quoteOf>>) => {
  const porCliente = new Map<string, Array<ReturnType<typeof quoteOf>>>()
  for (const quote of quotes) porCliente.set(quote.clientId, [...(porCliente.get(quote.clientId) ?? []), quote])
  return { porCliente, compraIgnorada: false }
}

const client = (id: string, extra: Partial<AudienceClient> = {}): AudienceClient => ({
  id,
  filialId: 'f1',
  cidade: 'Cascavel',
  uf: 'PR',
  optOut: false,
  contatos: [{ id: `c-${id}`, whatsappValido: true }],
  etapa: null,
  interesse: null,
  campanhas: [],
  situacaoCompra: 'ativo',
  frequencia12m: null,
  frequencia24m: null,
  ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = [
    { _id: 'a', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR' },
    { _id: 'b', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'SC' },
    { _id: 'semzap', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR' },
    { _id: 'optout', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR', optOut: true },
    { _id: 'c', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR' },
  ]
  mocks.availability.mockResolvedValue({ disponivel: true, context: { source: { id: 'f1' } } })
  mocks.classificador.mockResolvedValue(null)
  mocks.loadUnclosed.mockResolvedValue(unclosedOf(quoteOf('a'), quoteOf('b'), quoteOf('semzap'), quoteOf('optout')))
})

describe('filtro "Cotação não fechada" na régua do público', () => {
  const base = [client('a', { cotacaoNaoFechada: true }), client('b', { uf: 'SC', cotacaoNaoFechada: true }), client('c', { cotacaoNaoFechada: false })]

  it('o filtro se soma aos demais e entra na régua: quantos clientes ele tira', () => {
    const result = evaluateAudience(base, { filiais: 'todas', filtros: { cotacaoNaoFechada: { periodo: null }, ufs: ['PR'] } })
    expect(result.incluidos.map((item) => item.id)).toEqual(['a'])
    // Sem "Cotação não fechada": a e c (PR) → tira 1 (c). Sem "UF": a e b → tira 1 (b).
    expect(result.porFiltro).toEqual({ cotacaoNaoFechada: 1, ufs: 1 })
  })

  it('cliente que o serviço não marcou nunca entra, e sem o filtro nada muda', () => {
    expect(evaluateAudience([client('x')], { filiais: 'todas', filtros: { cotacaoNaoFechada: { periodo: null } } }).clientes).toBe(0)
    expect(evaluateAudience([client('x')], { filiais: 'todas', filtros: {} }).clientes).toBe(1)
  })

  it('sem WhatsApp válido e em opt-out continuam fora, na ordem da régua', () => {
    const clients = [
      client('a', { cotacaoNaoFechada: true }),
      client('semzap', { cotacaoNaoFechada: true, contatos: [{ id: 'c1', whatsappValido: false }] }),
      client('optout', { cotacaoNaoFechada: true, optOut: true }),
    ]
    const result = evaluateAudience(clients, { filiais: 'todas', filtros: { cotacaoNaoFechada: { periodo: null } } })
    expect(result.incluidos.map((item) => item.id)).toEqual(['a'])
    expect(result.exclusoes).toMatchObject({ semWhatsapp: 1, optOut: 1, foraFiltros: 0 })
  })
})

describe('filtro "Cotação não fechada" calculado pelo serviço', () => {
  const segment = (cotacaoNaoFechada: unknown, extra: Record<string, unknown> = {}) => ({ filiais: 'todas', filtros: { cotacaoNaoFechada, ...extra } }) as never

  it('traz só os clientes com cotação não fechada, sem WhatsApp e opt-out fora, lendo a empresa da sessão', async () => {
    const result = await computeAudience(companyCtx(['admin']), segment({ periodo: null }))
    expect(result.incluidos.map((item) => item.id).sort()).toEqual(['a', 'b'])
    expect(result.exclusoes).toMatchObject({ foraFiltros: 1, semWhatsapp: 1, optOut: 1 })
    expect(mocks.loadUnclosed).toHaveBeenCalledWith(IDS.companyA, expect.objectContaining({ historico: expect.anything() }))
    expect(result.cotacaoCompraIgnorada).toBe(false)
  })

  it('o período por atalho é resolvido no dia do cálculo e os recortes valem na mesma cotação', async () => {
    const recent = await computeAudience(companyCtx(['admin']), segment({ periodo: { atalho: 'ultimos_30_dias' }, situacoes: ['perdida'], valor: { de: 10_000, ate: null } }))
    expect(recent.incluidos.map((item) => item.id).sort()).toEqual(['a', 'b'])
    const old = await computeAudience(companyCtx(['admin']), segment({ periodo: { atalho: 'ultimos_30_dias' } }))
    expect(old.clientes).toBe(2)
    mocks.loadUnclosed.mockResolvedValue(unclosedOf(quoteOf('a', { enviadaEm: new Date(NOW - 100 * 86_400_000) }), quoteOf('b')))
    const result = await computeAudience(companyCtx(['admin']), segment({ periodo: { atalho: 'ultimos_90_dias' } }))
    expect(result.incluidos.map((item) => item.id)).toEqual(['b'])
    const between = await computeAudience(companyCtx(['admin']), segment({ situacoes: ['vencida'] }))
    expect(between.clientes).toBe(0)
  })

  it('combina com os outros filtros e aparece na régua', async () => {
    const result = await computeAudience(companyCtx(['admin']), segment({ periodo: null }, { ufs: ['PR'] }))
    expect(result.incluidos.map((item) => item.id)).toEqual(['a'])
    // Sem a cotação: a e c (PR) → tira 1 (c). Sem a UF: a e b têm cotação → tira 1 (b).
    expect(result.porFiltro).toEqual({ cotacaoNaoFechada: 1, ufs: 1 })
  })

  it('sem o filtro, a cotação não é lida', async () => {
    await computeAudience(companyCtx(['admin']), { filiais: 'todas', filtros: {} } as never)
    expect(mocks.loadUnclosed).not.toHaveBeenCalled()
  })

  it('sem histórico de compras o resultado avisa que a saída por compra foi ignorada', async () => {
    mocks.availability.mockResolvedValue({ disponivel: false, configurada: false, motivo: 'Configure o histórico' })
    mocks.loadUnclosed.mockResolvedValue({ ...unclosedOf(quoteOf('a')), compraIgnorada: true })
    const result = await computeAudience(companyCtx(['admin']), segment({ periodo: null }))
    expect(result.cotacaoCompraIgnorada).toBe(true)
    expect(result.incluidos.map((item) => item.id)).toEqual(['a'])
  })

  it('a base preparada lê as cotações uma vez só para vários públicos prontos', async () => {
    const prepared = await prepareAudience(companyCtx(['admin']))
    mocks.loadUnclosed.mockClear()
    await evaluatePrepared(companyCtx(['admin']), prepared, segment({ periodo: null }))
    await evaluatePrepared(companyCtx(['admin']), prepared, segment({ periodo: { atalho: 'ultimos_90_dias' } }))
    expect(mocks.loadUnclosed).toHaveBeenCalledTimes(1)
  })
})

describe('"Cotação não fechada" no segmento, nos filtros aplicados e no resumo', () => {
  const filtros = { cotacaoNaoFechada: { periodo: { atalho: 'ultimos_90_dias' as const }, motivos: ['preco' as const], valor: { de: 10_000, ate: null } } }

  it('o schema da campanha aceita o filtro (ligado vazio também) e recusa recorte inválido', () => {
    const ok = (cotacaoNaoFechada: unknown) => segmentSchema.safeParse({ filiais: 'todas', filtros: { cotacaoNaoFechada } }).success
    expect(ok({})).toBe(true)
    expect(ok({ periodo: null })).toBe(true)
    expect(ok(filtros.cotacaoNaoFechada)).toBe(true)
    expect(ok(null)).toBe(true)
    expect(ok({ situacoes: ['aceita'] })).toBe(false)
    expect(ok({ valor: { de: 20, ate: 10 } })).toBe(false)
  })

  it('filtro ligado conta mesmo sem recortes; desligado (nulo) não conta; grupo e remoção', () => {
    expect(activeFilterKeys({ cotacaoNaoFechada: { periodo: null } })).toEqual(['cotacaoNaoFechada'])
    expect(activeFilterKeys({ cotacaoNaoFechada: null })).toEqual([])
    expect(filterGroupOf('cotacaoNaoFechada')).toBe('cotacao')
    expect(groupSummary(filtros, 'cotacao')).toEqual({ text: 'perdidas por Preço acima do esperado, últimos 90 dias, acima de R$ 10.000,00', count: 1 })
    expect(groupSummary({}, 'cotacao').count).toBe(0)
    expect(removeFilter({ ...filtros, ufs: ['PR'] }, 'cotacaoNaoFechada')).toEqual({ ufs: ['PR'] })
  })

  it('texto do filtro aplicado e resumo da campanha no formato da issue', () => {
    expect(filterText(filtros, 'cotacaoNaoFechada')).toEqual({ label: 'Cotação não fechada', value: 'perdidas por Preço acima do esperado, últimos 90 dias, acima de R$ 10.000,00' })
    expect(segmentSummary({ filiais: 'todas', filtros })).toBe('Todas as filiais · Cotação não fechada: perdidas por Preço acima do esperado, últimos 90 dias, acima de R$ 10.000,00')
  })
})
