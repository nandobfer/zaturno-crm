import { describe, expect, it } from 'vitest'
import { applyConversationToFunnel, cardConversationStatus } from '@/features/funnel/utils/lead-card'
import type { FunnelDto, LeadCardDto } from '@/features/funnel/types'

const card = (id: string, over: Partial<LeadCardDto> = {}) =>
  ({ id, clientId: `c-${id}`, contactId: null, conversationId: `conv-${id}`, ultimaMensagemEm: '2026-11-25T10:00:00Z', janelaExpiraEm: null, ...over }) as LeadCardDto
const funnel = (cards: LeadCardDto[]): FunnelDto => ({ colunas: { lead: { cards, total: cards.length, emCotacao: 0 } }, desfechos: { perdido: [], opt_out: [] } })

describe('situação da conversa no card', () => {
  it('janela aberta até o vencimento; mensagem relativa em pt-BR', () => {
    const now = new Date('2026-11-25T12:00:00Z')
    expect(cardConversationStatus({ ultimaMensagemEm: '2026-11-25T11:00:00Z', janelaExpiraEm: '2026-11-26T11:00:00Z' }, now)).toEqual({ janelaAberta: true, ultimaMensagem: 'há 1 hora' })
    expect(cardConversationStatus({ ultimaMensagemEm: null, janelaExpiraEm: '2026-11-25T11:59:00Z' }, now)).toEqual({ janelaAberta: false, ultimaMensagem: null })
  })
})

describe('conversation-updated no cache do quadro', () => {
  it('atualiza o card do cliente da conversa (inclusive de outro número) e deixa os demais intactos', () => {
    const before = funnel([card('a'), card('b')])
    const after = applyConversationToFunnel(before, { conversationId: 'conv-novo', clientId: 'c-a', ultimaMensagemEm: '2026-11-25T11:00:00Z', janelaExpiraEm: '2026-11-26T11:00:00Z' })
    const [a, b] = after.colunas.lead!.cards
    expect(a).toMatchObject({ conversationId: 'conv-novo', ultimaMensagemEm: '2026-11-25T11:00:00Z', janelaExpiraEm: '2026-11-26T11:00:00Z' })
    expect(b).toBe(before.colunas.lead!.cards[1])
  })

  it('mensagem mais antiga de outra conversa não troca a conversa do card; nada muda = mesmo objeto', () => {
    const before = funnel([card('a')])
    expect(applyConversationToFunnel(before, { conversationId: 'conv-velha', clientId: 'c-a', ultimaMensagemEm: '2026-11-24T10:00:00Z' })).toBe(before)
    expect(applyConversationToFunnel(before, { conversationId: 'conv-x', clientId: 'c-zzz', ultimaMensagemEm: '2026-11-25T11:00:00Z' })).toBe(before)
  })

  it('lead sem cliente casa pelo contato', () => {
    const before = funnel([card('a', { clientId: null, contactId: 'ct1', conversationId: null, ultimaMensagemEm: null })])
    const after = applyConversationToFunnel(before, { conversationId: 'conv1', clientId: null, contactId: 'ct1', ultimaMensagemEm: '2026-11-25T11:00:00Z' })
    expect(after.colunas.lead!.cards[0]).toMatchObject({ conversationId: 'conv1', ultimaMensagemEm: '2026-11-25T11:00:00Z' })
  })
})
