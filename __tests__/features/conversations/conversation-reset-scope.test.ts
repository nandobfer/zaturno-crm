import { describe, expect, it } from 'vitest'
import { needsNumberChoice, resolveResetScope, type ResetScopeConversation } from '@/features/conversations/utils/conversation-reset-scope'

const A = 'a1a1a1a1a1a1a1a1a1a1a1a1'
const B = 'b1b1b1b1b1b1b1b1b1b1b1b1'
const conv = (id: string, numero: string | null, mensagens: number): ResetScopeConversation => ({ id, numero, mensagens })
const TWO = [conv('c-a', A, 3), conv('c-b', B, 5)]

describe('resolveResetScope (ZC-42, reset por número)', () => {
  it('empresa com um número cadastrado: o numero informado é ignorado e o reset é total, com as memórias', () => {
    expect(resolveResetScope({ numerosDaEmpresa: 1, conversas: TWO, numero: A })).toEqual({ kind: 'ok', conversationIds: ['c-a', 'c-b'], total: true, purgeMemories: true, numero: 'todos' })
  })

  it('numero que não é de nenhuma conversa do contato nunca vira reset total, nem com um número só', () => {
    expect(resolveResetScope({ numerosDaEmpresa: 1, conversas: [conv('c-b', B, 2)], numero: A })).toEqual({ kind: 'number_not_found' })
    expect(resolveResetScope({ numerosDaEmpresa: 1, conversas: [], numero: 'sem' })).toEqual({ kind: 'number_not_found' })
    expect(resolveResetScope({ numerosDaEmpresa: 1, conversas: [conv('c-b', B, 2)], numero: 'todos' })).toMatchObject({ kind: 'ok', total: true })
  })

  it('empresa sem número: total', () => {
    expect(resolveResetScope({ numerosDaEmpresa: 0, conversas: [conv('c', null, 2)] })).toMatchObject({ kind: 'ok', total: true, purgeMemories: true })
  })

  it('vários números e o contato num número só (ou sem conversa): total, sem pedir número', () => {
    expect(resolveResetScope({ numerosDaEmpresa: 3, conversas: [conv('c-a', A, 3)] })).toMatchObject({ kind: 'ok', conversationIds: ['c-a'], total: true })
    expect(resolveResetScope({ numerosDaEmpresa: 3, conversas: [] })).toMatchObject({ kind: 'ok', conversationIds: [], total: true, purgeMemories: true })
    expect(needsNumberChoice(3, [conv('c-a', A, 3)])).toBe(false)
  })

  it('contato em dois números sem numero: pede a escolha com os números dele (inclusive "sem")', () => {
    const conversas = [conv('c-a', A, 3), conv('c-old', null, 1)]
    expect(needsNumberChoice(2, conversas)).toBe(true)
    expect(resolveResetScope({ numerosDaEmpresa: 2, conversas })).toEqual({
      kind: 'number_required',
      opcoes: [
        { numero: A, conversationIds: ['c-a'], mensagens: 3 },
        { numero: 'sem', conversationIds: ['c-old'], mensagens: 1 },
      ],
    })
  })

  it('numero "todos": total', () => {
    expect(resolveResetScope({ numerosDaEmpresa: 2, conversas: TWO, numero: 'todos' })).toMatchObject({ kind: 'ok', conversationIds: ['c-a', 'c-b'], total: true, purgeMemories: true })
  })

  it('número sem conversa do contato: number_not_found', () => {
    expect(resolveResetScope({ numerosDaEmpresa: 3, conversas: TWO, numero: 'c9c9c9c9c9c9c9c9c9c9c9c9' })).toEqual({ kind: 'number_not_found' })
  })

  it('outro número com histórico: memórias exigem escolha explícita', () => {
    expect(resolveResetScope({ numerosDaEmpresa: 2, conversas: TWO, numero: A })).toEqual({ kind: 'memory_choice_required' })
    expect(resolveResetScope({ numerosDaEmpresa: 2, conversas: TWO, numero: A, apagarMemorias: true })).toEqual({ kind: 'ok', conversationIds: ['c-a'], total: false, purgeMemories: true, numero: A })
    expect(resolveResetScope({ numerosDaEmpresa: 2, conversas: TWO, numero: A, apagarMemorias: false })).toEqual({ kind: 'ok', conversationIds: ['c-a'], total: false, purgeMemories: false, numero: A })
  })

  it('o outro número já está zerado (sem mensagens): é o último e as memórias saem sem perguntar', () => {
    expect(resolveResetScope({ numerosDaEmpresa: 2, conversas: [conv('c-a', A, 3), conv('c-b', B, 0)], numero: A, apagarMemorias: false })).toMatchObject({ kind: 'ok', conversationIds: ['c-a'], purgeMemories: true })
  })
})
