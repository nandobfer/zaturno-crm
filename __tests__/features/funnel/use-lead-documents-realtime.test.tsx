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

import { useLeadDocumentsRealtime } from '@/features/funnel/hooks/useLeadDocumentsRealtime'

const keys = {
  quotes: ['funnel', 'orbita', 'quotes', 'l1'],
  proposals: ['funnel', 'orbita', 'proposals', 'l1'],
  recipients: ['funnel', 'orbita', 'proposal-recipients', 'l1'],
  client: ['clients', 'orbita', 'detail', 'c1'],
  otherProposals: ['funnel', 'orbita', 'proposals', 'l2'],
}

function setup(leadId: string | null) {
  const queryClient = new QueryClient()
  for (const key of Object.values(keys)) queryClient.setQueryData(key, [])
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  renderHook(() => useLeadDocumentsRealtime(leadId, 'c1'), { wrapper })
  const invalidated = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated
  return { invalidated }
}

beforeEach(() => {
  mocks.handlers = {}
  mocks.channels = undefined
})

describe('tempo real de um lead no painel do Atendimento (issue #218)', () => {
  it('lead-updated do lead aberto refaz cotações, propostas, destinatários e a ficha', () => {
    const { invalidated } = setup('l1')
    expect(mocks.channels).toBeUndefined()
    mocks.handlers['lead-updated']!({ leadId: 'l1' })
    expect(invalidated(keys.quotes)).toBe(true)
    expect(invalidated(keys.proposals)).toBe(true)
    expect(invalidated(keys.recipients)).toBe(true)
    expect(invalidated(keys.client)).toBe(true)
    expect(invalidated(keys.otherProposals)).toBe(false)
  })

  it('evento de outro lead não refaz nada', () => {
    const { invalidated } = setup('l1')
    mocks.handlers['lead-updated']!({ leadId: 'l2' })
    mocks.handlers['lead-moved']!({ leadId: 'l2' })
    for (const key of Object.values(keys)) expect(invalidated(key)).toBe(false)
  })

  it('sem lead (painel fechado ou contato não identificado), não assina canal nenhum', () => {
    setup(null)
    expect(mocks.channels).toEqual([])
  })
})
