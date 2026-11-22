/** @vitest-environment happy-dom */

import React from 'react'
import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  handlers: {} as Record<string, (payload: Record<string, unknown>) => void>,
  channels: undefined as string[] | undefined,
  refresh: vi.fn(),
  me: { escoposRestritos: [] as string[] } as unknown,
}))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({
  useCompanyRealtime: (handlers: Record<string, (payload: Record<string, unknown>) => void>, channels?: string[]) => {
    mocks.handlers = handlers
    mocks.channels = channels
  },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: mocks.me }) }))

import { useCompanyIdentityRealtime } from '@/features/companies/hooks/useCompanyIdentityRealtime'
import { companyKeys } from '@/features/companies/hooks/useCompanies'
import { COMPANY_IDENTITY_UPDATED_EVENT } from '@/lib/companies/identity'
import { COMPANY_PLAN_CHANGED_EVENT } from '@/features/company-plan/constants'
import { companyAllChannel } from '@/lib/pusher/channel-names'

function setup() {
  const queryClient = new QueryClient()
  queryClient.setQueryData(['current-user'], {})
  queryClient.setQueryData(companyKeys.all, [])
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  renderHook(() => useCompanyIdentityRealtime([{ id: 'c1', filiais: [] }]), { wrapper })
  return (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.handlers = {}
})

describe('tempo real do hub (#190, ZC-12)', () => {
  it('assina o canal de cada CRM acessível com a identidade e o plano em vigor', () => {
    setup()
    expect(mocks.channels).toEqual([companyAllChannel('c1')])
    expect(Object.keys(mocks.handlers).sort()).toEqual([COMPANY_IDENTITY_UPDATED_EVENT, COMPANY_PLAN_CHANGED_EVENT].sort())
  })

  it.each([COMPANY_IDENTITY_UPDATED_EVENT, COMPANY_PLAN_CHANGED_EVENT])('%s recarrega os cartões, o usuário atual e o cadastro', (event) => {
    const invalidated = setup()
    mocks.handlers[event]!({ companyId: 'c1' })
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
    expect(invalidated(['current-user'])).toBe(true)
    expect(invalidated(companyKeys.all)).toBe(true)
  })
})
