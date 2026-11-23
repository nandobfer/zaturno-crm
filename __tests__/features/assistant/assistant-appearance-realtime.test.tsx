/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const mocks = vi.hoisted(() => ({ bind: vi.fn(), unbind: vi.fn(), acquire: vi.fn(), release: vi.fn() }))

vi.mock('@/lib/pusher/client', () => ({
  isPusherClientAvailable: () => true,
  acquireChannel: (name: string) => {
    mocks.acquire(name)
    return { bind: mocks.bind, unbind: mocks.unbind }
  },
  releaseChannel: (name: string) => mocks.release(name),
}))

import { useAssistantAppearanceRealtime } from '@/features/assistant/hooks/useAssistantAppearanceRealtime'

function Probe() {
  useAssistantAppearanceRealtime()
  return null
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('tempo real da aparência do assistente (ZC-32)', () => {
  it('assina o canal global e invalida o status ao receber o evento; solta o canal ao desmontar', () => {
    const client = new QueryClient()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const { unmount } = render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    )

    expect(mocks.acquire).toHaveBeenCalledWith('private-assistant')
    const handler = mocks.bind.mock.calls.find(([event]) => event === 'assistant-appearance-updated')?.[1] as (() => void) | undefined
    expect(typeof handler).toBe('function')
    handler?.()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['assistant', 'status'] })

    unmount()
    expect(mocks.unbind).toHaveBeenCalledWith('assistant-appearance-updated', handler)
    expect(mocks.release).toHaveBeenCalledWith('private-assistant')
  })
})
