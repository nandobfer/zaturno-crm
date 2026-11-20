import { beforeEach, describe, expect, it, vi } from 'vitest'

type Send = { em: Date; status: string; validaAte?: Date | null }
type QuoteRow = { _id: string; leadId: string; clientId: string; total: number; itens: Array<{ productId?: string | null; offerId?: string | null }>; envios: Send[] }
type ProposalRow = { quoteId: string; validaAte: Date; substituidaEm: Date | null; envios: Send[] }
type LeadRow = { _id: string; etapa: string; ultimaMovimentacaoEm: Date; motivoPerda: string | null }

const mocks = vi.hoisted(() => ({
  quotes: [] as unknown[],
  accepted: [] as unknown[],
  proposals: [] as unknown[],
  leads: [] as unknown[],
  offers: [] as unknown[],
  quoteFind: vi.fn(),
  proposalFind: vi.fn(),
  availability: vi.fn(),
  lastMonths: vi.fn(),
  quoteExists: vi.fn(),
  proposalExists: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Quote', () => ({
  Quote: {
    find: (filter: { status?: string }) => {
      mocks.quoteFind(filter)
      return chain(() => (filter.status === 'aceita' ? mocks.accepted : mocks.quotes))
    },
    exists: mocks.quoteExists,
  },
}))
vi.mock('@/lib/db/models/Proposal', () => ({
  Proposal: {
    find: (filter: unknown) => {
      mocks.proposalFind(filter)
      return chain(() => mocks.proposals)
    },
    exists: mocks.proposalExists,
  },
}))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: () => chain(() => mocks.leads) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: () => chain(() => mocks.offers) } }))
vi.mock('@/features/purchase-history/services/purchase-history-service', () => ({
  purchaseHistoryAvailability: mocks.availability,
  lastPurchaseMonths: mocks.lastMonths,
}))

import { companyHasSentQuote, loadUnclosedQuotes } from '@/features/unclosed-quotes/services/unclosed-quotes-service'

const ID = (n: number) => String(n).padStart(24, '0')
const COMPANY = ID(1)
const NOW = new Date('2026-11-11T15:00:00.000Z')
const day = (value: string) => new Date(`${value}T15:00:00.000Z`)

const quote = (n: number, patch: Partial<QuoteRow> = {}): QuoteRow => ({
  _id: ID(1000 + n),
  leadId: ID(2000 + n),
  clientId: ID(3000 + n),
  total: 1000 * n,
  itens: [{ productId: ID(9000 + n) }],
  envios: [{ em: day('2026-09-01'), status: 'enviada', validaAte: day('2026-09-15') }],
  ...patch,
})
const lead = (n: number, etapa = 'prospeccao', patch: Partial<LeadRow> = {}): LeadRow => ({ _id: ID(2000 + n), etapa, ultimaMovimentacaoEm: day('2026-08-20'), motivoPerda: null, ...patch })
const proposal = (n: number, patch: Partial<ProposalRow> = {}): ProposalRow => ({ quoteId: ID(1000 + n), validaAte: day('2026-09-20'), substituidaEm: null, envios: [{ em: day('2026-09-02'), status: 'enviada' }], ...patch })

const load = async (options: Parameters<typeof loadUnclosedQuotes>[1] = {}) => loadUnclosedQuotes(COMPANY, { now: NOW, ...options })
const ids = (data: Awaited<ReturnType<typeof load>>) => [...data.porCliente.values()].flat().map((item) => item.quoteId).sort()

beforeEach(() => {
  vi.clearAllMocks()
  mocks.quotes = []
  mocks.accepted = []
  mocks.proposals = []
  mocks.leads = []
  mocks.offers = []
  mocks.availability.mockResolvedValue({ disponivel: true, context: { source: { id: ID(77) } } })
  mocks.lastMonths.mockResolvedValue(new Map())
  mocks.quoteExists.mockResolvedValue(null)
  mocks.proposalExists.mockResolvedValue(null)
})

describe('cotações não fechadas: envio e validade (loadUnclosedQuotes)', () => {
  it('cotação enviada direto: Vencida com a data do envio e, Perdida, com o motivo do lead', async () => {
    mocks.quotes = [quote(1), quote(2)]
    mocks.leads = [lead(1), lead(2, 'perdido', { ultimaMovimentacaoEm: day('2026-09-20'), motivoPerda: 'Comprou de concorrente' })]
    const data = await load()
    expect(data.porCliente.get(ID(3001))![0]).toMatchObject({ situacao: 'vencida', enviadaEm: day('2026-09-01'), total: 1000, productIds: [ID(9001)] })
    expect(data.porCliente.get(ID(3002))![0]).toMatchObject({ situacao: 'perdida', motivo: 'concorrente' })
  })

  it('cotação nunca enviada, ou só com envio que falhou, não conta', async () => {
    mocks.quotes = [quote(1, { envios: [] }), quote(2, { envios: [{ em: day('2026-09-01'), status: 'falha', validaAte: day('2026-09-15') }] })]
    mocks.leads = [lead(1, 'perdido', { ultimaMovimentacaoEm: day('2026-09-20') }), lead(2, 'perdido', { ultimaMovimentacaoEm: day('2026-09-20') })]
    expect(ids(await load())).toEqual([])
  })

  it('enviada só dentro de proposta: conta, com a data do envio e a validade da proposta', async () => {
    mocks.quotes = [quote(1, { envios: [] })]
    mocks.proposals = [proposal(1, { validaAte: day('2026-09-25'), envios: [{ em: day('2026-09-02'), status: 'entregue' }] })]
    mocks.leads = [lead(1)]
    const data = await load()
    expect(data.porCliente.get(ID(3001))![0]).toMatchObject({ situacao: 'vencida', enviadaEm: day('2026-09-02'), validaAte: day('2026-09-25') })
  })

  it('proposta substituída: vale a validade da versão vigente (enviada por último)', async () => {
    mocks.quotes = [quote(1, { envios: [] })]
    mocks.proposals = [
      proposal(1, { validaAte: day('2026-09-10'), substituidaEm: day('2026-09-05'), envios: [{ em: day('2026-09-02'), status: 'enviada' }] }),
      proposal(1, { validaAte: day('2026-12-31'), envios: [{ em: day('2026-09-06'), status: 'enviada' }] }),
    ]
    mocks.leads = [lead(1)]
    // A vigente ainda não venceu: a cotação não é Vencida (a substituída não decide).
    expect(ids(await load())).toEqual([])
  })

  it('proposta substituída e nenhuma vigente enviada: vale a última enviada', async () => {
    mocks.quotes = [quote(1, { envios: [] })]
    mocks.proposals = [proposal(1, { validaAte: day('2026-09-10'), substituidaEm: day('2026-09-05') })]
    mocks.leads = [lead(1)]
    expect(ids(await load())).toEqual([ID(1001)])
  })

  it('o envio mais recente decide a validade: cotação reenviada depois da proposta usa o prazo do reenvio', async () => {
    mocks.quotes = [quote(1, { envios: [{ em: day('2026-10-20'), status: 'enviada', validaAte: day('2026-12-20') }] })]
    mocks.proposals = [proposal(1, { validaAte: day('2026-09-20') })]
    mocks.leads = [lead(1)]
    expect(ids(await load())).toEqual([])
  })

  it('sem prazo no envio, vale o fim da oferta mais próxima entre os itens', async () => {
    mocks.quotes = [quote(1, { envios: [{ em: day('2026-09-01'), status: 'enviada', validaAte: null }], itens: [{ productId: ID(9001), offerId: ID(500) }, { productId: ID(9002), offerId: ID(501) }] })]
    mocks.offers = [
      { _id: ID(500), ativa: true, vigencia: { fim: day('2026-10-30') } },
      { _id: ID(501), ativa: true, vigencia: { fim: day('2026-09-30') } },
    ]
    mocks.leads = [lead(1)]
    const data = await load()
    expect(data.porCliente.get(ID(3001))![0]).toMatchObject({ situacao: 'vencida', validaAte: day('2026-09-30') })
  })

  it('sem nenhuma validade e com o lead em andamento não conta; Perdido conta', async () => {
    mocks.quotes = [quote(1, { envios: [{ em: day('2026-09-01'), status: 'enviada', validaAte: null }] }), quote(2, { envios: [{ em: day('2026-09-01'), status: 'enviada', validaAte: null }] })]
    mocks.leads = [lead(1), lead(2, 'perdido', { ultimaMovimentacaoEm: day('2026-09-20') })]
    expect(ids(await load())).toEqual([ID(1002)])
  })

  it('lead reaberto (cotações canceladas ou lead de volta ao andamento dentro da validade) não conta', async () => {
    mocks.quotes = [quote(1, { envios: [{ em: day('2026-11-01'), status: 'enviada', validaAte: day('2026-12-30') }] })]
    mocks.leads = [lead(1, 'lead', { ultimaMovimentacaoEm: day('2026-11-05') })]
    expect(ids(await load())).toEqual([])
  })
})

describe('cotações não fechadas: o cliente sai da visão', () => {
  beforeEach(() => {
    mocks.quotes = [quote(1)]
    mocks.leads = [lead(1)]
  })

  it('converteu uma cotação depois do envio: sai; antes do envio: continua', async () => {
    mocks.accepted = [{ clientId: ID(3001), aceitaEm: day('2026-09-10') }]
    expect(ids(await load())).toEqual([])
    mocks.accepted = [{ clientId: ID(3001), aceitaEm: day('2026-08-10') }]
    expect(ids(await load())).toEqual([ID(1001)])
  })

  it('compra no mês do envio ou depois: sai; em mês anterior: continua (histórico mensal)', async () => {
    mocks.lastMonths.mockResolvedValue(new Map([[ID(3001), '2026-09']]))
    expect(ids(await load())).toEqual([])
    mocks.lastMonths.mockResolvedValue(new Map([[ID(3001), '2026-08']]))
    expect(ids(await load())).toEqual([ID(1001)])
  })

  it('sem histórico de compras: só a saída por conversão vale e o resultado avisa', async () => {
    mocks.availability.mockResolvedValue({ disponivel: false, configurada: false, motivo: 'sem fonte' })
    mocks.lastMonths.mockResolvedValue(new Map([[ID(3001), '2026-10']]))
    const data = await load()
    expect(data.compraIgnorada).toBe(true)
    expect(ids(data)).toEqual([ID(1001)])
    expect(mocks.lastMonths).not.toHaveBeenCalled()
  })

  it('a saída vale por cotação: a mais antiga sai e a enviada depois da compra continua', async () => {
    mocks.quotes = [quote(1, { clientId: ID(3001), _id: ID(1001) }), quote(1, { _id: ID(1011), leadId: ID(2011), clientId: ID(3001), envios: [{ em: day('2026-10-15'), status: 'enviada', validaAte: day('2026-10-30') }] })]
    mocks.leads = [lead(1), { _id: ID(2011), etapa: 'prospeccao', ultimaMovimentacaoEm: day('2026-10-01'), motivoPerda: null }]
    mocks.lastMonths.mockResolvedValue(new Map([[ID(3001), '2026-09']]))
    expect(ids(await load())).toEqual([ID(1011)])
  })
})

describe('cotações não fechadas: empresa e escopo', () => {
  it('filtra sempre pela empresa e, quando pedido, pelos clientes; lista vazia de clientes não consulta nada', async () => {
    mocks.quotes = [quote(1)]
    mocks.leads = [lead(1)]
    await load({ clientIds: [ID(3001)] })
    expect(mocks.quoteFind.mock.calls[0]![0]).toMatchObject({ companyId: COMPANY, status: 'aberta', clientId: { $in: [expect.anything()] } })
    expect(mocks.proposalFind.mock.calls[0]![0]).toMatchObject({ companyId: COMPANY })
    mocks.quoteFind.mockClear()
    const empty = await load({ clientIds: [] })
    expect(empty.porCliente.size).toBe(0)
    expect(mocks.quoteFind).not.toHaveBeenCalled()
  })

  it('a empresa toda: sem filtro de cliente, mas com a empresa', async () => {
    await load()
    const filter = mocks.quoteFind.mock.calls[0]![0] as Record<string, unknown>
    expect(filter.companyId).toBe(COMPANY)
    expect(filter).not.toHaveProperty('clientId')
  })

  it('companyHasSentQuote: cotação ou proposta com envio que chegou; senão falso (o público pronto some)', async () => {
    expect(await companyHasSentQuote(COMPANY)).toBe(false)
    mocks.proposalExists.mockResolvedValue({ _id: 'x' })
    expect(await companyHasSentQuote(COMPANY)).toBe(true)
    expect(mocks.quoteExists.mock.calls[0]![0]).toMatchObject({ companyId: COMPANY, envios: { $elemMatch: { status: { $ne: 'falha' } } } })
  })
})
