/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

/**
 * ZC-55: fechar o chat (desmontar) só solta a leitura — o turno continua no servidor; só o "Parar" chama o endpoint
 * de parar; reabrir o chat com a conversa "respondendo" reconecta ao stream e mostra a resposta ao vivo.
 */

const mocks = vi.hoisted(() => ({ post: vi.fn(async () => ({ data: { data: { stopped: true } } })) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/lib/api', () => ({ api: { post: mocks.post, get: vi.fn() }, apiErrorCode: () => null }))
vi.mock('@/features/assistant/constants', async (importOriginal) => ({ ...(await importOriginal<object>()), ASSISTANT_ATTACH_RETRY_MS: 10 }))
vi.mock('@/features/assistant/hooks/useAssistantSessions', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/assistant/hooks/useAssistantSessions')>()
  const detail = { data: { session: { id: 's1', status: 'running', lastMessageAt: '2026-11-26T12:00:00.000Z' }, messages: [] }, isLoading: false, isError: false, refetch: vi.fn() }
  return { ...original, useAssistantStatus: () => ({ data: undefined }), useAssistantSession: () => detail }
})

import { toast } from 'sonner'
import { useAssistantTurn } from '@/features/assistant/hooks/useAssistantTurn'
import { AssistantChat } from '@/features/assistant/components/chat/AssistantChat'

const encoder = new TextEncoder()

/**
 * Resposta NDJSON que entrega as linhas e fica aberta (turno em andamento) até o sinal abortar. Com `dropCalls`, as
 * primeiras N conexões caem no meio (erro de rede) depois de entregar as linhas.
 */
function openStream(lines: unknown[], seen: { signal?: AbortSignal; cancelled?: boolean }, dropCalls = 0) {
  let calls = 0
  return vi.fn(async (_url: string, init?: { signal?: AbortSignal }) => {
    seen.signal = init?.signal
    const drop = calls++ < dropCalls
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
            if (drop) return Promise.reject(new TypeError('network error'))
            return new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('abortado', 'AbortError'))))
          },
          cancel: async () => {
            seen.cancelled = true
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

describe('useAssistantTurn: o turno não depende do chat montado', () => {
  it('desmontar no meio da resposta só solta a leitura: NÃO chama o endpoint de parar', async () => {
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

  it('attach reconecta ao stream do turno em andamento e reconstrói a resposta ao vivo', async () => {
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

  it('depois do turn-end (ex.: após "Parar"), a tela sai de "respondendo" mesmo com o stream ainda aberto (título sendo gerado)', async () => {
    const seen: { signal?: AbortSignal; cancelled?: boolean } = {}
    const fetchMock = openStream([...turnLines, { type: 'turn-end', messageId: 'm1', status: 'interrupted', errorCode: 'interrupted' }], seen)
    vi.stubGlobal('fetch', fetchMock)
    const { result, unmount } = renderHook(() => useAssistantTurn('sessao-1', 'acme'), { wrapper: wrapperFor(new QueryClient()) })
    let sent: Promise<boolean> = Promise.resolve(false)
    act(() => {
      sent = result.current.send('Oi')
    })
    await act(async () => {
      expect(await sent).toBe(true)
    })
    expect(result.current.running).toBe(false)
    expect(result.current.live).toBeNull()
    expect(seen.cancelled).toBe(true)
    expect(toast.error).not.toHaveBeenCalled()
    unmount()
  })

  it('a conexão cai no meio do envio: sem toast de erro (o turno segue no servidor) e o resultado não é falha', async () => {
    vi.stubGlobal('fetch', openStream(turnLines, {}, 1))
    const { result, unmount } = renderHook(() => useAssistantTurn('sessao-1', 'acme'), { wrapper: wrapperFor(new QueryClient()) })
    let sent: Promise<boolean> = Promise.resolve(false)
    act(() => {
      sent = result.current.send('Oi')
    })
    await act(async () => {
      expect(await sent).toBe(true)
    })
    expect(toast.error).not.toHaveBeenCalled()
    expect(result.current.running).toBe(false)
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

  it('a conexão reconectada cai no meio: tenta de novo e volta a mostrar a resposta ao vivo', async () => {
    const seen: { signal?: AbortSignal } = {}
    const fetchMock = openStream(turnLines, seen, 1)
    vi.stubGlobal('fetch', fetchMock)
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <AssistantChat sessionId="s1" displayName="Agente Titania" slug={null} />
      </QueryClientProvider>,
    )
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2), { timeout: 3000 })
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual(['/api/assistant/sessions/s1/stream', '/api/assistant/sessions/s1/stream'])
    expect(await screen.findByText('Resposta parcial ao vivo', {}, { timeout: 3000 })).toBeTruthy()
    expect(toast.error).not.toHaveBeenCalled()
    view.unmount()
  })
})
