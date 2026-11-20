import { describe, expect, it } from 'vitest'
import { campaignPhase, elapsedFraction, expectedPace, goalStatus, goalTiming, plannedFraction } from '@/features/campaigns/utils/goal-status'

/** 12:00 de Brasília do dia. */
const at = (day: string, time = '12:00') => new Date(`${day}T${time}:00-03:00`)
const periodo = { inicio: '2026-10-01', fim: '2026-10-30' }

describe('ritmo esperado e status das metas (issue #69)', () => {
  it('meta financeira de R$ 150.000,00 no dia 10 de 30: ritmo em 33%; R$ 60.000,00 = No ritmo, R$ 30.000,00 = Abaixo do ritmo', () => {
    const timing = goalTiming({ status: 'em_disparo', periodo }, at('2026-10-10'))
    expect(timing.phase).toBe('em_andamento')
    expect(elapsedFraction(periodo, '2026-10-10')).toBeCloseTo(1 / 3)
    const ritmoEsperado = expectedPace('financeira', 150_000, timing)
    expect(ritmoEsperado).toBe(50_000)
    expect(goalStatus({ manual: false, valor: 150_000, realizado: 60_000, ritmoEsperado }, timing.phase)).toBe('no_ritmo')
    expect(goalStatus({ manual: false, valor: 150_000, realizado: 30_000, ritmoEsperado }, timing.phase)).toBe('abaixo_ritmo')
  })

  it('acionamento compara com o que o plano de envio previa até agora (dia de hoje pela fração da janela)', () => {
    const plano = { total: 300, dias: [{ data: '2026-10-01', envios: 100, inicio: '08:00', fim: '18:00' }, { data: '2026-10-02', envios: 200, inicio: '08:00', fim: '18:00' }] }
    expect(plannedFraction(plano, at('2026-10-01', '07:00'))).toBe(0)
    expect(plannedFraction(plano, at('2026-10-02', '13:00'))).toBeCloseTo(200 / 300)
    expect(plannedFraction(plano, at('2026-10-05'))).toBe(1)
    const timing = goalTiming({ status: 'em_disparo', periodo, plano }, at('2026-10-02', '13:00'))
    expect(expectedPace('acionamento', 90, timing)).toBe(60)
    // Sem plano não há ritmo de acionamento.
    expect(expectedPace('acionamento', 90, goalTiming({ status: 'em_disparo', periodo }, at('2026-10-02')))).toBeNull()
  })

  it('não iniciada, atingida a qualquer momento e não atingida com o período encerrado (ou abortada)', () => {
    expect(campaignPhase('agendada', periodo, '2026-09-30')).toBe('nao_iniciada')
    expect(goalStatus({ manual: false, valor: 100, realizado: 0, ritmoEsperado: null }, 'nao_iniciada')).toBe('nao_iniciada')
    expect(goalStatus({ manual: false, valor: 100, realizado: 120, ritmoEsperado: 10 }, 'em_andamento')).toBe('atingida')
    expect(campaignPhase('concluida', periodo, '2026-10-31')).toBe('encerrada')
    expect(campaignPhase('concluida', periodo, '2026-10-20')).toBe('em_andamento')
    expect(campaignPhase('abortada', periodo, '2026-10-05')).toBe('encerrada')
    expect(goalStatus({ manual: false, valor: 100, realizado: 80, ritmoEsperado: null }, 'encerrada')).toBe('nao_atingida')
    // Ritmo só com a campanha em andamento.
    expect(expectedPace('financeira', 100, goalTiming({ status: 'concluida', periodo }, at('2026-11-02')))).toBeNull()
  })

  it('personalizadas: aguardando o realizado, atingida ou não atingida — sem ritmo', () => {
    expect(goalStatus({ manual: true, valor: 10, realizado: null, ritmoEsperado: null }, 'em_andamento')).toBe('aguardando')
    expect(goalStatus({ manual: true, valor: 10, realizado: 4, ritmoEsperado: null }, 'em_andamento')).toBeNull()
    expect(goalStatus({ manual: true, valor: 10, realizado: 10, ritmoEsperado: null }, 'em_andamento')).toBe('atingida')
    expect(goalStatus({ manual: true, valor: 10, realizado: 4, ritmoEsperado: null }, 'encerrada')).toBe('nao_atingida')
    expect(expectedPace(null, 10, goalTiming({ status: 'em_disparo', periodo }, at('2026-10-10')))).toBeNull()
  })

  it('campanha antiga sem período: sem ritmo e sem status de ritmo enquanto não encerra', () => {
    const timing = goalTiming({ status: 'em_disparo', periodo: null }, at('2026-10-10'))
    expect(timing.phase).toBeNull()
    expect(expectedPace('financeira', 100, timing)).toBeNull()
    expect(goalStatus({ manual: false, valor: 100, realizado: 50, ritmoEsperado: null }, timing.phase)).toBeNull()
  })
})
