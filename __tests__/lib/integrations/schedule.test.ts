import { describe, expect, it } from 'vitest'
import {
  describeSchedule,
  isOutsideWindow,
  isOutsideWindowAt,
  nextRunAt,
  scheduleSignature,
  validateSchedule,
  type Schedule,
} from '@/lib/integrations/schedule'

/** Brasília = UTC-3 (sem horário de verão). */
const brt = (iso: string) => new Date(`${iso}-03:00`)

describe('nextRunAt (issue #604)', () => {
  it('diário: mesmo dia quando o horário ainda não passou em Brasília', () => {
    // 10:00 BRT de 22/09 → 17:30 BRT do mesmo dia.
    expect(nextRunAt({ type: 'daily', time: '17:30' }, brt('2026-09-22T10:00:00')).toISOString()).toBe(
      '2026-09-22T20:30:00.000Z',
    )
  })

  it('diário: pula para o dia seguinte quando o horário já passou (estritamente depois)', () => {
    expect(nextRunAt({ type: 'daily', time: '17:30' }, brt('2026-09-22T17:30:00')).toISOString()).toBe(
      '2026-09-23T20:30:00.000Z',
    )
  })

  it('diário: interpreta o horário em Brasília mesmo quando já é outro dia em UTC', () => {
    // 22:00 BRT de 22/09 = 01:00 UTC de 23/09 → 08:00 BRT de 23/09.
    expect(nextRunAt({ type: 'daily', time: '08:00' }, brt('2026-09-22T22:00:00')).toISOString()).toBe(
      '2026-09-23T11:00:00.000Z',
    )
  })

  it('intervalo: alinhado a uma grade fixa, igual em qualquer instância', () => {
    const from = new Date('2026-09-22T12:07:31.000Z')
    expect(nextRunAt({ type: 'interval', minutes: 5 }, from).toISOString()).toBe('2026-09-22T12:10:00.000Z')
    expect(nextRunAt({ type: 'interval', minutes: 5 }, new Date('2026-09-22T12:10:00.000Z')).toISOString()).toBe(
      '2026-09-22T12:15:00.000Z',
    )
  })

  it('semanal: próximo dia permitido, atravessando o fim de semana', () => {
    // Sexta 25/09/2026 às 19:00 BRT, somente segundas às 09:00 → segunda 28/09.
    expect(nextRunAt({ type: 'weekly', days: [1], time: '09:00' }, brt('2026-09-25T19:00:00')).toISOString()).toBe(
      '2026-09-28T12:00:00.000Z',
    )
  })

  it('mensal: dia 31 vira o último dia de meses curtos', () => {
    expect(nextRunAt({ type: 'monthly', day: 31, time: '06:00' }, brt('2027-02-10T00:00:00')).toISOString()).toBe(
      '2027-02-28T09:00:00.000Z',
    )
  })

  it('mensal: vira o ano quando o dia de dezembro já passou', () => {
    expect(nextRunAt({ type: 'monthly', day: 1, time: '00:00' }, brt('2026-12-15T00:00:00')).toISOString()).toBe(
      '2027-01-01T03:00:00.000Z',
    )
  })
})

describe('janela de horário (ZC-64)', () => {
  const window = { start: '08:00', end: '18:00' }
  const everyTwoHours: Schedule = { type: 'interval', minutes: 120, window }
  /** Horário de Brasília (`YYYY-MM-DDTHH:mm`) de um instante. */
  const brtLabel = (date: Date) => new Date(date.getTime() - 3 * 3_600_000).toISOString().slice(0, 16)

  it('a cada 2 horas das 08:00 às 18:00: 08, 10, 12, 14, 16 e 18, e depois 08:00 do dia seguinte', () => {
    const runs: string[] = []
    let from = brt('2026-09-22T07:00:00')
    for (let i = 0; i < 7; i++) {
      from = nextRunAt(everyTwoHours, from)
      runs.push(brtLabel(from))
    }
    expect(runs).toEqual([
      '2026-09-22T08:00',
      '2026-09-22T10:00',
      '2026-09-22T12:00',
      '2026-09-22T14:00',
      '2026-09-22T16:00',
      '2026-09-22T18:00',
      '2026-09-23T08:00',
    ])
  })

  it('fora da janela, a próxima é a abertura seguinte (madrugada, depois do fim, fim de semana)', () => {
    expect(brtLabel(nextRunAt(everyTwoHours, brt('2026-09-22T18:00:00')))).toBe('2026-09-23T08:00')
    expect(brtLabel(nextRunAt(everyTwoHours, brt('2026-09-22T03:00:00')))).toBe('2026-09-22T08:00')
    // Sábado 26/09 às 20:00 → domingo 27/09 às 08:00: a janela não olha o dia da semana.
    expect(brtLabel(nextRunAt(everyTwoHours, brt('2026-09-26T20:00:00')))).toBe('2026-09-27T08:00')
    // Dentro da janela, fora da grade: o próximo passo da grade que começa no "Das".
    expect(brtLabel(nextRunAt(everyTwoHours, brt('2026-09-22T09:59:00')))).toBe('2026-09-22T10:00')
  })

  it('a grade recomeça no "Das" todo dia, mesmo quando o intervalo não divide o dia', () => {
    const seven: Schedule = { type: 'interval', minutes: 7 * 60, window }
    expect(brtLabel(nextRunAt(seven, brt('2026-09-22T08:00:00')))).toBe('2026-09-22T15:00')
    expect(brtLabel(nextRunAt(seven, brt('2026-09-22T15:00:00')))).toBe('2026-09-23T08:00')
    const ninety: Schedule = { type: 'interval', minutes: 90, window }
    // 08:00, 09:30, …, 15:30, 17:00 — 18:30 passaria do fim da janela.
    expect(brtLabel(nextRunAt(ninety, brt('2026-09-22T15:30:00')))).toBe('2026-09-22T17:00')
    expect(brtLabel(nextRunAt(ninety, brt('2026-09-22T17:00:00')))).toBe('2026-09-23T08:00')
  })

  it('diário, semanal e mensal com horário dentro da janela calculam igual ao agendamento sem janela', () => {
    const from = brt('2026-09-25T19:00:00')
    const cases: Schedule[] = [
      { type: 'daily', time: '09:00' },
      { type: 'weekly', days: [1], time: '09:00' },
      { type: 'monthly', day: 10, time: '09:00' },
    ]
    for (const schedule of cases) {
      expect(nextRunAt({ ...schedule, window }, from).toISOString()).toBe(nextRunAt(schedule, from).toISOString())
    }
  })

  it('validação: recusa combinações sem execução e janelas inválidas', () => {
    expect(validateSchedule({ type: 'daily', time: '07:00', window })).toBe(
      'O horário 07:00 está fora da janela (08:00 às 18:00). Ajuste o horário ou a janela.',
    )
    expect(validateSchedule({ type: 'weekly', days: [1], time: '18:01', window })).toMatch(/fora da janela/)
    expect(validateSchedule({ type: 'daily', time: '12:00', window: { start: '18:00', end: '08:00' } })).toMatch(
      /depois do início/,
    )
    expect(validateSchedule({ type: 'daily', time: '08:00', window: { start: '08:00', end: '08:00' } })).toMatch(
      /depois do início/,
    )
    expect(validateSchedule({ type: 'interval', minutes: 24 * 60, window })).toMatch(/menor que 24 horas/)
    expect(validateSchedule({ type: 'interval', minutes: 60, window: { start: '', end: '18:00' } })).toMatch(
      /início da janela/,
    )
    expect(validateSchedule({ type: 'interval', minutes: 60, window: { start: '08:00', end: '24:00' } })).toMatch(
      /fim da janela/,
    )
    expect(validateSchedule({ type: 'daily', time: '18:00', window })).toBeNull()
    expect(validateSchedule({ type: 'monthly', day: 5, time: '08:00', window })).toBeNull()
    expect(validateSchedule(everyTwoHours)).toBeNull()
    // Sem janela, intervalo de dias continua válido.
    expect(validateSchedule({ type: 'interval', minutes: 2 * 24 * 60 })).toBeNull()
  })

  it('o resumo mostra a janela; sem janela o texto não muda', () => {
    expect(describeSchedule(everyTwoHours)).toBe('A cada 2 horas, das 08:00 às 18:00')
    expect(describeSchedule({ type: 'daily', time: '09:00', window })).toBe('Todos os dias às 09:00, das 08:00 às 18:00')
    expect(describeSchedule({ type: 'interval', minutes: 120 })).toBe('A cada 2 horas')
  })

  it('a assinatura sem janela é a mesma de antes; com janela muda e distingue janelas', () => {
    expect(scheduleSignature({ type: 'interval', minutes: 120 })).toBe('interval:120')
    expect(scheduleSignature(everyTwoHours)).toBe('interval:120|08:00-18:00')
    expect(scheduleSignature(everyTwoHours)).not.toBe(
      scheduleSignature({ type: 'interval', minutes: 120, window: { start: '09:00', end: '18:00' } }),
    )
  })

  it('isOutsideWindow: extremos contam como dentro; sem janela nunca está fora', () => {
    expect(isOutsideWindow(everyTwoHours, brt('2026-09-22T08:00:00'))).toBe(false)
    expect(isOutsideWindow(everyTwoHours, brt('2026-09-22T18:00:00'))).toBe(false)
    expect(isOutsideWindow(everyTwoHours, brt('2026-09-22T18:01:00'))).toBe(true)
    expect(isOutsideWindow(everyTwoHours, brt('2026-09-22T07:59:00'))).toBe(true)
    expect(isOutsideWindowAt({ type: 'interval', minutes: 120 }, 3 * 60)).toBe(false)
  })
})

describe('validateSchedule / describeSchedule / scheduleSignature', () => {
  it('rejeita horários e parâmetros inválidos com mensagens em pt-BR', () => {
    expect(validateSchedule({ type: 'daily', time: '25:00' })).toMatch(/horário válido/)
    expect(validateSchedule({ type: 'interval', minutes: 0 })).toMatch(/intervalo/)
    expect(validateSchedule({ type: 'weekly', days: [], time: '08:00' })).toMatch(/dia da semana/)
    expect(validateSchedule({ type: 'monthly', day: 32, time: '08:00' })).toMatch(/dia do mês/)
    expect(validateSchedule({ type: 'daily', time: '08:00' })).toBeNull()
  })

  it('descreve os agendamentos de forma legível', () => {
    expect(describeSchedule({ type: 'interval', minutes: 5 })).toBe('A cada 5 minutos')
    expect(describeSchedule({ type: 'interval', minutes: 120 })).toBe('A cada 2 horas')
    expect(describeSchedule({ type: 'daily', time: '17:30' })).toBe('Todos os dias às 17:30')
    expect(describeSchedule({ type: 'weekly', days: [5, 1, 2, 3, 4], time: '08:00' })).toBe('De segunda a sexta às 08:00')
    expect(describeSchedule({ type: 'weekly', days: [1, 3], time: '08:00' })).toBe('Segunda e Quarta às 08:00')
    expect(describeSchedule({ type: 'monthly', day: 10, time: '06:00' })).toBe('Todo dia 10 do mês às 06:00')
  })

  it('a assinatura ignora a ordem dos dias e muda quando o agendamento muda', () => {
    expect(scheduleSignature({ type: 'weekly', days: [3, 1], time: '08:00' })).toBe(
      scheduleSignature({ type: 'weekly', days: [1, 3], time: '08:00' }),
    )
    expect(scheduleSignature({ type: 'daily', time: '08:00' })).not.toBe(scheduleSignature({ type: 'daily', time: '09:00' }))
  })
})
