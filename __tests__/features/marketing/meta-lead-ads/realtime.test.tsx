/** @vitest-environment happy-dom */

import React from 'react'
import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ calls: [] as Array<{ handlers: Record<string, () => void>; channels?: string[] }>, receipts: [] as string[] }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: (handlers: Record<string, () => void>, channels?: string[]) => void mocks.calls.push({ handlers, channels }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'orbita' }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { empresas: [{ id: 'c1', slug: 'orbita', filiais: [] }] } }) }))

import { metaLeadAdsKeys, useMetaLeadAdsRealtime } from '@/features/marketing/hooks/useMetaLeadAds'

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  queryClient.setQueryData(metaLeadAdsKeys.forms('orbita'), [])
  queryClient.setQueryData(metaLeadAdsKeys.overview('orbita'), { canaisRecebimentos: mocks.receipts })
  renderHook(() => useMetaLeadAdsRealtime(), { wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> })
  return () => queryClient.getQueryState(metaLeadAdsKeys.forms('orbita'))?.isInvalidated
}
beforeEach(() => {
  mocks.calls = []
  mocks.receipts = []
})

describe('tempo real dos formulários da Meta', () => {
  it('ouve a configuração e só os canais de recebimentos que o servidor liberou', () => {
    mocks.receipts = ['private-company-c1-marketing-receipts-all-u1']
    const invalidated = setup()
    expect(mocks.calls.map((call) => call.channels)).toEqual([['private-company-c1-marketing', 'private-company-c1-marketing-receipts-all-u1']])
    Object.values(mocks.calls[0].handlers)[0]()
    expect(invalidated()).toBe(true)
  })

  it('sem canal liberado, não assina os eventos gerais do CRM', () => {
    setup()
    expect(mocks.calls.map((call) => call.channels)).toEqual([['private-company-c1-marketing']])
    expect(Object.keys(mocks.calls[0].handlers)).toEqual(['marketing-lead-ads-updated'])
  })
})
