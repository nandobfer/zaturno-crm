import { describe, expect, it } from 'vitest'
import { addBusinessDays, businessMinutesBetween, isBusinessTime } from '@/features/conversations/utils/business-time'
import { classifyConversation, mostUrgent, slaMinutesElapsed } from '@/features/conversations/utils/queues'

// Horários em Brasília (UTC−3) escritos em UTC: 11:00Z = 08:00 BRT.
const brt = (iso: string) => new Date(`${iso}-03:00`)

describe('horário comercial (seg–sex 08–18, America/Sao_Paulo)', () => {
  it('conta só minutos dentro do expediente', () => {
    expect(businessMinutesBetween(brt('2026-09-21T09:00:00'), brt('2026-09-21T10:30:00'))).toBe(90)
    expect(businessMinutesBetween(brt('2026-09-21T17:30:00'), brt('2026-09-22T08:30:00'))).toBe(60)
    expect(businessMinutesBetween(brt('2026-09-21T06:00:00'), brt('2026-09-21T07:59:00'))).toBe(0)
  })

  it('pula fim de semana', () => {
    // sexta 17:00 → segunda 09:00 = 60 + 60
    expect(businessMinutesBetween(brt('2026-09-25T17:00:00'), brt('2026-09-28T09:00:00'))).toBe(120)
    expect(isBusinessTime(brt('2026-09-26T10:00:00'))).toBe(false)
  })

  it('addBusinessDays soma dias úteis', () => {
    expect(addBusinessDays(brt('2026-09-25T10:00:00'), 1).toISOString()).toBe(brt('2026-09-28T10:00:00').toISOString())
  })
})

describe('filas do atendimento (FR-045/FR-046)', () => {
  const now = brt('2026-09-24T15:00:00')
  const base = {
    responsavelId: 'u1',
    assumidaEm: brt('2026-09-24T09:00:00'),
    vez: 'cliente' as const,
    primeiraRespostaPendenteDesde: null,
    janelaExpiraEm: brt('2026-09-25T09:00:00'),
    ultimaMensagemEm: brt('2026-09-24T14:00:00'),
    ultimaInteracaoClienteEm: brt('2026-09-24T09:00:00'),
    hasOpenQuote: false,
  }

  it('SLA de 60 minutos comerciais conta só depois de assumida', () => {
    const pendente = { ...base, vez: 'nos' as const, primeiraRespostaPendenteDesde: brt('2026-09-24T08:00:00'), assumidaEm: brt('2026-09-24T13:30:00') }
    expect(slaMinutesElapsed(pendente, now)).toBe(90)
    expect(classifyConversation(pendente, now)).toContain('sla_estourado')
    expect(slaMinutesElapsed({ ...pendente, responsavelId: null }, now)).toBeNull()
  })

  it('janela expirando em até 2 h e janela fechada com cotação aberta', () => {
    expect(classifyConversation({ ...base, janelaExpiraEm: brt('2026-09-24T16:30:00') }, now)).toContain('janela_expirando')
    expect(classifyConversation({ ...base, janelaExpiraEm: brt('2026-09-24T10:00:00'), hasOpenQuote: true }, now)).toContain('janela_fechada_cotacao')
  })

  it('abandonada (vez nossa há mais de 2 dias úteis) não conta como parada', () => {
    const flags = classifyConversation({ ...base, vez: 'nos', ultimaInteracaoClienteEm: brt('2026-09-18T10:00:00'), ultimaMensagemEm: brt('2026-09-18T10:00:00') }, now)
    expect(flags).toContain('abandonada')
    expect(flags).not.toContain('parada')
  })

  it('parada: 3+ dias corridos sem mensagem', () => {
    expect(classifyConversation({ ...base, ultimaMensagemEm: brt('2026-09-20T10:00:00') }, now)).toContain('parada')
  })

  it('sem responsável com cliente aguardando é prioridade alta em "Próximas ações"', () => {
    const flags = classifyConversation({ ...base, responsavelId: null, vez: 'nos' }, now)
    expect(flags).toEqual(expect.arrayContaining(['sem_responsavel_aguardando', 'aguardando_resposta']))
    expect(mostUrgent(flags)).toBe('sem_responsavel_aguardando')
    expect(mostUrgent(['parada', 'sla_estourado'])).toBe('sla_estourado')
    expect(mostUrgent([])).toBeNull()
  })
})
