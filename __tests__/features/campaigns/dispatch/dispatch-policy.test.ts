import { describe, expect, it } from 'vitest'
import { decideSendFailure, MAX_SEND_ATTEMPTS, retryDelayMs } from '@/features/campaigns/dispatch/failure-policy'
import { nextSendSlot, recipientAdvancesFrom, sendIntervalMs } from '@/features/campaigns/utils/dispatch'

/** Regras puras do motor de disparo: o que fazer com a recusa da Meta, janela e ritmo. */

const NOW = Date.parse('2026-11-18T15:00:00Z')
const base = { errorMessage: 'motivo', retryable: false, metaCode: null, tentativas: 0, sentInCycle: false }

describe('recusa da Meta no disparo', () => {
  it('conta restrita, pagamento e credencial inválida pausam a campanha sem gastar tentativa', () => {
    expect(decideSendFailure({ ...base, errorCode: 'ACCOUNT_RESTRICTED' }, NOW)).toEqual({ kind: 'pause', motivo: 'ACCOUNT_RESTRICTED', mensagem: 'motivo' })
    expect(decideSendFailure({ ...base, errorCode: 'PAYMENT_REQUIRED', metaCode: 131042 }, NOW)).toMatchObject({ kind: 'pause', motivo: 'PAYMENT_REQUIRED' })
    expect(decideSendFailure({ ...base, errorCode: 'CREDENTIALS_INVALID', metaCode: 190 }, NOW)).toMatchObject({ kind: 'pause', motivo: 'SENDER_UNAVAILABLE' })
  })

  it('ZC-45: limite de gasto da empresa/número ou do plano pausa a campanha (retomada manual), sem gastar tentativa', () => {
    expect(decideSendFailure({ ...base, errorCode: 'WHATSAPP_SPEND_LIMIT' }, NOW)).toEqual({ kind: 'pause', motivo: 'LIMITE_GASTO', mensagem: 'motivo' })
    expect(decideSendFailure({ ...base, errorCode: 'PLAN_LIMIT_REACHED' }, NOW)).toEqual({ kind: 'pause', motivo: 'PLAN_LIMIT_GASTO', mensagem: 'motivo' })
  })

  it('template pausado, desativado ou inexistente pausa a campanha', () => {
    expect(decideSendFailure({ ...base, errorCode: 'TEMPLATE_ERROR', metaCode: 132015 }, NOW)).toMatchObject({ kind: 'pause', motivo: 'TEMPLATE_PAUSED' })
    expect(decideSendFailure({ ...base, errorCode: 'TEMPLATE_ERROR', metaCode: 132016 }, NOW)).toMatchObject({ kind: 'pause', motivo: 'TEMPLATE_DISABLED' })
    expect(decideSendFailure({ ...base, errorCode: 'TEMPLATE_ERROR', metaCode: 132001 }, NOW)).toMatchObject({ kind: 'pause', motivo: 'TEMPLATE_DISABLED' })
  })

  it('limite de vazão do número (130429, 80007, 131048…) segura a campanha sem gastar tentativa', () => {
    for (const metaCode of [130429, 80007, 4, 613, 131048]) {
      expect(decideSendFailure({ ...base, errorCode: 'RATE_LIMITED', retryable: true, metaCode }, NOW)).toEqual({ kind: 'throttle', motivo: 'RATE_LIMITED' })
    }
  })

  it('Meta fora do ar sem nenhum envio bom no ciclo: limitação, sem gastar tentativa', () => {
    expect(decideSendFailure({ ...base, errorCode: 'META_UNAVAILABLE', retryable: true, tentativas: 4 }, NOW)).toEqual({ kind: 'throttle', motivo: 'META_UNAVAILABLE' })
    expect(decideSendFailure({ ...base, errorCode: 'CHANNEL_UNAVAILABLE', retryable: true }, NOW)).toEqual({ kind: 'throttle', motivo: 'META_UNAVAILABLE' })
  })

  it('erro 5xx com outro envio bom no mesmo ciclo conta tentativa do destinatário, até o teto', () => {
    expect(decideSendFailure({ ...base, errorCode: 'META_UNAVAILABLE', retryable: true, sentInCycle: true }, NOW)).toEqual({ kind: 'retry', tentativas: 1, proximaEm: NOW + retryDelayMs(1) })
    expect(decideSendFailure({ ...base, errorCode: 'META_UNAVAILABLE', retryable: true, sentInCycle: true, tentativas: MAX_SEND_ATTEMPTS - 1 }, NOW)).toEqual({ kind: 'fail', tentativas: MAX_SEND_ATTEMPTS })
  })

  it('falha repetível do destinatário espera exponencial (1, 2, 4… min, até 30) e falha no teto de 5 tentativas', () => {
    expect([1, 2, 3, 6, 10].map(retryDelayMs)).toEqual([60_000, 120_000, 240_000, 1_800_000, 1_800_000])
    expect(decideSendFailure({ ...base, errorCode: 'RATE_LIMITED', retryable: true, metaCode: 131056, tentativas: 1 }, NOW)).toEqual({ kind: 'retry', tentativas: 2, proximaEm: NOW + 120_000 })
    expect(decideSendFailure({ ...base, errorCode: 'RATE_LIMITED', retryable: true, metaCode: 131056, tentativas: 4 }, NOW)).toEqual({ kind: 'fail', tentativas: 5 })
  })

  it('falha definitiva do destinatário (sem WhatsApp, opt-out de marketing) não pausa nem repete', () => {
    expect(decideSendFailure({ ...base, errorCode: 'RECIPIENT_UNAVAILABLE', metaCode: 131026 }, NOW)).toEqual({ kind: 'fail', tentativas: 1 })
    expect(decideSendFailure({ ...base, errorCode: 'WHATSAPP_NOT_CONFIGURED' }, NOW)).toEqual({ kind: 'fail', tentativas: 1 })
    // Resultado incerto (a Meta pode ter enviado): nunca reenvia com nova tentativa.
    expect(decideSendFailure({ ...base, errorCode: 'SEND_OUTCOME_UNKNOWN', sentInCycle: true }, NOW)).toEqual({ kind: 'fail', tentativas: 1 })
  })
})

describe('janela e ritmo do disparo (Brasília, dias úteis)', () => {
  const janela = { de: '08:30', ate: '17:30' }
  it('dentro da janela num dia útil: envia agora', () => {
    const now = new Date('2026-11-18T15:00:00Z') // quarta, 12:00 em Brasília
    expect(nextSendSlot(now, janela)).toEqual(now)
  })

  it('antes da janela: abre às 08:30 do mesmo dia; depois: no próximo dia útil', () => {
    expect(nextSendSlot(new Date('2026-11-18T10:00:00Z'), janela)?.toISOString()).toBe('2026-11-18T11:30:00.000Z')
    expect(nextSendSlot(new Date('2026-11-18T21:00:00Z'), janela)?.toISOString()).toBe('2026-11-19T11:30:00.000Z')
  })

  it('sexta depois da janela e fim de semana: segunda às 08:30; janela vazia → sem horário', () => {
    expect(nextSendSlot(new Date('2026-11-20T21:00:00Z'), janela)?.toISOString()).toBe('2026-11-23T11:30:00.000Z')
    expect(nextSendSlot(new Date('2026-11-22T15:00:00Z'), janela)?.toISOString()).toBe('2026-11-23T11:30:00.000Z')
    expect(nextSendSlot(new Date('2026-11-18T15:00:00Z'), { de: '19:00', ate: '20:00' })).toBeNull()
  })

  it('a janela é recortada ao horário comercial (08:00–18:00)', () => {
    expect(nextSendSlot(new Date('2026-11-18T10:30:00Z'), { de: '06:00', ate: '22:00' })?.toISOString()).toBe('2026-11-18T11:00:00.000Z')
  })

  it('ritmo: intervalo entre envios pela velocidade (2–20 msg/min)', () => {
    expect(sendIntervalMs(8)).toBe(7_500)
    expect(sendIntervalMs(60)).toBe(3_000)
    expect(sendIntervalMs(1)).toBe(30_000)
  })

  it('o destinatário só avança (falha nunca volta para enviado)', () => {
    expect(recipientAdvancesFrom('lida')).toEqual(['pendente', 'enviado', 'entregue'])
    expect(recipientAdvancesFrom('falha')).toEqual(['pendente', 'enviado', 'entregue'])
    expect(recipientAdvancesFrom('cancelado')).toEqual(['pendente'])
  })
})

describe('estado do destinatário na tabela de envios', () => {
  const NOW_DATE = new Date(NOW)
  it('pendente reservado é "enviando"; enviado vira entregue/lida pela Meta; falha depois de enviado é "falha na entrega"', async () => {
    const { recipientView } = await import('@/features/campaigns/utils/dispatch')
    expect(recipientView({ status: 'pendente', envio: { reservadoAte: new Date(NOW + 1000) } }, NOW_DATE)).toEqual({ estado: 'sending', entrega: null })
    expect(recipientView({ status: 'pendente', envio: { reservadoAte: new Date(NOW - 1000) } }, NOW_DATE)).toEqual({ estado: 'pending', entrega: null })
    expect(recipientView({ status: 'lida' }, NOW_DATE)).toEqual({ estado: 'sent', entrega: 'read' })
    expect(recipientView({ status: 'falha', providerMessageId: 'wamid.1' }, NOW_DATE)).toEqual({ estado: 'sent', entrega: 'failed' })
    expect(recipientView({ status: 'falha', providerMessageId: null }, NOW_DATE)).toEqual({ estado: 'failed', entrega: null })
    expect(recipientView({ status: 'excluido' }, NOW_DATE)).toEqual({ estado: 'excluded', entrega: null })
  })
})
