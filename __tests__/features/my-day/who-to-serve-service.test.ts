import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'
import { findChain, matchesFilter } from '../../helpers/mongo-filter'
import { IDS, companyCtx } from '../../helpers/auth'

const SELLER = IDS.user

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  clients: [] as Array<Record<string, unknown>>,
  overdue: [] as Array<import('mongoose').Types.ObjectId>,
  classificador: null as null | { classes: unknown[] },
  campaigns: [] as Array<Record<string, unknown>>,
  recipients: [] as Array<Record<string, unknown>>,
}))

vi.mock('@/features/visits/services/visit-settings-service', () => ({ getVisitSettings: async () => ({ ativo: false, raioMetros: 300, checkinAtrasado: false, ciclo: { alta: 15, media: 30, baixa: 60, sem_compra: 90 }, motivosSemVenda: [], formulario: [], lembreteTemplate: null }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
/** O avaliador dos testes não conhece `$expr`: o filtro aproximado da recompra vira "tem compra" e a regra exata (em memória) decide. */
function withoutExpr(filter: unknown): unknown {
  if (Array.isArray(filter)) return filter.map(withoutExpr)
  if (!filter || typeof filter !== 'object' || filter instanceof Date || '_bsontype' in (filter as object)) return filter
  return Object.fromEntries(Object.entries(filter as Record<string, unknown>).filter(([key]) => key !== '$expr').map(([key, value]) => [key, withoutExpr(value)]))
}
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: (filter: Record<string, unknown>) => findChain(() => mocks.clients, withoutExpr(filter) as Record<string, unknown>),
    countDocuments: async (filter: Record<string, unknown>) => mocks.clients.filter((doc) => matchesFilter(doc, withoutExpr(filter) as Record<string, unknown>)).length,
  },
}))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: (filter: Record<string, unknown>) => findChain(() => mocks.campaigns, filter) } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({
  CampaignRecipient: { distinct: async (_field: string, filter: Record<string, unknown>) => [...new Set(mocks.recipients.filter((doc) => matchesFilter(doc, filter)).map((doc) => doc.clientId))] },
}))
vi.mock('@/features/clients/services/portfolio-service', () => ({
  myPortfolioFilter: async () => ({ companyId: new Types.ObjectId(IDS.companyA), vendedorId: new Types.ObjectId(SELLER) }),
  openLeads: async () => new Map(),
}))
vi.mock('@/features/clients/services/purchase-status-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/clients/services/purchase-status-service')>()),
  getPurchaseRules: async () => ({ empresa: { ativoMeses: 6, inativoMeses: 12 }, filiais: new Map() }),
}))
vi.mock('@/features/classificador/services/settings-store', () => ({ activeClassificador: async () => mocks.classificador }))
vi.mock('@/features/portfolios/services/settings-service', () => ({ getReturnSettings: async () => ({ ativa: true, diasSemContato: 90, diasAviso: 15 }) }))
vi.mock('@/features/agenda/services/client-next-step', () => ({ clientsWithOverdueTasks: async () => mocks.overdue }))

import { listWhoToServe } from '@/features/my-day/services/who-to-serve-service'
import { GET as whoToServeRoute } from '@/app/api/[slug]/my-day/who-to-serve/route'
import { AuthorizationError } from '@/lib/auth/errors'

const NOW = new Date('2026-10-26T12:00:00Z')
const monthsAgo = (months: number) => new Date(NOW.getTime() - months * 30.5 * 86_400_000)
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)

function client(razaoSocial: string, overrides: Record<string, unknown> = {}) {
  const row = {
    _id: new Types.ObjectId(),
    companyId: new Types.ObjectId(IDS.companyA),
    razaoSocial,
    cidade: 'Cascavel',
    uf: 'PR',
    filialId: null,
    vendedorId: new Types.ObjectId(SELLER),
    ultimaCompraEm: monthsAgo(1),
    carteiraContatoEm: daysAgo(1),
    importancia: { nivel: 'media', ordem: 1, faturamento12m: 1000 },
    frequenciaCompra12mDias: null,
    frequenciaCompra24mDias: null,
    classificador: null,
    ...overrides,
  }
  mocks.clients.push(row)
  return row
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = []
  mocks.overdue = []
  mocks.classificador = null
  mocks.campaigns = []
  mocks.recipients = []
})

describe('Quem atender hoje (issue #90)', () => {
  it('cliente Em risco aparece com o motivo "Em risco" (critério 3); cliente em dia não aparece', async () => {
    client('Em dia')
    client('Esfriando', { ultimaCompraEm: monthsAgo(8) })
    const result = await listWhoToServe(companyCtx(['vendedor']), NOW)
    expect(result.total).toBe(1)
    expect(result.itens[0]).toMatchObject({ razaoSocial: 'Esfriando', motivos: [{ tipo: 'em_risco' }] })
  })

  it('tarefa atrasada e perto do Bolsão; os de mais motivos vêm primeiro', async () => {
    const late = client('Atrasada')
    client('Bolsão', { carteiraContatoEm: daysAgo(80), ultimaCompraEm: daysAgo(80) })
    client('Dois motivos', { ultimaCompraEm: monthsAgo(8), carteiraContatoEm: daysAgo(80) })
    mocks.overdue = [late._id]
    const result = await listWhoToServe(companyCtx(['vendedor']), NOW)
    expect(result.itens.map((item) => item.razaoSocial)).toEqual(['Dois motivos', 'Atrasada', 'Bolsão'])
    expect(result.itens[2]!.motivos).toEqual([{ tipo: 'volta_ao_bolsao', dias: 10 }])
  })

  it('Momento de recompra pelo ritmo de compra, mesmo com o Classificador desligado', async () => {
    client('No prazo', { ultimaCompraEm: daysAgo(30), frequenciaCompra12mDias: 30 })
    client('Pelo ritmo de 24 meses', { ultimaCompraEm: daysAgo(55), frequenciaCompra24mDias: 60 })
    client('Cedo demais', { ultimaCompraEm: daysAgo(10), frequenciaCompra12mDias: 30 })
    client('Sem ritmo', { ultimaCompraEm: daysAgo(30) })
    const result = await listWhoToServe(companyCtx(['vendedor']), NOW)
    expect(result.itens.map((item) => [item.razaoSocial, item.motivos.map((reason) => reason.tipo)])).toEqual([
      ['Pelo ritmo de 24 meses', ['momento_recompra']],
      ['No prazo', ['momento_recompra']],
    ])
  })

  it('com o Classificador ligado: o rótulo dele também vale como recompra e entra "Indicado pelo Classificador"', async () => {
    client('Recompra', { classificador: { recompra: 'momento' } })
    const indicado = client('Indicado')
    mocks.campaigns = [{ _id: new Types.ObjectId(), companyId: new Types.ObjectId(IDS.companyA), status: 'em_disparo' }]
    mocks.recipients = [{ companyId: new Types.ObjectId(IDS.companyA), campaignId: mocks.campaigns[0]!._id, clientId: indicado._id, status: 'enviado', classificador: { motivo: 'familia' } }]
    expect((await listWhoToServe(companyCtx(['vendedor']), NOW)).total).toBe(0)
    mocks.classificador = { classes: [] }
    const result = await listWhoToServe(companyCtx(['vendedor']), NOW)
    expect(Object.fromEntries(result.itens.map((item) => [item.razaoSocial, item.motivos.map((reason) => reason.tipo)]))).toEqual({ Recompra: ['momento_recompra'], Indicado: ['indicado_classificador'] })
  })

  it('carteira grande: os mais prioritários entram mesmo além do limite de leitura', async () => {
    for (let index = 0; index < 520; index += 1) client(`Risco ${index}`, { ultimaCompraEm: monthsAgo(8), importancia: { nivel: 'baixa', ordem: 3, faturamento12m: 1 } })
    const late = client('Atrasada e em risco', { ultimaCompraEm: monthsAgo(8), importancia: { nivel: 'baixa', ordem: 3, faturamento12m: 1 } })
    client('Em risco alta', { ultimaCompraEm: monthsAgo(9), importancia: { nivel: 'alta', ordem: 0, faturamento12m: 9 } })
    mocks.overdue = [late._id]
    const result = await listWhoToServe(companyCtx(['vendedor']), NOW)
    expect(result.itens.slice(0, 2).map((item) => item.razaoSocial)).toEqual(['Atrasada e em risco', 'Em risco alta'])
    expect(result.itens).toHaveLength(20)
    expect(result.total).toBe(522)
  })

  it('sem a Minha carteira, 403', async () => {
    await expect(listWhoToServe(companyCtx(['financeiro']), NOW)).rejects.toMatchObject({ status: 403 })
  })
})

describe('GET /api/{slug}/my-day/who-to-serve', () => {
  it('404 para slug inexistente/sem acesso, 403 sem o Meu dia e 200', async () => {
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    const req = () => new NextRequest('http://x/api/acme/my-day/who-to-serve')
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404, 'Não encontrado'))
    expect((await whoToServeRoute(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['financeiro']))
    expect((await whoToServeRoute(req(), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await whoToServeRoute(req(), params)).status).toBe(200)
  })
})
