import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const CAMPAIGN_ID = 'c0000000000000000000000c'
const NUMBER_ID = 'abababababababababababab'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  campaign: null as Record<string, unknown> | null,
  number: null as Record<string, unknown> | null,
  rows: [] as Array<Record<string, unknown>>,
  shared: false,
  pricing: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/campaigns/services/campaign-service', () => ({
  findCampaign: vi.fn(async () => {
    if (!mocks.campaign) {
      const { DomainError } = await import('@/lib/auth/company-route')
      throw new DomainError(404, 'Campanha não encontrada', 'NOT_FOUND')
    }
    return mocks.campaign
  }),
}))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({ loadNumber: vi.fn(async () => mocks.number) }))
vi.mock('@/features/whatsapp/meta/pricing-analytics', async (original) => ({ ...(await original<object>()), fetchPricingAnalytics: mocks.pricing }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { aggregate: vi.fn(async () => mocks.rows) } }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { exists: vi.fn(async () => mocks.shared) } }))

import { getCampaignCost } from '@/features/campaigns/services/campaign-cost-service'
import { GET } from '@/app/api/[slug]/campaigns/[id]/cost/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const NOW = new Date('2026-11-10T15:00:00Z')
const day = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)
const row = (categoria: string | null, cobravel: boolean | null, registrada: boolean, total: number) => ({ _id: { campaignId: CAMPAIGN_ID, categoria, cobravel, registrada }, total })
const point = (start: string, category: string, volume: number, cost: number) => ({ start, phoneNumber: '554140000000', pricingCategory: category, volume, cost })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.campaign = {
    _id: CAMPAIGN_ID,
    whatsappNumberId: NUMBER_ID,
    template: { categoria: 'MARKETING' },
    disparo: { iniciadoEm: new Date('2026-11-05T13:00:00Z'), concluidoEm: new Date('2026-11-06T20:00:00Z') },
  }
  mocks.number = { id: NUMBER_ID, companyId: IDS.companyA, wabaId: 'W1', phoneNumberId: 'P1', accessToken: 'tok', displayPhoneNumber: '+55 41 4000-0000' }
  mocks.rows = [row('MARKETING', true, true, 40)]
  mocks.shared = false
  mocks.pricing.mockResolvedValue({ ok: true, report: { currency: 'BRL', warnings: [], points: [point('2026-11-05T03:00:00.000Z', 'MARKETING', 100, 50)] } })
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
})

describe('custo real da campanha (ZC-37)', () => {
  it('rateia o custo do número no período pelos entregues cobráveis da campanha; concluída há mais de 24 h não é parcial', async () => {
    const cost = await getCampaignCost(companyCtx(['admin']), CAMPAIGN_ID, NOW)
    // 40 de 100 mensagens de marketing cobradas no número × R$ 50.
    expect(cost).toMatchObject({ disponivel: true, motivo: null, custo: 20, moeda: 'BRL', parcial: false, compartilhado: false, avisos: [] })
    expect(cost.porCategoria).toEqual([{ categoria: 'MARKETING', entregues: 40, volumeNumero: 100, custoNumero: 50, custo: 20 }])
    // Período em Brasília: do dia do primeiro envio ao fim do dia da conclusão.
    expect(cost.periodo).toEqual({ inicio: '2026-11-05T03:00:00.000Z', fim: '2026-11-07T03:00:00.000Z' })
    const input = mocks.pricing.mock.calls[0]![0]
    expect(input).toMatchObject({ wabaId: 'W1', token: 'tok', displayPhoneNumber: '+55 41 4000-0000' })
    expect(day(input.start.toISOString())).toBe(day('2026-11-05T03:00:00Z'))
  })

  it('em andamento ou concluída há menos de 24 h é parcial; número em outra empresa é compartilhado', async () => {
    mocks.campaign = { ...mocks.campaign!, disparo: { iniciadoEm: new Date('2026-11-10T11:00:00Z'), concluidoEm: null } }
    mocks.shared = true
    const cost = await getCampaignCost(companyCtx(['admin']), CAMPAIGN_ID, NOW)
    expect(cost).toMatchObject({ parcial: true, compartilhado: true })
    mocks.campaign = { ...mocks.campaign!, disparo: { iniciadoEm: new Date('2026-11-10T11:00:00Z'), concluidoEm: new Date('2026-11-10T14:00:00Z') } }
    expect((await getCampaignCost(companyCtx(['admin']), CAMPAIGN_ID, NOW)).parcial).toBe(true)
  })

  it('destinatário sem cobrança registrada conta na categoria do template; não cobrável fica fora', async () => {
    mocks.campaign = { ...mocks.campaign!, template: { categoria: 'UTILITY' } }
    mocks.rows = [row(null, null, false, 10), row('MARKETING', false, true, 30)]
    mocks.pricing.mockResolvedValue({ ok: true, report: { currency: 'BRL', warnings: [], points: [point('2026-11-05T03:00:00.000Z', 'UTILITY', 20, 2)] } })
    const cost = await getCampaignCost(companyCtx(['admin']), CAMPAIGN_ID, NOW)
    expect(cost.porCategoria).toEqual([{ categoria: 'UTILITY', entregues: 10, volumeNumero: 20, custoNumero: 2, custo: 1 }])
  })

  it('antes do primeiro envio, número removido ou sem número de exibição: indisponível com o motivo, sem consultar a Meta', async () => {
    mocks.campaign = { ...mocks.campaign!, disparo: { iniciadoEm: null, concluidoEm: null } }
    expect(await getCampaignCost(companyCtx(['admin']), CAMPAIGN_ID, NOW)).toMatchObject({ disponivel: false, motivo: 'O custo aparece depois dos primeiros envios.', custo: null })
    mocks.campaign = { ...mocks.campaign!, disparo: { iniciadoEm: new Date('2026-11-05T13:00:00Z'), concluidoEm: null } }
    mocks.number = null
    expect(await getCampaignCost(companyCtx(['admin']), CAMPAIGN_ID, NOW)).toMatchObject({ disponivel: false, motivo: 'O número de envio da campanha foi removido: a Meta não pode ser consultada.' })
    mocks.number = { id: NUMBER_ID, companyId: IDS.companyA, wabaId: 'W1', accessToken: 'tok', displayPhoneNumber: null }
    expect((await getCampaignCost(companyCtx(['admin']), CAMPAIGN_ID, NOW)).disponivel).toBe(false)
    expect(mocks.pricing).not.toHaveBeenCalled()
  })

  it('crédito de parceiro ou fora dos 12 meses: custo indisponível com o motivo', async () => {
    const aviso = 'A Meta não informa o custo desta conta (crédito de parceiro).'
    mocks.pricing.mockResolvedValue({ ok: true, report: { currency: 'BRL', warnings: [aviso], points: [{ ...point('2026-11-05T03:00:00.000Z', 'MARKETING', 100, 0), cost: null }] } })
    expect(await getCampaignCost(companyCtx(['admin']), CAMPAIGN_ID, NOW)).toMatchObject({ disponivel: false, custo: null, motivo: aviso, avisos: [aviso] })
    mocks.pricing.mockResolvedValue({ ok: false, reason: 'out_of_range', message: 'A Meta só informa custos dos últimos 12 meses.' })
    expect(await getCampaignCost(companyCtx(['admin']), CAMPAIGN_ID, NOW)).toMatchObject({ disponivel: false, motivo: 'A Meta só informa custos dos últimos 12 meses.' })
  })

  it('falha da Meta → 502 COST_REPORT_UNAVAILABLE pela rota', async () => {
    mocks.pricing.mockResolvedValue({ ok: false, reason: 'graph', error: { code: 'X', httpStatus: 500 } })
    const res = await GET(new NextRequest('http://x'), { params: Promise.resolve({ slug: 'acme', id: CAMPAIGN_ID }) })
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({ code: 'COST_REPORT_UNAVAILABLE', error: 'Não foi possível obter o custo real na Meta.' })
  })

  it('rota: sem dashboard.campaigns.costs → 403; slug inexistente ou sem acesso → 404; fora do escopo → 404', async () => {
    const params = { params: Promise.resolve({ slug: 'acme', id: CAMPAIGN_ID }) }
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await GET(new NextRequest('http://x'), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await GET(new NextRequest('http://x'), params)).status).toBe(404)
    mocks.campaign = null
    expect((await GET(new NextRequest('http://x'), params)).status).toBe(404)
    mocks.campaign = { _id: CAMPAIGN_ID, whatsappNumberId: NUMBER_ID, template: null, disparo: { iniciadoEm: null } }
    const res = await GET(new NextRequest('http://x'), params)
    expect(res.status).toBe(200)
  })
})
