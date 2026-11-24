/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  companyHandlers: null as Record<string, (payload: Record<string, unknown>) => void> | null,
  companyChannels: undefined as string[] | undefined,
  bound: new Map<string, (payload: unknown) => void>(),
}))

vi.mock('@/lib/pusher/useCompanyRealtime', () => ({
  useCompanyRealtime: (handlers: Record<string, (payload: Record<string, unknown>) => void>, channels?: string[]) => {
    mocks.companyHandlers = handlers
    mocks.companyChannels = channels
  },
}))
vi.mock('@/lib/pusher/client', () => ({
  isPusherClientAvailable: () => true,
  acquireChannel: () => ({ bind: (event: string, handler: (payload: unknown) => void) => mocks.bound.set(event, handler), unbind: (event: string) => mocks.bound.delete(event) }),
  releaseChannel: vi.fn(),
}))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { empresas: [{ slug: 'acme', id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }] } }) }))

import { QueryClient } from '@tanstack/react-query'
import { AgentMemoryRealtime } from '@/features/engramind/components/AgentMemoryRealtime'

let client: QueryClient
const invalidated = () => (vi.mocked(client.invalidateQueries).mock.calls as Array<[{ queryKey: unknown[] }]>).map(([filters]) => filters.queryKey.join('/'))

beforeEach(() => {
  client = new QueryClient()
  vi.spyOn(client, 'invalidateQueries')
  mocks.companyHandlers = null
  mocks.bound.clear()
})
afterEach(cleanup)

describe('tempo real dos universos (ZC-36)', () => {
  it('ficha do cliente: o evento do próprio cliente invalida memórias, canais e similares; o de outro cliente não', () => {
    render(<AgentMemoryRealtime scopeRef={{ area: 'empresa', slug: 'acme', scope: { kind: 'cliente', clientId: 'dddddddddddddddddddddddd' } }} queryClient={client} />)
    mocks.companyHandlers!['client-contact-memories-updated']!({ clientId: 'ffffffffffffffffffffffff' })
    expect(invalidated()).toEqual([])
    mocks.companyHandlers!['client-contact-memories-updated']!({ clientId: 'dddddddddddddddddddddddd' })
    expect(invalidated()).toEqual(['engramind/memories', 'engramind/channels', 'engramind/related-memories'])
  })

  it('Atendimento: assina o canal da conversa', () => {
    render(<AgentMemoryRealtime scopeRef={{ area: 'empresa', slug: 'acme', scope: { kind: 'conversa', conversationId: 'eeeeeeeeeeeeeeeeeeeeeeee' } }} queryClient={client} />)
    expect(mocks.companyChannels).toEqual([expect.stringContaining('eeeeeeeeeeeeeeeeeeeeeeee')])
    mocks.companyHandlers!['contact-memories-updated']!({})
    expect(invalidated()).toContain('engramind/memories')
  })

  it('administração: só o escopo do universo aberto (global do vendedor × assistente)', () => {
    render(<AgentMemoryRealtime scopeRef={{ area: 'admin', scope: { kind: 'vendedor' } }} queryClient={client} />)
    const handler = mocks.bound.get('ai-memories-updated')!
    handler({ escopo: 'assistente-global' })
    expect(invalidated()).toEqual([])
    handler({ escopo: 'global' })
    expect(invalidated()).toContain('engramind/memories')
  })
})
