/** @vitest-environment happy-dom */

import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'

const mocks = vi.hoisted(() => ({ post: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn() }))

vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/lib/api', () => ({
  api: { post: mocks.post, patch: vi.fn(), delete: vi.fn() },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
}))

import { useContactMutation } from '@/features/clients/hooks/useClientMutations'

const input = { nome: 'Maria', cargo: '', celular: '5541999990000', telefone: null, principal: false }

function axios409(data: unknown) {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('Este celular já está cadastrado em outro cliente da empresa', '409', config, null, { status: 409, statusText: '', headers: {}, config, data })
}

function renderMutation() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  return renderHook(() => useContactMutation('c1'), { wrapper }).result
}

beforeEach(() => vi.clearAllMocks())

describe('useContactMutation: erros ao salvar contato', () => {
  it('erro de campo (celular de outro cliente) fica no campo, sem toast (#157)', async () => {
    const reason = 'Este celular já está cadastrado em outro cliente da empresa'
    mocks.post.mockRejectedValue(axios409({ success: false, error: reason, code: 'CELULAR_TAKEN_COMPANY', details: { fieldErrors: [{ field: 'celular', reason }] } }))
    const result = renderMutation()
    await act(async () => {
      await result.current.mutateAsync({ type: 'add', input }).catch(() => undefined)
    })
    expect(mocks.post).toHaveBeenCalledWith('/acme/clients/c1/contacts', input)
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('erro que não é de campo continua no toast', async () => {
    mocks.post.mockRejectedValue(axios409({ success: false, error: 'Defina outro contato como principal antes de desmarcar este', code: 'PRINCIPAL_REQUIRED' }))
    const result = renderMutation()
    await act(async () => {
      await result.current.mutateAsync({ type: 'add', input }).catch(() => undefined)
    })
    expect(mocks.toastError).toHaveBeenCalledTimes(1)
  })
})
