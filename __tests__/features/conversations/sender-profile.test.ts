import { describe, expect, it } from 'vitest'
import { senderRoleName, shouldRecordOtherReplyPill, showSenderProfile } from '@/features/conversations/utils/sender-profile'
import { toMessageDto } from '@/features/conversations/services/message-dto'
import { eventLabel } from '@/features/conversations/components/EventPill'
import type { IMessage } from '@/lib/db/models/Message'

const message = (over: Partial<IMessage> = {}) =>
  ({ _id: 'm1', direcao: 'saida', autor: 'usuario', userId: 'u1', tipo: 'text', conteudo: { texto: 'oi' }, status: 'enviada', enviadaEm: new Date(), autorPerfil: 'Gerente', porOutro: true, ...over }) as unknown as IMessage

describe('perfil de quem responde conversa de outra pessoa (GO-DEV-752)', () => {
  it('perfil exibido é o cargo ativo mais alto na hierarquia', () => {
    expect(senderRoleName([{ nome: 'Vendedor', posicao: 4 }, { nome: 'Gerente', posicao: 2 }, { nome: 'Diretoria', posicao: 1, ativo: false }])).toBe('Gerente')
    expect(senderRoleName([])).toBeNull()
  })

  it('pílula: primeira resposta depois da última mensagem do responsável', () => {
    const t = (min: number) => new Date(Date.UTC(2026, 9, 20, 12, min))
    expect(shouldRecordOtherReplyPill(null, null)).toBe(true)
    expect(shouldRecordOtherReplyPill(t(0), null)).toBe(true)
    expect(shouldRecordOtherReplyPill(t(0), t(5))).toBe(false)
    expect(shouldRecordOtherReplyPill(null, t(5))).toBe(false)
    expect(shouldRecordOtherReplyPill(t(10), t(5))).toBe(true)
  })

  it('balão: com "outros", só a mensagem de quem não era o responsável mostra o perfil; com "todos", toda mensagem de pessoa', () => {
    expect(showSenderProfile('outros', message())).toBe(true)
    expect(showSenderProfile('outros', message({ porOutro: false }))).toBe(false)
    expect(showSenderProfile('todos', message({ porOutro: false }))).toBe(true)
    expect(showSenderProfile('todos', message({ autorPerfil: null }))).toBe(false)
    expect(showSenderProfile('todos', message({ autor: 'agente' }))).toBe(false)
    expect(toMessageDto(message(), new Map([['u1', 'Fernanda Alves']])).autorPerfil).toBe('Gerente')
    expect(toMessageDto(message({ porOutro: false })).autorPerfil).toBeNull()
    expect(toMessageDto(message({ porOutro: false }), new Map(), new Map(), 'todos').autorPerfil).toBe('Gerente')
  })

  it('pílula "{nome} ({perfil}) respondeu nesta conversa"', () => {
    expect(eventLabel({ tipo: 'resposta_outro', dados: { perfilNome: 'Gerente' }, userNome: 'Fernanda Alves' })).toBe('Fernanda Alves (Gerente) respondeu nesta conversa')
    expect(eventLabel({ tipo: 'resposta_outro', dados: {}, userNome: 'Fernanda Alves' })).toBe('Fernanda Alves respondeu nesta conversa')
  })
})
