import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: {} }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn() }) }))

import { reconcileReport, registeredBucketOf, type RegisteredBucket } from '@/features/whatsapp/costs/meta-real-cost'
import { estimateCost, type SentGroup } from '@/features/whatsapp/costs/estimate'
import type { PricingPoint } from '@/features/whatsapp/meta/pricing-analytics'

/**
 * Fixture explícita do `pricing_analytics` real da empresa `zaturno` consultado em 26/11/2026 (ZC-62, issue #131):
 * WABA brasileira com dias às 03:00Z e o número de teste da Meta (+1 555) com dias às 08:00Z (fuso do Pacífico).
 */
const point = (start: string, end: string, pricingCategory: string, volume: number, cost: number | null): PricingPoint => ({ start, end, phoneNumber: null, pricingCategory, volume, cost })
const BR = [
  point('2026-11-23T03:00:00.000Z', '2026-11-24T03:00:00.000Z', 'SERVICE', 21, 0),
  point('2026-11-23T03:00:00.000Z', '2026-11-24T03:00:00.000Z', 'UTILITY', 2, 0.07),
  point('2026-11-24T03:00:00.000Z', '2026-11-25T03:00:00.000Z', 'SERVICE', 17, 0),
  point('2026-11-25T03:00:00.000Z', '2026-11-26T03:00:00.000Z', 'SERVICE', 3, 0),
  point('2026-11-25T03:00:00.000Z', '2026-11-26T03:00:00.000Z', 'MARKETING', 3, 0.9651),
  point('2026-11-26T03:00:00.000Z', '2026-11-27T03:00:00.000Z', 'SERVICE', 4, 0),
]
const TEST_NUMBER = [
  point('2026-11-25T08:00:00.000Z', '2026-11-26T08:00:00.000Z', 'SERVICE', 20, 0),
  point('2026-11-25T08:00:00.000Z', '2026-11-26T08:00:00.000Z', 'MARKETING', 1, 0),
  point('2026-11-24T08:00:00.000Z', '2026-11-25T08:00:00.000Z', 'SERVICE', 37, 0),
  point('2026-11-24T08:00:00.000Z', '2026-11-25T08:00:00.000Z', 'UTILITY', 1, 0),
]
const report = (points: PricingPoint[]) => ({ points, warnings: [] })
const bucket = (em: string, categoria: string, total: number, cobravel = false): RegisteredBucket => ({ em, categoria, total, cobravel })
// Dois dias depois do último ponto: tudo já consolidado pela Meta.
const CONSOLIDATED = new Date('2026-11-29T12:00:00.000Z')

describe('conciliação do custo real com o registro de envios (reconcileReport)', () => {
  it('caso da ZC-62: o real (R$ 1,04) vem das 5 mensagens fora do registro; a Marketing do número de teste não foi cobrada', () => {
    const br = reconcileReport(report(BR), [bucket('2026-11-26T15:00:00.000Z', 'SERVICE', 4)], CONSOLIDATED)!
    const test = reconcileReport(report(TEST_NUMBER), [bucket('2026-11-25T23:30:00.000Z', 'MARKETING', 1, true), bucket('2026-11-25T17:30:00.000Z', 'SERVICE', 20)], CONSOLIDATED)!
    expect(br.foraDoRegistro).toEqual({ mensagens: 5, micros: 1_035_100 })
    expect(br.naoCobradas).toBe(0)
    expect(test.foraDoRegistro).toEqual({ mensagens: 0, micros: 0 })
    expect(test.naoCobradas).toBe(1)
    expect(br.porCategoria.MARKETING).toEqual({ mensagens: 3, micros: 965_100 })

    // Estimado do registro (1 Marketing cobrável + 24 sem pricing) fica abaixo do real, e a diferença é explicada.
    const sent = (over: Partial<SentGroup>): SentGroup => ({ origem: 'agente', whatsappNumberId: 'n', phoneNumberId: 'p', template: false, templateCategoria: null, registrada: false, categoria: null, cobravel: null, entregue: true, dia: '2026-11-25', total: 1, ...over })
    const estimate = estimateCost([sent({ origem: 'manual', template: true, templateCategoria: 'MARKETING', registrada: true, categoria: 'MARKETING', cobravel: true }), sent({ total: 24 })], {
      entries: [{ item: 'MARKETING', valor: 0.3217, vigenteDesde: new Date('2026-11-25T03:00:00.000Z'), createdAt: new Date('2026-11-25T17:27:43.573Z') }],
    })
    const realMicros = Object.values(br.porCategoria).reduce((sum, row) => sum + row.micros, 0)
    expect(realMicros).toBe(1_035_100)
    expect(estimate.totalMicros).toBe(321_700)
    expect(realMicros).toBeGreaterThan(estimate.totalMicros)
    expect(estimate.aConfirmar).toBe(24)
  })

  it('agrupa pelo intervalo do ponto no fuso da WABA, não pelo dia de Brasília', () => {
    // 26/11 07:00Z ainda é o dia 25/11 da WABA do Pacífico (ponto 25/11 08:00Z → 26/11 08:00Z).
    const result = reconcileReport(report([point('2026-11-25T08:00:00.000Z', '2026-11-26T08:00:00.000Z', 'MARKETING', 2, 0.6434)]), [bucket('2026-11-26T07:00:00.000Z', 'MARKETING', 1, true)], CONSOLIDATED)!
    expect(result.foraDoRegistro).toEqual({ mensagens: 1, micros: 321_700 })
    const outside = reconcileReport(report([point('2026-11-25T08:00:00.000Z', '2026-11-26T08:00:00.000Z', 'MARKETING', 2, 0.6434)]), [bucket('2026-11-26T08:00:00.000Z', 'MARKETING', 1, true)])!
    expect(outside.foraDoRegistro).toEqual({ mensagens: 2, micros: 643_400 })
  })

  it('volumes iguais não geram excedente; categoria diferente não casa', () => {
    const points = [point('2026-11-25T03:00:00.000Z', '2026-11-26T03:00:00.000Z', 'MARKETING', 3, 0.9651)]
    expect(reconcileReport(report(points), [bucket('2026-11-25T12:00:00.000Z', 'marketing', 3, true)])!.foraDoRegistro).toEqual({ mensagens: 0, micros: 0 })
    expect(reconcileReport(report(points), [bucket('2026-11-25T12:00:00.000Z', 'UTILITY', 3, true)])!.foraDoRegistro.mensagens).toBe(3)
  })

  it('custo 0 num ponto ainda em consolidação (terminou há menos de 24 h) não vira "a Meta não cobrou"', () => {
    const registered = [bucket('2026-11-25T23:30:00.000Z', 'MARKETING', 1, true)]
    // Consulta 26/11 20:00Z: o ponto do dia 25 da WABA terminou às 26/11 08:00Z (12 h antes) e ainda pode ser cobrado.
    expect(reconcileReport(report(TEST_NUMBER), registered, new Date('2026-11-26T20:00:00.000Z'))!.naoCobradas).toBe(0)
    expect(reconcileReport(report(TEST_NUMBER), registered, new Date('2026-11-27T08:00:00.000Z'))!.naoCobradas).toBe(1)
  })

  it('ponto com volume e sem custo (crédito de parceiro): sem conciliação', () => {
    expect(reconcileReport(report([point('2026-11-25T03:00:00.000Z', '2026-11-26T03:00:00.000Z', 'MARKETING', 1, null)]), [])).toBeNull()
  })
})

describe('categoria efetiva do registro (registeredBucketOf)', () => {
  const em = '2026-11-25T12:00:00.000Z'
  const cases = [
    { nome: 'cobrança informada cobrável', raw: { template: true, templateCategoria: 'MARKETING', registrada: true, categoria: 'marketing', cobravel: true }, categoria: 'MARKETING', cobravel: true },
    { nome: 'cobrança informada gratuita (serviço)', raw: { template: false, templateCategoria: null, registrada: true, categoria: 'SERVICE', cobravel: false }, categoria: 'SERVICE', cobravel: false },
    { nome: 'cobrança informada sem categoria, template', raw: { template: true, templateCategoria: 'UTILITY', registrada: true, categoria: null, cobravel: true }, categoria: 'UTILITY', cobravel: true },
    { nome: 'template sem cobrança', raw: { template: true, templateCategoria: 'utility', registrada: false, categoria: null, cobravel: null }, categoria: 'UTILITY', cobravel: true },
    { nome: 'template sem cobrança e sem categoria', raw: { template: true, templateCategoria: null, registrada: false, categoria: null, cobravel: null }, categoria: 'NAO_INFORMADA', cobravel: true },
    { nome: 'texto livre sem cobrança (na franquia)', raw: { template: false, templateCategoria: null, registrada: false, categoria: null, cobravel: null }, categoria: 'SERVICE', cobravel: false },
  ] as const

  it.each(cases)('$nome: mesma classificação do estimado', ({ raw, categoria, cobravel }) => {
    const result = registeredBucketOf({ em, total: 2, ...raw })
    expect(result).toEqual({ em, categoria, cobravel, total: 2 })
    const estimate = estimateCost([{ origem: 'agente', whatsappNumberId: 'n', phoneNumberId: 'p', entregue: true, dia: '2026-11-25', total: 2, ...raw }], {
      entries: [{ item: categoria === 'NAO_INFORMADA' ? 'MARKETING' : categoria, valor: 0.1, vigenteDesde: new Date('2026-01-01T03:00:00.000Z'), createdAt: new Date('2026-01-01T03:00:00.000Z') }],
    })
    // O que a conciliação trata como cobrável é exatamente o que o estimado cobra.
    expect(estimate.cobraveis > 0).toBe(cobravel)
  })
})
