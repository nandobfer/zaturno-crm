import { describe, expect, it } from 'vitest'
import { buildChatItems, keyOf } from '@/features/assistant/components/chat/AssistantMessageList'
import { optimisticMessage } from '@/features/assistant/hooks/useAssistantTurn'
import type { AssistantMessageDto } from '@/features/assistant/types'

/**
 * Regressão da mensagem duplicada ao enviar (ZC-25): o tempo real recarrega a conversa com a mensagem já gravada
 * antes de a linha `user-message` do stream limpar o otimista; os dois não podem virar dois balões.
 */

const saved = (overrides: Partial<AssistantMessageDto> = {}): AssistantMessageDto => ({ id: '665f00000000000000000001', role: 'user', kind: 'message', text: 'Quantos clientes tenho?', clientMessageId: null, parts: [], status: 'complete', errorCode: null, createdAt: new Date().toISOString(), ...overrides })

const userBubbles = (items: ReturnType<typeof buildChatItems>) => items.filter((item) => item.kind === 'message' && item.message.role === 'user')

describe('mensagem da pessoa sem duplicar', () => {
  it('gravada com o mesmo clientMessageId do otimista: um balão só', () => {
    const pending = optimisticMessage('Quantos clientes tenho?', 'client-0001')
    const items = buildChatItems([saved({ clientMessageId: 'client-0001' })], pending, null)
    expect(userBubbles(items)).toHaveLength(1)
    expect(userBubbles(items)[0]).toMatchObject({ message: { id: '665f00000000000000000001' } })
  })

  it('mesmo texto repetido de propósito (outro clientMessageId): os dois aparecem', () => {
    const pending = optimisticMessage('Quantos clientes tenho?', 'client-0002')
    const items = buildChatItems([saved({ clientMessageId: 'client-0001' })], pending, null)
    expect(userBubbles(items)).toHaveLength(2)
  })

  it('ainda não gravada: o otimista continua na lista', () => {
    const pending = optimisticMessage('Oi', 'client-0003')
    expect(userBubbles(buildChatItems([], pending, null))).toHaveLength(1)
  })

  it('a troca do otimista pela gravada mantém a mesma chave (o balão não remonta)', () => {
    const pending = optimisticMessage('Oi', 'client-0004')
    const [before] = buildChatItems([], pending, null)
    const [after] = buildChatItems([saved({ text: 'Oi', clientMessageId: 'client-0004' })], pending, null)
    expect(keyOf(before!)).toBe(keyOf(after!))
  })

  it('o id gerado cumpre o formato aceito pela API', () => {
    expect(optimisticMessage('Oi').clientMessageId).toMatch(/^[A-Za-z0-9_-]{8,64}$/)
  })
})
