import { describe, expect, it } from 'vitest'
import { buildSchedulePlan, effectiveWindow } from '@/features/campaigns/utils/schedule-plan'
import { messagingTierLimit } from '@/features/campaigns/utils/messaging-tier'

const brt = (iso: string) => new Date(`${iso}-03:00`)

describe('plano de envio (FR-056)', () => {
  it('janela padrão 08:30–17:30 e recorte ao horário comercial', () => {
    expect(effectiveWindow({ de: '08:30', ate: '17:30' })).toEqual({ de: 510, ate: 1050 })
    expect(effectiveWindow({ de: '06:00', ate: '20:00' })).toEqual({ de: 480, ate: 1080 })
    expect(effectiveWindow({ de: '19:00', ate: '20:00' })).toBeNull()
  })

  it('divide por dia, pula o fim de semana e indica quando o limite diário do canal prevalece', () => {
    // 540 min × 2/min = 1.080 > limite de 1.000 → limite diário prevalece
    const plan = buildSchedulePlan({ inicio: brt('2026-09-25T08:30:00'), janela: { de: '08:30', ate: '17:30' }, porMinuto: 2, total: 1500, limiteDiario: 1000 })
    expect(plan.limitante).toBe('limite_diario')
    expect(plan.dias.map((d) => [d.data, d.envios])).toEqual([['2026-09-25', 1000], ['2026-09-28', 500]])
    expect(plan.dias[0]!.limitante).toBe('limite_diario')
  })

  it('com janela curta a capacidade da janela prevalece', () => {
    const plan = buildSchedulePlan({ inicio: brt('2026-09-24T09:00:00'), janela: { de: '09:00', ate: '10:00' }, porMinuto: 8, total: 600, limiteDiario: 1000 })
    expect(plan.capacidadeDiaria).toBe(480)
    expect(plan.limitante).toBe('janela')
    expect(plan.dias.map((d) => d.envios)).toEqual([480, 120])
    expect(plan.dias[1]).toMatchObject({ data: '2026-09-25', inicio: '09:00', fim: '09:15' })
    expect(plan.terminoPrevisto).toBe(brt('2026-09-25T09:15:00').toISOString())
  })

  it('início depois da janela começa no próximo dia útil; velocidade limitada a 2–20', () => {
    const plan = buildSchedulePlan({ inicio: brt('2026-09-25T18:30:00'), janela: { de: '08:30', ate: '17:30' }, porMinuto: 50, total: 10, limiteDiario: 1000 })
    expect(plan.dias[0]!.data).toBe('2026-09-28')
    expect(plan.capacidadeDiaria).toBe(540 * 20)
  })

  it('sem limite (TIER_UNLIMITED) só a janela limita; limite maior que a janela não prevalece', () => {
    const free = buildSchedulePlan({ inicio: brt('2026-09-25T08:30:00'), janela: { de: '08:30', ate: '17:30' }, porMinuto: 20, total: 12000, limiteDiario: null })
    expect(free.limiteDiario).toBeNull()
    expect(free.limitante).toBe('janela')
    expect(free.dias[0]!.envios).toBe(540 * 20)
    const big = buildSchedulePlan({ inicio: brt('2026-09-25T08:30:00'), janela: { de: '08:30', ate: '17:30' }, porMinuto: 2, total: 1500, limiteDiario: 10000 })
    expect(big.limitante).toBe('janela')
    expect(big.dias.map((d) => d.envios)).toEqual([1080, 420])
  })

  it('tier da Meta → limite: TIER_<n>, TIER_<n>K, ilimitado e desconhecido', () => {
    expect(messagingTierLimit('TIER_250')).toBe(250)
    expect(messagingTierLimit('TIER_1K')).toBe(1000)
    expect(messagingTierLimit('TIER_2K')).toBe(2000)
    expect(messagingTierLimit('TIER_100K')).toBe(100000)
    expect(messagingTierLimit('TIER_UNLIMITED')).toBeNull()
    expect(messagingTierLimit('ALGO')).toBeUndefined()
    expect(messagingTierLimit(undefined)).toBeUndefined()
  })

})
