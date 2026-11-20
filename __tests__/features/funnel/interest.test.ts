import { describe, expect, it } from 'vitest'
import { effectiveInterest } from '@/features/funnel/utils/interest'

const now = new Date('2026-09-26T12:00:00Z')
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000)
const base = { stored: 3, etapa: 'lead' as const, respondeuEm: daysAgo(1), hasOpenQuote: false, ultimaMovimentacaoEm: daysAgo(1), now }

describe('interesse efetivo (FR-029)', () => {
  it('0 para opt-out ou quem nunca respondeu', () => {
    expect(effectiveInterest({ ...base, etapa: 'opt_out' })).toBe(0)
    expect(effectiveInterest({ ...base, respondeuEm: null, stored: 5 })).toBe(0)
  })

  it('mínimo 1 se respondeu', () => {
    expect(effectiveInterest({ ...base, stored: 0 })).toBe(1)
  })

  it('mínimo 4 com cotação aberta', () => {
    expect(effectiveInterest({ ...base, stored: 2, hasOpenQuote: true })).toBe(4)
    expect(effectiveInterest({ ...base, stored: 5, hasOpenQuote: true })).toBe(5)
  })

  it('teto 3 após 7 dias e 2 após 14 dias sem movimentação (na exibição)', () => {
    expect(effectiveInterest({ ...base, stored: 5, ultimaMovimentacaoEm: daysAgo(8) })).toBe(3)
    expect(effectiveInterest({ ...base, stored: 5, hasOpenQuote: true, ultimaMovimentacaoEm: daysAgo(15) })).toBe(2)
    expect(effectiveInterest({ ...base, stored: 5, ultimaMovimentacaoEm: daysAgo(7) })).toBe(5)
  })
})
