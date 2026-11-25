/** @vitest-environment happy-dom */

import React from 'react'
import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ handlers: {} as Record<string, (payload: Record<string, unknown>) => void> }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({
  useCompanyRealtime: (handlers: Record<string, (payload: Record<string, unknown>) => void>) => {
    mocks.handlers = handlers
  },
}))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'orbita' }))

import { useFunnelRealtime } from '@/features/funnel/hooks/useFunnelRealtime'
import type { FunnelDto, LeadCardDto } from '@/features/funnel/types'

const BOARD = ['funnel', 'orbita', 'board', {}]
const TABLE = ['funnel', 'orbita', 'table', {}]
const card = { id: 'l1', clientId: 'c1', contactId: null, conversationId: 'v1', ultimaMensagemEm: '2026-11-25T10:00:00Z', janelaExpiraEm: null } as unknown as LeadCardDto
const funnel: FunnelDto = { colunas: { lead: { cards: [card], total: 1, emCotacao: 0 } }, desfechos: { perdido: [], opt_out: [] } }

function setup() {
  const queryClient = new QueryClient()
  queryClient.setQueryData(BOARD, funnel)
  queryClient.setQueryData(TABLE, [])
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  renderHook(() => useFunnelRealtime(), { wrapper })
  return { queryClient, invalidated: (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated }
}

beforeEach(() => {
  mocks.handlers = {}
})

describe('tempo real do funil: dados do cliente no card (ZC-46)', () => {
  it.each(['client-updated', 'clients-synced', 'custom-fields-updated'])('%s refaz o quadro e a lista', (event) => {
    const { invalidated } = setup()
    mocks.handlers[event]!({})
    expect(invalidated(BOARD)).toBe(true)
    expect(invalidated(TABLE)).toBe(true)
  })

  it('conversation-updated atualiza a última mensagem e a janela no cache, sem refazer a consulta', () => {
    const { queryClient, invalidated } = setup()
    mocks.handlers['conversation-updated']!({ conversationId: 'v1', clientId: 'c1', contactId: 'ct1', ultimaMensagemEm: '2026-11-25T12:00:00Z', janelaExpiraEm: '2026-11-26T12:00:00Z' })
    expect(invalidated(BOARD)).toBe(false)
    const updated = queryClient.getQueryData<FunnelDto>(BOARD)!.colunas.lead!.cards[0]!
    expect(updated).toMatchObject({ ultimaMensagemEm: '2026-11-25T12:00:00Z', janelaExpiraEm: '2026-11-26T12:00:00Z' })
  })
})
