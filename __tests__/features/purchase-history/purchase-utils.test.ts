import { describe, expect, it } from 'vitest'
import { addMonths, currentMonth, formatMonth, parseMonth, windowStart } from '@/features/purchase-history/utils/months'
import { matchesPurchaseRule, matchesPurchaseRules, resolvePurchaseRules, rulePeriods, type ClientPurchases } from '@/features/purchase-history/utils/purchase-rules'
import { evaluateAudience, type AudienceClient } from '@/features/campaigns/utils/audience'

describe('janela de meses (Brasília)', () => {
  it('"últimos N meses" = o mês corrente (parcial) e os N−1 anteriores, virando o ano', () => {
    const now = new Date('2026-02-10T12:00:00.000Z')
    expect(currentMonth(now)).toBe('2026-02')
    expect(windowStart(3, now)).toBe('2025-12')
    expect(windowStart(12, now)).toBe('2025-03')
    expect(windowStart(24, now)).toBe('2024-03')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
  })

  it('o mês corrente é o de Brasília (01h UTC do dia 1º ainda é o mês anterior)', () => {
    expect(currentMonth(new Date('2026-11-01T01:00:00.000Z'))).toBe('2026-10')
  })

  it('mês da planilha: mm/aaaa ou aaaa-mm; inválido vira null', () => {
    expect(parseMonth('9/2026')).toBe('2026-09')
    expect(parseMonth('2026-09')).toBe('2026-09')
    expect(parseMonth('13/2026')).toBeNull()
    expect(parseMonth('setembro')).toBeNull()
    expect(formatMonth('2026-09')).toBe('09/2026')
  })
})


describe('regras de compra', () => {
  const compras: ClientPurchases = { 6: { p1: 3, p2: 12 }, 12: { p1: 8, p2: 20 } }

  it('Comprou: qualquer um dos produtos; a mínima vale por produto, sozinho no período', () => {
    expect(matchesPurchaseRule(compras, { tipo: 'comprou', productIds: ['p1', 'p3'], periodoMeses: 6, quantidadeMinima: null })).toBe(true)
    expect(matchesPurchaseRule(compras, { tipo: 'comprou', productIds: ['p1'], periodoMeses: 6, quantidadeMinima: 5 })).toBe(false)
    // p1 (3) + p2 (12) somariam 15, mas só p2 atinge 10 sozinho.
    expect(matchesPurchaseRule(compras, { tipo: 'comprou', productIds: ['p1', 'p2'], periodoMeses: 6, quantidadeMinima: 10 })).toBe(true)
    expect(matchesPurchaseRule(compras, { tipo: 'comprou', productIds: ['p1', 'p2'], periodoMeses: 6, quantidadeMinima: 13 })).toBe(false)
  })

  it('Não comprou inclui o cliente sem histórico; várias regras valem juntas (E)', () => {
    expect(matchesPurchaseRule(undefined, { tipo: 'nao_comprou', productIds: ['p1'], periodoMeses: 3, quantidadeMinima: null })).toBe(true)
    expect(matchesPurchaseRule(compras, { tipo: 'nao_comprou', productIds: ['p3'], periodoMeses: 12, quantidadeMinima: null })).toBe(true)
    const rules = [
      { tipo: 'comprou' as const, productIds: ['p2'], periodoMeses: 12 as const, quantidadeMinima: null },
      { tipo: 'nao_comprou' as const, productIds: ['p1'], periodoMeses: 6 as const, quantidadeMinima: null },
    ]
    expect(matchesPurchaseRules(compras, rules)).toBe(false)
    expect(matchesPurchaseRules({ 12: { p2: 1 } }, rules)).toBe(true)
    expect(rulePeriods(rules)).toEqual([6, 12])
  })

  it('o atalho "Produtos da campanha" vira os produtos atuais; campanha sem produtos: Comprou ninguém, Não comprou todos', () => {
    const [comprou, naoComprou] = resolvePurchaseRules(
      [
        { tipo: 'comprou', produtos: { atalho: 'campanha' }, periodoMeses: 12, quantidadeMinima: 2 },
        { tipo: 'nao_comprou', produtos: { atalho: 'campanha' }, periodoMeses: 12, quantidadeMinima: 2 },
      ],
      [],
    )
    expect(comprou).toEqual({ tipo: 'comprou', productIds: [], periodoMeses: 12, quantidadeMinima: 2 })
    // Mínima não vale em "Não comprou".
    expect(naoComprou!.quantidadeMinima).toBeNull()
    expect(matchesPurchaseRule(compras, comprou!)).toBe(false)
    expect(matchesPurchaseRule(compras, naoComprou!)).toBe(true)
    expect(resolvePurchaseRules([{ tipo: 'comprou', produtos: { atalho: 'campanha' }, periodoMeses: 6 }], ['p2'])[0]!.productIds).toEqual(['p2'])
  })
})

describe('público com o filtro "Compra de produtos"', () => {
  const client = (id: string, overrides: Partial<AudienceClient> = {}): AudienceClient => ({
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
    ...overrides,
  })

  it('as regras entram em "Fora dos filtros"; o segmento (base da demanda) inclui quem fica fora do envio', () => {
    const clients = [client('comprou', { compras: { 12: { p1: 4 } } }), client('sem-historico'), client('opt', { optOut: true, compras: { 12: { p1: 1 } } }), client('sem-zap', { contatos: [], compras: { 12: { p1: 2 } } })]
    const result = evaluateAudience(clients, { filiais: 'todas', filtros: {}, regrasCompra: [{ tipo: 'comprou', productIds: ['p1'], periodoMeses: 12, quantidadeMinima: null }] })
    expect(result.incluidos.map((item) => item.id)).toEqual(['comprou'])
    expect(result.exclusoes).toMatchObject({ foraFiltros: 1, semWhatsapp: 1, optOut: 1 })
    expect(result.noSegmento.map((item) => item.id)).toEqual(['comprou', 'opt', 'sem-zap'])
  })

  it('sem regras resolvidas (histórico indisponível), o filtro não muda o público', () => {
    const result = evaluateAudience([client('a'), client('b')], { filiais: 'todas', filtros: {}, regrasCompra: null })
    expect(result.clientes).toBe(2)
  })
})
