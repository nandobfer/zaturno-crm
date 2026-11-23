/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
  warning: vi.fn(),
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: mocks.warning } }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, put: mocks.put, post: mocks.post, delete: mocks.delete }
  return { default: api, api }
})

import { useRoles } from '@/features/roles/hooks/useRoles'

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return renderHook(() => useRoles(), { wrapper })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockResolvedValue({ data: { success: true, data: { roles: [], total: 0 } } })
})

afterEach(cleanup)

describe('useRoles — aviso de sincronização com os perfis das empresas (ZC-26)', () => {
  it('gravação global com falha na sincronização avisa; sem falha, não avisa', async () => {
    const { result } = setup()
    mocks.put.mockResolvedValueOnce({ data: { success: true, data: { _id: 'r1', sincronizacao: { falhas: 2 } } } })
    await act(() => result.current.updateRole.mutateAsync({ id: 'r1', data: { nome: 'X' } }))
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('perfis de algumas empresas não foram atualizados'))

    mocks.warning.mockClear()
    mocks.post.mockResolvedValueOnce({ data: { success: true, data: { _id: 'r2' } } })
    await act(() => result.current.createRole.mutateAsync({ nome: 'Y', descricao: '', cor: 'cinza', permissoes: [], escopos: ['empresa'], ativo: true }))
    expect(mocks.warning).not.toHaveBeenCalled()

    mocks.delete.mockResolvedValueOnce({ data: { success: true, data: { id: 'r1', sincronizacao: { falhas: 1 } } } })
    await act(() => result.current.deleteRole.mutateAsync('r1'))
    expect(mocks.warning).toHaveBeenCalledTimes(1)
  })
})
