import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ graph: vi.fn() }))
vi.mock('@/features/whatsapp/meta/graph-client', () => ({ graphRequest: mocks.graph }))

import { fetchPricingAnalytics, parsePricingAnalytics, pricingAnalyticsFields, PRICING_NO_COST_WARNING, PRICING_RANGE_MESSAGE } from '@/features/whatsapp/meta/pricing-analytics'

const START = new Date('2026-11-01T03:00:00Z')
const END = new Date('2026-11-03T03:00:00Z')
const NOW = new Date('2026-11-05T12:00:00Z')

beforeEach(() => vi.clearAllMocks())

describe('pricing_analytics da Meta (ZC-37)', () => {
  it('fields: período em segundos, diário, filtrado pelos dígitos do número, por número e categoria', () => {
    expect(pricingAnalyticsFields(START, END, '554140000000')).toBe(
      'currency,pricing_analytics.start(1793502000).end(1793674800).granularity(DAILY).phone_numbers(["554140000000"]).dimensions(["PHONE","PRICING_CATEGORY"])',
    )
  })

  it('parse junta os pontos de todos os blocos, com o dia em ISO e a moeda', () => {
    const report = parsePricingAnalytics({
      currency: 'BRL',
      pricing_analytics: {
        data: [
          { data_points: [{ start: 1793502000, end: 1793588400, phone_number: '554140000000', pricing_category: 'MARKETING', volume: 10, cost: 3.5 }] },
          { data_points: [{ start: 1793588400, end: 1793674800, phone_number: '554140000000', pricing_category: 'UTILITY', volume: '2', cost: '0.1' }] },
        ],
      },
    })
    expect(report).toEqual({
      currency: 'BRL',
      warnings: [],
      points: [
        { start: '2026-11-01T03:00:00.000Z', end: '2026-11-02T03:00:00.000Z', phoneNumber: '554140000000', pricingCategory: 'MARKETING', volume: 10, cost: 3.5 },
        { start: '2026-11-02T03:00:00.000Z', end: '2026-11-03T03:00:00.000Z', phoneNumber: '554140000000', pricingCategory: 'UTILITY', volume: 2, cost: 0.1 },
      ],
    })
  })

  it('conta em crédito de parceiro (sem cost): custo desconhecido; corpo inesperado avisa', () => {
    const report = parsePricingAnalytics({ pricing_analytics: { data: [{ data_points: [{ start: 1793502000, pricing_category: 'MARKETING', volume: 4 }] }] } })
    expect(report.points[0]).toMatchObject({ volume: 4, cost: null })
    expect(report.warnings).toEqual([PRICING_NO_COST_WARNING])
    expect(parsePricingAnalytics({ currency: 'BRL' })).toEqual({ currency: null, points: [], warnings: ['A Meta não retornou dados de cobrança suficientes.'] })
  })

  it('consulta a WABA com o token do número e os dígitos do número de exibição', async () => {
    mocks.graph.mockResolvedValue({ ok: true, data: { currency: 'BRL', pricing_analytics: { data: [] } } })
    const result = await fetchPricingAnalytics({ wabaId: 'W1', token: 'tok', displayPhoneNumber: '+55 41 4000-0000', start: START, end: END, now: NOW })
    expect(result).toEqual({ ok: true, report: { currency: 'BRL', points: [], warnings: [] } })
    const [path, options] = mocks.graph.mock.calls[0]!
    expect(path).toBe('W1')
    expect(options).toMatchObject({ token: 'tok' })
    expect(options.query.fields).toContain('phone_numbers(["554140000000"])')
  })

  it('período além de 12 meses não consulta a Meta; erro da Graph volta como graph', async () => {
    const old = await fetchPricingAnalytics({ wabaId: 'W1', token: 't', displayPhoneNumber: '1', start: new Date('2025-10-01T00:00:00Z'), end: END, now: NOW })
    expect(old).toEqual({ ok: false, reason: 'out_of_range', message: PRICING_RANGE_MESSAGE })
    expect(mocks.graph).not.toHaveBeenCalled()
    mocks.graph.mockResolvedValue({ ok: false, error: { code: 'X', httpStatus: 500 } })
    expect(await fetchPricingAnalytics({ wabaId: 'W1', token: 't', displayPhoneNumber: '1', start: START, end: END, now: NOW })).toMatchObject({ ok: false, reason: 'graph' })
  })
})
