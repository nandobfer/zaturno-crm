/** @vitest-environment happy-dom */

import React from 'react'
import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ calls: [] as Array<{ handlers: Record<string, () => void>; channels?: string[] }>, restricted: [] as string[] }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: (handlers: Record<string, () => void>, channels?: string[]) => void mocks.calls.push({ handlers, channels }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'orbita' }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { escoposRestritos: mocks.restricted, empresas: [{ id: 'c1', slug: 'orbita', filiais: [] }] } }) }))

import { metaLeadAdsKeys, useMetaLeadAdsRealtime } from '@/features/marketing/hooks/useMetaLeadAds'

function setup() {
  const queryClient = new QueryClient()
  queryClient.setQueryData(metaLeadAdsKeys.forms('orbita'), [])
  renderHook(() => useMetaLeadAdsRealtime(), { wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> })
  return () => queryClient.getQueryState(metaLeadAdsKeys.forms('orbita'))?.isInvalidated
}
beforeEach(() => {
  mocks.calls = []
  mocks.restricted = []
})

describe('tempo real dos formulários da Meta', () => {
  it('quem alcança a empresa inteira ouve os canais de Marketing, não os dos outros módulos', () => {
    const invalidated = setup()
    expect(mocks.calls.map((call) => call.channels)).toEqual([['private-company-c1-marketing', 'private-company-c1-marketing-receipts'], []])
    Object.values(mocks.calls[0].handlers)[0]()
    expect(invalidated()).toBe(true)
  })

  it('quem tem limite não assina os recebimentos: acompanha pelas oportunidades que alcança', () => {
    mocks.restricted = ['filial']
    const invalidated = setup()
    expect(mocks.calls.map((call) => call.channels)).toEqual([['private-company-c1-marketing'], undefined])
    mocks.calls[1].handlers['lead-updated']()
    expect(invalidated()).toBe(true)
  })
})
