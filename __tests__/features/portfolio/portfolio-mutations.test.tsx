/** @vitest-environment happy-dom */

import React from 'react'
import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider, type InfiniteData } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClientBolsaoResponse, PortfolioResponse } from '@/features/clients/types'

const mocks = vi.hoisted(() => ({ post: vi.fn(), push: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn(), errorCode: null as string | null }))
vi.mock('@/lib/api', () => ({
  api: { post: mocks.post },
  apiErrorMessage: (_error: unknown, fallback: string) => fallback,
  apiErrorCode: () => mocks.errorCode,
}))
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))

import { useCreateClientLead } from '@/features/portfolio/hooks/useCreateClientLead'
import { ALREADY_TAKEN_MESSAGE, useTakeBolsaoClient } from '@/features/portfolio/hooks/useTakeBolsaoClient'
import { bolsaoSinceText, lastPurchaseText, placeText, waitingConversationText } from '@/features/portfolio/utils/format'

const wrapper = (queryClient: QueryClient) =>
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }

const portfolioKey = ['clients', 'acme', 'portfolio', { visao: 'minha' }]
const portfolioData = (): InfiniteData<PortfolioResponse> => ({
  pageParams: [0],
  pages: [{ items: [{ id: 'c1', razaoSocial: 'Fazenda', lead: null } as PortfolioResponse['items'][number]], total: 1, nextOffset: null, visao: 'minha', podeVerEquipe: false, faixaEmRisco: true }],
})
const bolsaoKey = ['clients', 'acme', 'bolsao', {}]
const bolsaoData = (): InfiniteData<ClientBolsaoResponse> => ({
  pageParams: [0],
  pages: [{ items: [{ id: 'b1' }, { id: 'b2' }] as ClientBolsaoResponse['items'], total: 2, nextOffset: null, cidades: [] }],
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.errorCode = null
})

describe('Criar lead pela Minha carteira', () => {
  it('cria o lead na etapa escolhida e o cliente passa a ter lead (resposta otimista)', async () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(portfolioKey, portfolioData())
    mocks.post.mockResolvedValue({ data: { success: true, data: { id: 'l1', etapa: 'lead', razaoSocial: 'Fazenda' } } })
    const { result } = renderHook(() => useCreateClientLead(), { wrapper: wrapper(queryClient) })
    await act(() => result.current.mutateAsync({ client: { id: 'c1', razaoSocial: 'Fazenda' }, etapa: 'lead' }))
    expect(mocks.post).toHaveBeenCalledWith('/acme/leads', { tipo: 'cliente', etapa: 'lead', clientId: 'c1' })
    expect(queryClient.getQueryData<InfiniteData<PortfolioResponse>>(portfolioKey)!.pages[0]!.items[0]!.lead).toEqual({ id: 'l1', etapa: 'lead' })
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Lead criado: Fazenda')
  })

  it('falha: volta para "Criar lead" e explica no toast', async () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(portfolioKey, portfolioData())
    mocks.post.mockRejectedValue(new Error('409'))
    const { result } = renderHook(() => useCreateClientLead(), { wrapper: wrapper(queryClient) })
    await act(async () => {
      await result.current.mutateAsync({ client: { id: 'c1', razaoSocial: 'Fazenda' }, etapa: 'prospeccao' }).catch(() => undefined)
    })
    expect(queryClient.getQueryData<InfiniteData<PortfolioResponse>>(portfolioKey)!.pages[0]!.items[0]!.lead).toBeNull()
    expect(mocks.toastError).toHaveBeenCalledWith('Não foi possível criar o lead')
  })
})

describe('Assumir do Bolsão', () => {
  it('assume a conversa, tira o cliente da lista e abre a conversa no Atendimento', async () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(bolsaoKey, bolsaoData())
    mocks.post.mockResolvedValue({ data: { success: true } })
    const { result } = renderHook(() => useTakeBolsaoClient(), { wrapper: wrapper(queryClient) })
    await act(() => result.current.mutateAsync({ clientId: 'b1', conversationId: 'v1' }))
    expect(mocks.post).toHaveBeenCalledWith('/acme/conversations/v1/take')
    expect(mocks.push).toHaveBeenCalledWith('/acme/atendimento?conversa=v1')
  })

  it('outro vendedor assumiu antes: o cliente volta à lista e o aviso diz isso', async () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(bolsaoKey, bolsaoData())
    mocks.post.mockRejectedValue(new Error('409'))
    mocks.errorCode = 'ALREADY_TAKEN'
    const { result } = renderHook(() => useTakeBolsaoClient(), { wrapper: wrapper(queryClient) })
    await act(async () => {
      await result.current.mutateAsync({ clientId: 'b1', conversationId: 'v1' }).catch(() => undefined)
    })
    const data = queryClient.getQueryData<InfiniteData<ClientBolsaoResponse>>(bolsaoKey)!
    expect(data.pages[0]!.items.map((item) => item.id)).toEqual(['b1', 'b2'])
    expect(data.pages[0]!.total).toBe(2)
    expect(mocks.toastError).toHaveBeenCalledWith(ALREADY_TAKEN_MESSAGE)
    expect(mocks.push).not.toHaveBeenCalled()
  })
})

describe('textos das linhas', () => {
  const now = new Date(2026, 9, 21, 15)

  it('última compra com a data e há quantos dias; sem compra, "Sem registro"', () => {
    expect(lastPurchaseText('2026-08-02T00:00:00.000Z', now)).toBe('02/08/2026 · há 80 dias')
    expect(lastPurchaseText('2026-10-20T00:00:00.000Z', now)).toBe('20/10/2026 · há 1 dia')
    expect(lastPurchaseText(null, now)).toBe('Sem registro')
  })

  it('tempo no Bolsão, conversa esperando e local', () => {
    expect(bolsaoSinceText(new Date(2026, 9, 18, 9).toISOString(), now)).toBe('Há 3 dias')
    expect(bolsaoSinceText(new Date(2026, 9, 21, 9).toISOString(), now)).toBe('Hoje')
    expect(waitingConversationText(new Date(2026, 9, 21, 13).toISOString(), now)).toBe('Conversa esperando há 2 horas')
    expect(placeText({ cidade: 'Cascavel', uf: 'PR', filialNome: 'Filial Cascavel' })).toBe('Cascavel/PR · Filial Cascavel')
    expect(placeText({ cidade: '', uf: '', filialNome: null })).toBe('—')
  })
})
