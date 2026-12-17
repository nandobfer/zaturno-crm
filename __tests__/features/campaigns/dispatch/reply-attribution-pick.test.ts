import { describe, expect, it } from 'vitest'
import { pickRepliedSend, replyWindowLast } from '@/features/campaigns/dispatch/reply-attribution'

/** ZC-90: qual envio sem citação a resposta respondeu (horários efetivos do canal, com o legado no mesmo critério). */

const S = Date.parse('2026-12-17T10:00:00.000Z')
const at = (ms: number) => new Date(S + ms)
const since = at(-72 * 3_600_000)
// Resposta informada pela Meta às :00.000 e recebida pelo CRM às :00.300.
const last = replyWindowLast(at(0), at(300))

describe('pickRepliedSend', () => {
  it('F22: envio legado (só enviadoEm) mais recente ganha de um envio antigo com os campos novos', () => {
    const novoAntigo = { id: 'novo', envioIniciadoEm: at(-7_200_000), envioAceitoEm: at(-7_199_900), enviadoEm: at(-7_199_000) }
    const legadoRecente = { id: 'legado', enviadoEm: at(-60_000), envioIniciadoEm: null, envioAceitoEm: null }
    expect(pickRepliedSend([novoAntigo, legadoRecente], since, last)?.id).toBe('legado')
    expect(pickRepliedSend([legadoRecente, novoAntigo], since, last)?.id).toBe('legado')
  })

  it('F23: B preparado antes da resposta mas chamado ao canal depois dela não conta; A, aceito antes, fica', () => {
    const a = { id: 'A', envioIniciadoEm: at(-60_000), envioAceitoEm: at(-59_900), enviadoEm: at(-59_000) }
    const b = { id: 'B', envioIniciadoEm: at(700), envioAceitoEm: at(800), enviadoEm: at(900) }
    expect(pickRepliedSend([a, b], since, last)?.id).toBe('A')
  })

  it('F23: envio que atravessou a chegada (chamado antes, aceito depois) perde para o aceito antes; sozinho, conta', () => {
    const a = { id: 'A', envioIniciadoEm: at(-60_000), envioAceitoEm: at(-59_900), enviadoEm: at(-59_000) }
    const crossing = { id: 'X', envioIniciadoEm: at(250), envioAceitoEm: at(400), enviadoEm: at(500) }
    expect(pickRepliedSend([crossing, a], since, last)?.id).toBe('A')
    expect(pickRepliedSend([crossing], since, last)?.id).toBe('X')
  })

  it('F20: aceite antes da resposta com a gravação local (enviadoEm) depois dela conta', () => {
    const accepted = { id: 'A', envioIniciadoEm: at(50), envioAceitoEm: at(100), enviadoEm: at(700) }
    expect(pickRepliedSend([accepted], since, last)?.id).toBe('A')
  })

  it('fora das 72 h não conta', () => {
    expect(pickRepliedSend([{ id: 'velho', enviadoEm: at(-73 * 3_600_000) }], since, last)).toBeNull()
  })
})
