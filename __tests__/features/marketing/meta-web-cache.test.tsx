/** @vitest-environment happy-dom */

import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), handlers: {} as Record<string, () => void> }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, post: mocks.post, patch: mocks.patch } }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: (handlers: Record<string, () => void>) => { mocks.handlers = handlers } }))

import { useMarketingRealtime } from '@/features/marketing/hooks/useMarketing'
import { useMetaWebConnections, useMetaWebDiagnostics, useMetaWebMode, useMetaWebOptions, useUpdateMetaWeb } from '@/features/marketing/hooks/useMetaWeb'

/** Atualização da tela da Meta Ads (ZC-99): a gravação basta, sem depender do tempo real. */

const BASE = '/acme/marketing/meta-ads/connections'
const reads = () => mocks.get.mock.calls.map(([path]) => path as string).sort()
const ALL = [BASE, `${BASE}/c1/diagnostics`, `${BASE}/options`]

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return renderHook(() => {
    useMarketingRealtime()
    return { queries: [useMetaWebConnections(), useMetaWebOptions(), useMetaWebDiagnostics('c1')], mode: useMetaWebMode(), update: useUpdateMetaWeb() }
  }, { wrapper })
}
async function loaded() {
  const view = mount()
  await waitFor(() => expect(view.result.current.queries.every((query) => query.isSuccess)).toBe(true))
  mocks.get.mockClear()
  return view
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockResolvedValue({ data: { success: true, data: [] } })
  mocks.post.mockResolvedValue({ data: { success: true, data: { confirmacao: 'prova' } } })
})

describe('gravação sem tempo real', () => {
  it('pausar refaz lista, opções e diagnóstico', async () => {
    const { result } = await loaded()
    await act(() => result.current.mode.mutateAsync({ id: 'c1', revisao: 4, acao: 'pause' }))
    await waitFor(() => expect(reads()).toEqual(ALL))
  })

  it('conflito de revisão também busca a versão nova', async () => {
    const { result } = await loaded()
    mocks.patch.mockRejectedValue(new Error('409'))
    await act(async () => { await result.current.update.mutateAsync({ id: 'c1' } as never).catch(() => null) })
    await waitFor(() => expect(reads()).toEqual(ALL))
  })

  it('ativar usa a prova pedida na hora', async () => {
    const { result } = await loaded()
    await act(() => result.current.mode.mutateAsync({ id: 'c1', revisao: 4, acao: 'activate' }))
    expect(mocks.post.mock.calls).toEqual([[`${BASE}/c1/activate/confirmation`, { revisao: 4 }], [`${BASE}/c1/activate`, { revisao: 4, confirmacao: 'prova' }]])
  })
})

it('evento de outra pessoa refaz as mesmas consultas', async () => {
  await loaded()
  act(() => mocks.handlers['marketing-updated']!())
  await waitFor(() => expect(reads()).toEqual(ALL))
})
