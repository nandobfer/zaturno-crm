/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'

const mocks = vi.hoisted(() => ({
  providerProps: [] as Array<Record<string, unknown>>,
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

vi.mock('@xyflow/react/dist/style.css', () => ({}))
vi.mock('@engramind/client/react', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    EngramindProvider: (props: Record<string, unknown> & { children: React.ReactNode }) => {
      mocks.providerProps.push(props)
      return <>{props.children}</>
    },
  }
})
vi.mock('@/lib/api', async (importOriginal) => ({ ...((await importOriginal()) as Record<string, unknown>), api: mocks.api }))
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: null }) }))

import { EngramindError } from '@engramind/client'
import { ZaturnoEngramindProvider } from '@/features/engramind/components/ZaturnoEngramindProvider'
import { agentMemorySource, relatedRefetchInterval, RELATED_POLL_MS } from '@/features/engramind/hooks/useAgentMemoryUniverse'
import { UNIVERSE_LAYOUT } from '@/features/engramind/display/universe-layout'

const GLOBAL = 'zaturno/vendedor/global'
const LABELS = { [GLOBAL]: { prefix: 'Agente · ', title: 'Global', hint: 'Memórias globais' } }
const ok = (data: unknown) => ({ data: { success: true, data } })

beforeEach(() => {
  mocks.providerProps = []
  for (const fn of Object.values(mocks.api)) fn.mockReset()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const lastProps = () => mocks.providerProps.at(-1)!

describe('ZaturnoEngramindProvider (ZC-36)', () => {
  it('liga a lib no modo app, sem SSE, com hideChannelSlug, o layout fixo, os rótulos e as similares do escopo', async () => {
    mocks.api.get.mockImplementation(async (url: string) => (url.endsWith('/labels') ? ok(LABELS) : ok({ related: { m_1: [{ id: 'm_2', score: 0.9 }] }, pending: false })))
    render(
      <ZaturnoEngramindProvider scopeRef={{ area: 'admin', scope: { kind: 'vendedor' } }}>
        <span />
      </ZaturnoEngramindProvider>,
    )
    await waitFor(() => expect((lastProps().channelLabels as Map<string, unknown>).size).toBe(1))
    await waitFor(() => expect(lastProps().relatedMemories).toBeTruthy())
    const props = lastProps()
    expect(props).toMatchObject({ mode: 'app', app: 'zaturno', events: null, hideChannelSlug: true })
    expect(props.universeLayout).toEqual(UNIVERSE_LAYOUT)
    expect((props.channelLabels as Map<string, unknown>).get(GLOBAL)).toEqual(LABELS[GLOBAL])
    expect((props.relatedMemories as Map<string, unknown>).get('m_1')).toEqual([{ id: 'm_2', score: 0.9 }])
    expect(mocks.api.get).toHaveBeenCalledWith('/ai/agent-memory/vendedor/labels', expect.anything())
    expect(mocks.api.get).toHaveBeenCalledWith('/ai/agent-memory/vendedor/related-memories', expect.anything())
  })

  it('similares pendentes: pede de novo até o servidor completar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let calls = 0
    mocks.api.get.mockImplementation(async (url: string) => {
      if (url.endsWith('/labels')) return ok(LABELS)
      calls += 1
      return ok({ related: {}, pending: calls === 1 })
    })
    render(
      <ZaturnoEngramindProvider scopeRef={{ area: 'empresa', slug: 'acme', scope: { kind: 'empresa' } }}>
        <span />
      </ZaturnoEngramindProvider>,
    )
    await waitFor(() => expect(calls).toBe(1))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RELATED_POLL_MS + 100)
    })
    await waitFor(() => expect(calls).toBe(2))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RELATED_POLL_MS * 3)
    })
    expect(calls).toBe(2)
    expect(relatedRefetchInterval({ pending: true })).toBe(RELATED_POLL_MS)
    expect(relatedRefetchInterval({ pending: false })).toBe(false)
    expect(relatedRefetchInterval(undefined)).toBe(false)
  })
})

describe('agentMemorySource (ZC-36)', () => {
  it('chama o proxy do escopo pelo axios do projeto e desembrulha a resposta', async () => {
    mocks.api.get.mockResolvedValue(ok({ memories: [], next_cursor: null }))
    mocks.api.post.mockResolvedValue(ok({ memory: { id: 'm_1' } }))
    const source = agentMemorySource('/acme/agent-memory/conversa/eeeeeeeeeeeeeeeeeeeeeeee')
    expect(await source.request('get', 'memories', { params: { status: 'active' } })).toEqual({ memories: [], next_cursor: null })
    expect(mocks.api.get).toHaveBeenCalledWith('/acme/agent-memory/conversa/eeeeeeeeeeeeeeeeeeeeeeee/memories', { params: { status: 'active' } })
    await source.request('post', 'memories/m_1/pin', { body: {} })
    expect(mocks.api.post).toHaveBeenCalledWith('/acme/agent-memory/conversa/eeeeeeeeeeeeeeeeeeeeeeee/memories/m_1/pin', {})
  })

  it('erro do servidor vira EngramindError com a mensagem pt-BR e o código', async () => {
    const response = { status: 403, statusText: 'Forbidden', headers: {}, config: { headers: new AxiosHeaders() }, data: { success: false, error: 'Você não tem permissão para alterar estas memórias.', code: 'FORBIDDEN' } }
    mocks.api.patch.mockRejectedValue(new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, response as never))
    const source = agentMemorySource('/ai/agent-memory/vendedor')
    const error = await source.request('patch', 'memories/m_1', { body: { text: 'x' } }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(EngramindError)
    expect(error).toMatchObject({ status: 403, code: 'FORBIDDEN', message: 'Você não tem permissão para alterar estas memórias.' })
  })
})
