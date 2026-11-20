import { describe, expect, it } from 'vitest'
import { appointmentInputSchema, appointmentRescheduleSchema, END_BEFORE_START_MESSAGE } from '@/features/agenda/schemas'
import { brasiliaInstant, weekDays } from '@/features/agenda/utils/brasilia-time'
import { layoutDay, shiftedSlot, slotAt } from '@/features/agenda/utils/layout'
import { dueLabel, nextStepParts } from '@/features/agenda/utils/format'

const base = { tipo: 'reuniao', clientId: '666666666666666666666666', data: '2026-10-23', inicio: '14:00', fim: '15:00' }

describe('compromisso: fim depois do início (critério 5)', () => {
  it('fim antes ou igual ao início não passa e o erro fica no campo Fim', () => {
    for (const fim of ['13:00', '14:00']) {
      const result = appointmentInputSchema.safeParse({ ...base, fim })
      expect(result.success).toBe(false)
      expect(result.error!.issues).toEqual([expect.objectContaining({ path: ['fim'], message: END_BEFORE_START_MESSAGE })])
    }
    expect(appointmentRescheduleSchema.safeParse({ data: base.data, inicio: '10:00', fim: '09:45' }).success).toBe(false)
  })

  it('fim depois do início passa', () => {
    expect(appointmentInputSchema.safeParse(base).success).toBe(true)
  })
})

describe('utilitários da Agenda', () => {
  it('converte dia e hora de Brasília para UTC e monta a semana de segunda a domingo', () => {
    expect(brasiliaInstant('2026-10-23', '14:00').toISOString()).toBe('2026-10-23T17:00:00.000Z')
    expect(weekDays('2026-10-23')).toEqual(['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25'])
  })

  it('arrastar encaixa de 15 em 15 minutos, mantém a duração e não sai da grade', () => {
    expect(shiftedSlot('14:00', '15:00', 37)).toEqual({ inicio: '14:30', fim: '15:30' })
    expect(shiftedSlot('07:00', '08:00', -300)).toEqual({ inicio: '06:00', fim: '07:00' })
    expect(shiftedSlot('20:00', '21:30', 300)).toEqual({ inicio: '20:30', fim: '22:00' })
    expect(slotAt(48 * 3 + 20, 48)).toBe('09:15')
  })

  it('compromissos que se sobrepõem ficam lado a lado', () => {
    const layout = layoutDay([
      { id: 'a', inicio: '09:00', fim: '10:00' },
      { id: 'b', inicio: '09:30', fim: '10:30' },
      { id: 'c', inicio: '11:00', fim: '12:00' },
    ])
    expect(layout.get('a')).toEqual({ lane: 0, lanes: 2 })
    expect(layout.get('b')).toEqual({ lane: 1, lanes: 2 })
    expect(layout.get('c')).toEqual({ lane: 0, lanes: 1 })
  })

  it('textos do prazo e do próximo passo', () => {
    expect(dueLabel('2026-10-20', '2026-10-21')).toBe('Venceu ontem')
    expect(dueLabel('2026-10-21', '2026-10-21')).toBe('Hoje')
    expect(dueLabel('2026-10-30', '2026-10-21')).toBe('30/10/2026')
    expect(nextStepParts({ compromisso: { tipoNome: 'Reunião', cor: 'azul', data: '2026-10-23', inicio: '14:00' }, tarefasAbertas: 2, tarefaAtrasada: false })).toEqual({
      compromisso: 'Reunião · 23/10, 14h',
      tarefas: '2 tarefas abertas',
      atrasada: false,
      vazio: false,
    })
    expect(nextStepParts({ compromisso: null, tarefasAbertas: 3, tarefaAtrasada: true }).tarefas).toBe('Tarefa atrasada')
    expect(nextStepParts({ compromisso: null, tarefasAbertas: 0, tarefaAtrasada: false }).vazio).toBe(true)
  })
})
