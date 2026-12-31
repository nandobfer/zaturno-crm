// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/logger', () => ({ logger: {}, loggerFor: () => ({}) }))

import { MessageBody } from '@/features/conversations/components/bubble/MessageBody'
import { toMessageDto } from '@/features/conversations/services/message-dto'

afterEach(cleanup)

const stored = (origemAnuncio: Record<string, string>) =>
  ({ _id: 'm1', conversationId: 'c1', companyId: 'e1', direcao: 'inbound', tipo: 'text', conteudo: { texto: 'Oi', origemAnuncio }, status: 'recebida', enviadaEm: new Date(), createdAt: new Date() }) as never

describe('origem no balão (ZC-93)', () => {
  it.each([
    ['ad', 'Veio de um anúncio'],
    ['post', 'Veio de uma publicação'],
    ['', 'Origem não confirmada'],
  ])('tipo "%s": "%s", sem link', (sourceType, texto) => {
    const { container } = render(<MessageBody message={toMessageDto(stored({ headline: 'Promo', ...(sourceType ? { sourceType } : {}) }))} />)
    expect(screen.getByText(texto)).toBeTruthy()
    expect(container.querySelector('a')).toBeNull()
  })

  it('mensagem antiga: o id do clique e os links não saem do servidor', () => {
    const dto = toMessageDto(stored({ headline: 'Promo', sourceType: 'ad', sourceUrl: 'https://ad', ctwaClid: 'clique-1', body: 'texto' }))
    expect(dto.conteudo.origemAnuncio).toEqual({ headline: 'Promo', sourceType: 'ad' })
    expect(JSON.stringify(dto)).not.toContain('clique-1')
  })
})
