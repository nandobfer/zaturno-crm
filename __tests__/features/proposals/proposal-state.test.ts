import { describe, expect, it } from 'vitest'
import { canRecordResult, canRegenerate, proposalState, sendBlockOf } from '@/features/proposals/utils/proposal-state'

const NOW = new Date('2026-10-13T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const base = { versao: 1, validaAte: new Date(NOW.getTime() + 5 * DAY), criadaEm: new Date(NOW.getTime() - DAY) }
const openQuote = { status: 'aberta' as const, itensAlteradosEm: new Date(NOW.getTime() - 2 * DAY) }

describe('estado da proposta (selos e bloqueios de envio)', () => {
  it('versão vigente, sem alteração: envia, recebe resultado e não oferece nova versão', () => {
    const state = proposalState(base, openQuote, 1, NOW)
    expect(state).toMatchObject({ atual: true, substituida: false, cancelada: false, vencida: false, desatualizada: false })
    expect(sendBlockOf(state, false)).toBeNull()
    expect(canRecordResult(state)).toBe(true)
    expect(canRegenerate(state)).toBe(false)
  })

  it('versão anterior fica substituída e não é enviada (CA-024)', () => {
    const state = proposalState(base, openQuote, 2, NOW)
    expect(state.substituida).toBe(true)
    expect(sendBlockOf(state, true)).toBe('PROPOSAL_REPLACED')
    expect(canRecordResult(state)).toBe(false)
  })

  it('vencida bloqueia o envio e oferece nova versão (CA-026)', () => {
    const state = proposalState({ ...base, validaAte: new Date(NOW.getTime() - 1) }, openQuote, 1, NOW)
    expect(sendBlockOf(state, false)).toBe('PROPOSAL_EXPIRED')
    expect(canRegenerate(state)).toBe(true)
  })

  it('cotação alterada depois da geração: desatualizada só bloqueia sem confirmação (CA-028)', () => {
    const state = proposalState(base, { status: 'aberta', itensAlteradosEm: NOW }, 1, NOW)
    expect(state.desatualizada).toBe(true)
    expect(sendBlockOf(state, false)).toBe('PROPOSAL_OUTDATED')
    expect(sendBlockOf(state, true)).toBeNull()
    expect(canRegenerate(state)).toBe(true)
  })

  it('reprovada (e o valor antigo "recusada") não é reenviada, oferece nova versão e o resultado pode ser trocado (CA-049, RN-041)', () => {
    for (const situacao of ['reprovada', 'recusada']) {
      const state = proposalState({ ...base, resposta: { situacao } }, openQuote, 1, NOW)
      expect(state.resposta).toBe('reprovada')
      expect(sendBlockOf(state, true)).toBe('PROPOSAL_REJECTED')
      expect(canRecordResult(state)).toBe(true)
      expect(canRegenerate(state)).toBe(true)
    }
  })

  it('vencida ainda recebe resultado, sem liberar o envio (CA-077)', () => {
    const state = proposalState({ ...base, validaAte: new Date(NOW.getTime() - 1) }, openQuote, 1, NOW)
    expect(canRecordResult(state)).toBe(true)
    expect(sendBlockOf(state, true)).toBe('PROPOSAL_EXPIRED')
  })

  it('cotação cancelada cancela a proposta: sem envio, sem resposta e sem nova versão', () => {
    const state = proposalState(base, { status: 'cancelada' }, 1, NOW)
    expect(state.cancelada).toBe(true)
    expect(sendBlockOf(state, true)).toBe('PROPOSAL_CANCELLED')
    expect(canRecordResult(state)).toBe(false)
    expect(canRegenerate(state)).toBe(false)
  })
})
