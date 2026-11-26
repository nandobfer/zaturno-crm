/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

/**
 * ZC-55: fechar o chat (desmontar) s\u00f3 solta a leitura \u2014 o turno continua no servidor; s\u00f3 o "Parar" chama o endpoint
 * de parar; reabrir o chat com a conversa "respondendo" reconecta ao stream e mostra a resposta ao vivo.
 */

const mocks = vi.hoisted(() => ({ post: vi.fn(async () => ({ data: { data: { stopped: true } } })) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/lib/api', () => ({ api: { post: mocks.post, get: vi.fn() }, apiErrorCode: () => null }))
vi.mock('@/features/assistant/hooks/useAssistantSessions', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/assistant/hooks/useAssistantSessions')>()
  const detail = { data: { session: { id: 's1', status: 'running', lastMessageAt: '2026-11-26T12:00:00.000Z' }, messages: [] }, isLoading: false, isError: false, refetch: vi.fn() }
  return { ...original, useAssistantStatus: () => ({ data: undefined }), useAssistantSession: () => detail }
})

import { useAssistantTurn } from '@/features/assistant/hooks/useAssistantTurn'
import { AssistantChat } from '@/features/assistant/components/chat/AssistantChat'

const encoder = new TextEncoder()

/** Resposta NDJSON que entrega as linhas e fica aberta (turno em andamento) at\u00e9 o sinal abortar. */
function openStream(lines: unknown[], seen: { signal?: AbortSignal }) {
  return vi.fn(async (_url: string, init?: { signal?: AbortSignal }) => {
    seen.signal = init?.signal
    let sent = false
    return {
      ok: true,
      body: {
        getReader: () => ({
          read: () => {
            if (!sent) {
              sent = true
              return Promise.resolve({ done: false, value: encoder.encode(lines.map((line) => `${JSON.stringify(line)}\n`).join('')) })
            }
            return new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('abortado', 'AbortError'))))
          },
        }),
      },
    }
  })
}

const turnLines = [
  { type: 'turn-start', messageId: 'm1', startedAt: '2026-11-26T12:00:00.000Z' },
  { type: 'text-delta', text: 'Resposta parcial ao vivo' },
]

function wrapperFor(client: QueryClient) {
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
  return Wrapper
}

beforeEach(() => vi.clearAllMocks())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useAssistantTurn: o turno n\u00e3o depende do chat montado', () => {
  it('desmontar no meio da resposta s\u00f3 solta a leitura: N\u00c3O chama o endpoint de parar', async () => {
    const seen: { signal?: AbortSignal } = {}
    vi.stubGlobal('fetch', openStream(turnLines, seen))
    const { result, unmount } = renderHook(() => useAssistantTurn('sessao-1', 'acme'), { wrapper: wrapperFor(new QueryClient()) })
    act(() => {
      void result.current.send('Oi')
    })
    await vi.waitFor(() => expect(result.current.live?.parts).toEqual([{ type: 'text', text: 'Resposta parcial ao vivo' }]))
    unmount()
    expect(seen.signal?.aborted).toBe(true)
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('"Parar" chama POST /assistant/sessions/{id}/stop', async () => {
    const seen: { signal?: AbortSignal } = {}
    vi.stubGlobal('fetch', openStream(turnLines, seen))
    const { result, unmount } = renderHook(() => useAssistantTurn('sessao-1', 'acme'), { wrapper: wrapperFor(new QueryClient()) })
    act(() => {
      void result.current.send('Oi')
    })
    await vi.waitFor(() => expect(result.current.running).toBe(true))
    act(() => result.current.stop())
    expect(mocks.post).toHaveBeenCalledWith('/assistant/sessions/sessao-1/stop')
    unmount()
  })

  it('attach reconecta ao stream do turno em andamento e reconstr\u00f3i a resposta ao vivo', async () => {
    const seen: { signal?: AbortSignal } = {}
    const fetchMock = openStream(turnLines, seen)
    vi.stubGlobal('fetch', fetchMock)
    const { result, unmount } = renderHook(() => useAssistantTurn('sessao-1', 'acme'), { wrapper: wrapperFor(new QueryClient()) })
    act(() => {
      void result.current.attach('sessao-1')
    })
    await vi.waitFor(() => expect(result.current.live?.parts).toEqual([{ type: 'text', text: 'Resposta parcial ao vivo' }]))
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/assistant/sessions/sessao-1/stream')
    expect(result.current.running).toBe(true)
    unmount()
  })
})

describe('AssistantChat reaberto com a conversa respondendo', () => {
  it('ao montar, reconecta ao stream e mostra a resposta em andamento', async () => {
    const seen: { signal?: AbortSignal } = {}
    const fetchMock = openStream(turnLines, seen)
    vi.stubGlobal('fetch', fetchMock)
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <AssistantChat sessionId="s1" displayName="Agente Titania" slug={null} />
      </QueryClientProvider>,
    )
    expect(await screen.findByText('Resposta parcial ao vivo', {}, { timeout: 3000 })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/assistant/sessions/s1/stream')
    // Fechar o chat de novo: só solta a leitura.
    view.unmount()
    expect(seen.signal?.aborted).toBe(true)
    expect(mocks.post).not.toHaveBeenCalled()
  })
})
