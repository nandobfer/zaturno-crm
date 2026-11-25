/** @vitest-environment happy-dom */

import React from 'react'
import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  handlers: {} as Record<string, (payload: Record<string, unknown>) => void>,
  channels: undefined as string[] | undefined,
}))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({
  useCompanyRealtime: (handlers: Record<string, (payload: Record<string, unknown>) => void>, channels?: string[]) => {
    mocks.handlers = handlers
    mocks.channels = channels
  },
}))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'orbita' }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { empresas: [{ slug: 'orbita', id: 'co1' }] } }) }))

import { useConversationRealtime } from '@/features/conversations/hooks/useConversationRealtime'
import { conversationKeys } from '@/features/conversations/hooks/useConversations'
import { CONVERSATION_RESET_EVENT } from '@/features/conversations/types'

/**
 * Reset do atendimento do contato (ZC-42): a linha do tempo aberta é mesclada por id nos demais eventos, então
 * os balões apagados só somem se o cache sair inteiro.
 */

function setup() {
  const queryClient = new QueryClient()
  const timeline = conversationKeys.timeline('orbita', 'v1')
  const detail = conversationKeys.detail('orbita', 'v1')
  queryClient.setQueryData(timeline, { pages: [{ itens: [{ id: 'm1' }, { id: 'm2' }] }], pageParams: [null] })
  queryClient.setQueryData(detail, { id: 'v1', responsavel: 'u1' })
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  renderHook(() => useConversationRealtime('v1'), { wrapper })
  return { queryClient, timeline, detail }
}

beforeEach(() => {
  mocks.handlers = {}
  mocks.channels = undefined
})

describe('tempo real da conversa aberta: conversation-reset', () => {
  it('descarta o cache da linha do tempo (sem mesclar os balões apagados) e invalida o cabeçalho', () => {
    const { queryClient, timeline, detail } = setup()
    expect(mocks.channels).toEqual(['private-company-co1-conversation-v1'])
    mocks.handlers[CONVERSATION_RESET_EVENT]!({ conversationId: 'v1' })
    expect(queryClient.getQueryData(timeline)).toBeUndefined()
    expect(queryClient.getQueryState(detail)?.isInvalidated).toBe(true)
  })

  it('message-created continua só refazendo (mescla por id), sem descartar o cache', () => {
    const { queryClient, timeline } = setup()
    mocks.handlers['message-created']!({ conversationId: 'v1' })
    expect(queryClient.getQueryData(timeline)).toBeDefined()
    expect(queryClient.getQueryState(timeline)?.isInvalidated).toBe(true)
  })
})
