import { describe, expect, it } from 'vitest'
import { periodFor, resolvePeriod } from '@/lib/payments/period'
import { addMonthsBr } from '@/features/company-plan/utils/cycle'

describe('período pago das assinaturas (ZC-23)', () => {
  it('usa as datas do gateway quando vêm; sem elas, calcula pela âncora', () => {
    const inicio = new Date('2026-11-10T00:00:00Z')
    const fim = new Date('2026-12-10T00:00:00Z')
    expect(resolvePeriod({ anchor: new Date('2026-01-01T00:00:00Z'), ciclo: 'mensal', at: new Date(), inicio, fim })).toEqual({ inicio, fim })
    const anchor = new Date('2026-11-05T15:00:00Z')
    expect(resolvePeriod({ anchor, ciclo: 'mensal', at: new Date('2026-11-05T15:00:00Z') })).toEqual({ inicio: anchor, fim: addMonthsBr(anchor, 1) })
  })

  it('âncora no dia 31 atravessa mês curto sem encadear: cada janela é âncora + k meses', () => {
    const anchor = new Date('2027-01-31T15:00:00Z')
    const feb = periodFor(anchor, 'mensal', new Date('2027-03-01T00:00:00Z'))
    expect(feb.inicio).toEqual(addMonthsBr(anchor, 1))
    expect(feb.fim).toEqual(addMonthsBr(anchor, 2))
    expect(feb.fim.toISOString().startsWith('2027-03-31')).toBe(true)
  })

  it('anual: passos de 12 meses', () => {
    const anchor = new Date('2026-11-05T15:00:00Z')
    const second = periodFor(anchor, 'anual', new Date('2027-12-01T00:00:00Z'))
    expect(second).toEqual({ inicio: addMonthsBr(anchor, 12), fim: addMonthsBr(anchor, 24) })
  })
})
