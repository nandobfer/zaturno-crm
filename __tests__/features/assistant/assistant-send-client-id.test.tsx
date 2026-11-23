/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

/**
 * Regressão da mensagem duplicada (ZC-25): o envio manda ao servidor o MESMO `clientMessageId` do balão otimista, e
 * o schema da API aceita o formato gerado no navegador.
 */

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { assistantMessageSchema } from '@/features/assistant/schemas'
import { newClientMessageId, useAssistantTurn } from '@/features/assistant/hooks/useAssistantTurn'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('envio com clientMessageId', () => {
  it('o corpo do POST leva o clientMessageId do balão otimista', async () => {
    let release: () => void = () => {}
    const pendingRead = new Promise<{ done: true; value: undefined }>((resolve) => {
      release = () => resolve({ done: true, value: undefined })
    })
    const fetchMock = vi.fn(async () => ({ ok: true, body: { getReader: () => ({ read: () => pendingRead }) } }))
    vi.stubGlobal('fetch', fetchMock)
    const client = new QueryClient()
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useAssistantTurn('sessao-1', 'acme'), { wrapper })

    let sent: Promise<boolean> = Promise.resolve(false)
    act(() => {
      sent = result.current.send('Quantos clientes tenho?')
    })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string }]
    const body = JSON.parse(init.body) as { text: string; clientMessageId: string; slug: string }
    expect(url).toBe('/api/assistant/sessions/sessao-1/messages')
    expect(body.text).toBe('Quantos clientes tenho?')
    expect(body.clientMessageId).toBeTruthy()
    expect(result.current.pendingUser?.clientMessageId).toBe(body.clientMessageId)
    expect(assistantMessageSchema.safeParse(body).success).toBe(true)

    release()
    await act(async () => {
      await sent
    })
  })
})

describe('assistantMessageSchema e o id gerado no navegador', () => {
  it('aceita o id gerado (com e sem crypto.randomUUID)', () => {
    expect(assistantMessageSchema.safeParse({ text: 'Oi', clientMessageId: newClientMessageId() }).success).toBe(true)
    vi.stubGlobal('crypto', {})
    expect(assistantMessageSchema.safeParse({ text: 'Oi', clientMessageId: newClientMessageId() }).success).toBe(true)
  })

  it('recusa id inválido e aceita a ausência (clientes antigos)', () => {
    expect(assistantMessageSchema.safeParse({ text: 'Oi', clientMessageId: 'curto' }).success).toBe(false)
    expect(assistantMessageSchema.safeParse({ text: 'Oi', clientMessageId: 'tem espaço e $ímbolos!' }).success).toBe(false)
    expect(assistantMessageSchema.safeParse({ text: 'Oi' }).success).toBe(true)
  })
})
