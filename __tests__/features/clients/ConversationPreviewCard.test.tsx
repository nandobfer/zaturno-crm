/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { MessageDto } from '@/features/conversations/types'

const mocks = vi.hoisted(() => ({
  items: [] as MessageDto[],
  timeline: vi.fn(),
  realtime: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ userId: 'u-1', can: () => true }) }))
vi.mock('@/features/conversations/hooks/useConversationRealtime', () => ({ useConversationRealtime: mocks.realtime }))
vi.mock('@/features/conversations/hooks/useConversationTimeline', () => ({
  useConversationTimeline: (id: string) => {
    mocks.timeline(id)
    return { items: mocks.items, isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, refetch: vi.fn(), fetchNextPage: vi.fn() }
  },
}))

import { ConversationPreviewCard } from '@/features/clients/components/profile/ConversationPreviewCard'

const msg = (id: string, over: Partial<MessageDto> = {}): MessageDto => ({
  kind: 'message', id, direcao: 'entrada', autor: 'cliente', autorNome: null, tipo: 'text', conteudo: { texto: `Texto ${id}` },
  status: 'recebida', erro: null, botaoRespondidoId: null, canalMessageId: `wamid-${id}`, reacoes: [], citada: null, em: new Date().toISOString(), ...over,
})

const preview = { conversationId: 'conv-1', janelaExpiraEm: null, responsavelNome: null }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.items = []
})
afterEach(() => cleanup())

describe('card "Conversa" da ficha do cliente', () => {
  it('mostra a linha do tempo do Atendimento (balões, formatação e tempo real) em modo somente leitura', () => {
    mocks.items = [
      msg('t', { direcao: 'saida', autor: 'usuario', status: 'entregue', tipo: 'template', conteudo: { texto: 'Oferta *especial* da semana' } }),
      msg('a', { conteudo: { texto: 'Quero cotar' } }),
      msg('b', { direcao: 'saida', autor: 'usuario', status: 'lida', conteudo: { texto: 'Claro!' } }),
    ]
    const { container } = render(<ConversationPreviewCard slug="acme" preview={preview} contactName="Fazenda Boa" optOut={false} />)

    expect(mocks.timeline).toHaveBeenCalledWith('conv-1')
    expect(mocks.realtime).toHaveBeenCalledWith('conv-1')
    expect(container.querySelector('[data-message-id="t"] strong')?.textContent).toBe('especial')
    expect(container.querySelector('[data-direction="in"]')?.textContent).toContain('Quero cotar')
    expect(container.querySelector('[data-message-id="b"] [aria-label="Lida"]')).toBeTruthy()
    expect(screen.getByRole('separator', { name: 'Hoje' })).toBeTruthy()
    expect(screen.queryByLabelText('Reagir à mensagem')).toBeNull()
    expect(screen.queryByLabelText('Mais opções da mensagem')).toBeNull()
    expect(screen.getByRole('link', { name: 'Abrir no atendimento' }).getAttribute('href')).toBe('/acme/atendimento?conversa=conv-1')
  })

  it('sem conversa: estado vazio com a ação de iniciar, sem carregar linha do tempo', () => {
    render(<ConversationPreviewCard slug="acme" preview={null} contactName="Fazenda Boa" optOut={false} startAction={<button type="button">Iniciar conversa</button>} />)
    expect(screen.getByText('Nenhuma conversa com este cliente.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Iniciar conversa' })).toBeTruthy()
    expect(mocks.timeline).not.toHaveBeenCalled()
  })
})
