/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const mocks = vi.hoisted(() => {
  const handlers = new Map<string, () => void>()
  return {
    handlers,
    refresh: vi.fn(),
    available: true,
    channel: { bind: vi.fn((event: string, fn: () => void) => handlers.set(event, fn)), unbind: vi.fn((event: string) => handlers.delete(event)) },
    acquire: vi.fn(),
    release: vi.fn(),
  }
})

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('@/lib/pusher/client', () => ({
  isPusherClientAvailable: () => mocks.available,
  acquireChannel: (name: string) => {
    mocks.acquire(name)
    return mocks.channel
  },
  releaseChannel: mocks.release,
}))

import { PlatformThemeRealtime } from '@/features/platform-theme/components/PlatformThemeRealtime'

const mount = (enabled: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlatformThemeRealtime enabled={enabled} />
    </QueryClientProvider>,
  )

beforeEach(() => {
  mocks.available = true
  mocks.handlers.clear()
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Tema da plataforma em tempo real', () => {
  it('com sessão: assina private-platform-theme e recarrega o layout quando o tema muda', () => {
    mount(true)
    expect(mocks.acquire).toHaveBeenCalledWith('private-platform-theme')
    mocks.handlers.get('platform-theme-updated')!()
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it('ao desmontar, solta o canal; sem sessão ou sem Pusher, nem assina', () => {
    const { unmount } = mount(true)
    unmount()
    expect(mocks.channel.unbind).toHaveBeenCalledWith('platform-theme-updated', expect.any(Function))
    expect(mocks.release).toHaveBeenCalledWith('private-platform-theme')
    vi.clearAllMocks()
    mount(false)
    mocks.available = false
    mount(true)
    expect(mocks.acquire).not.toHaveBeenCalled()
  })
})
