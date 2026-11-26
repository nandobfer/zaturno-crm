import { describe, expect, it } from 'vitest'
import { addMonthsBr, billingWindow, dailyWindow, monthlyWindow, weeklyWindow } from '@/features/company-plan/utils/cycle'

// Horários em Brasília (UTC−3).
const br = (text: string) => new Date(`${text}-03:00`)

describe('ciclo do plano da empresa (ZC-12)', () => {
  it('entrada no dia 31: vira no último dia dos meses curtos e volta ao 31 nos longos (contado sempre da entrada)', () => {
    const desde = br('2026-01-31T10:00:00')
    expect(addMonthsBr(desde, 1).toISOString()).toBe(br('2026-02-28T10:00:00').toISOString())
    expect(addMonthsBr(desde, 2).toISOString()).toBe(br('2026-03-31T10:00:00').toISOString())
    expect(addMonthsBr(desde, 3).toISOString()).toBe(br('2026-04-30T10:00:00').toISOString())
    expect(addMonthsBr(br('2027-01-31T10:00:00'), 13).toISOString()).toBe(br('2028-02-29T10:00:00').toISOString())
  })

  it('entrada nos dias 29 e 30: fevereiro vira no último dia', () => {
    expect(addMonthsBr(br('2026-01-29T08:00:00'), 1).toISOString()).toBe(br('2026-02-28T08:00:00').toISOString())
    expect(addMonthsBr(br('2026-01-30T08:00:00'), 1).toISOString()).toBe(br('2026-02-28T08:00:00').toISOString())
    expect(addMonthsBr(br('2026-01-30T08:00:00'), 2).toISOString()).toBe(br('2026-03-30T08:00:00').toISOString())
  })

  it('o dia do mês segue Brasília, não o UTC (entrada às 22 h do dia 30 = dia 31 em UTC)', () => {
    const desde = br('2026-04-30T22:00:00')
    expect(addMonthsBr(desde, 1).toISOString()).toBe(br('2026-05-30T22:00:00').toISOString())
  })

  it('ciclo mensal atual contém o agora', () => {
    const desde = br('2026-01-31T10:00:00')
    const window = monthlyWindow(desde, br('2026-03-15T00:00:00'))
    expect(window.inicio.toISOString()).toBe(br('2026-02-28T10:00:00').toISOString())
    expect(window.fim.toISOString()).toBe(br('2026-03-31T10:00:00').toISOString())
    expect(monthlyWindow(desde, br('2026-02-28T10:00:00')).inicio.toISOString()).toBe(br('2026-02-28T10:00:00').toISOString())
    expect(monthlyWindow(desde, br('2026-02-28T09:59:59')).inicio.toISOString()).toBe(desde.toISOString())
  })

  it('janela de 24 h a partir do horário de entrada', () => {
    const desde = br('2026-11-01T14:30:00')
    const window = dailyWindow(desde, br('2026-11-03T09:00:00'))
    expect(window.inicio.toISOString()).toBe(br('2026-11-02T14:30:00').toISOString())
    expect(window.fim.toISOString()).toBe(br('2026-11-03T14:30:00').toISOString())
  })

  it('janela de 7 dias contada desde a entrada (ZC-50): o limite vira exatamente 7 × 24 h depois', () => {
    const desde = br('2026-11-01T14:30:00')
    const first = weeklyWindow(desde, br('2026-11-08T14:29:59'))
    expect(first.inicio.toISOString()).toBe(desde.toISOString())
    expect(first.fim.toISOString()).toBe(br('2026-11-08T14:30:00').toISOString())
    const second = weeklyWindow(desde, br('2026-11-08T14:30:00'))
    expect(second.inicio.toISOString()).toBe(br('2026-11-08T14:30:00').toISOString())
    expect(second.fim.toISOString()).toBe(br('2026-11-15T14:30:00').toISOString())
    // Antes da entrada (troca de plano no futuro do relógio): a primeira janela.
    expect(weeklyWindow(desde, br('2026-10-30T00:00:00')).inicio.toISOString()).toBe(desde.toISOString())
  })

  it('vigência: um mês no mensal e um ano no anual, renovando em sequência', () => {
    const desde = br('2026-01-15T09:00:00')
    expect(billingWindow(desde, 'mensal', br('2026-03-20T00:00:00')).fim.toISOString()).toBe(br('2026-04-15T09:00:00').toISOString())
    expect(billingWindow(desde, 'anual', br('2026-03-20T00:00:00')).fim.toISOString()).toBe(br('2027-01-15T09:00:00').toISOString())
    expect(billingWindow(desde, 'anual', br('2027-02-01T00:00:00')).inicio.toISOString()).toBe(br('2027-01-15T09:00:00').toISOString())
  })
})
