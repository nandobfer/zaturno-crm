/** @vitest-environment happy-dom */

import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClientProposalDto, ClientQuoteDto } from '@/features/proposals/types'
import type { ClientHistoryPreferenceDto } from '@/features/sales-settings/types'

const mocks = vi.hoisted(() => ({
  handlers: {} as Record<string, () => void>,
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  get: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock('@/lib/pusher/useCompanyRealtime', () => ({
  useCompanyRealtime: (handlers: Record<string, () => void>) => {
    mocks.handlers = handlers
  },
}))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/lib/api', () => ({ api: { post: mocks.post, put: mocks.put, delete: mocks.del, get: mocks.get }, apiErrorCode: () => undefined, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }))

import { useClientProposals, useClientProposalsRealtime } from '@/features/proposals/hooks/useClientProposals'
import { useSaveClientHistoryPreference } from '@/features/sales-settings/hooks/useClientHistoryPreference'
import { useOpenProposalPdf } from '@/features/proposals/hooks/useProposals'

const KEY = ['clients', 'acme', 'proposals', 'c1']
const PREFERENCE_KEY = ['me', 'acme', 'preferences', 'client-history']
const proposal: ClientProposalDto = {
  tipo: 'proposta', cancelamento: null,
  documentoKey: 'proposta:q', filialNome: null, enviadaEm: null, vencimento: '2026-10-30T12:00:00Z', responsavelNome: 'Ana', naoEnviada: true,
  id: 'a', leadId: 'l1', quoteId: 'q', numero: '000124', versao: 2, templateNome: 'Padrão',
  categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a' }, status: 'enviada',
  substituida: false, cancelada: false, vencida: false, desatualizada: false, atual: true, cotacaoAberta: true,
  resposta: { situacao: 'reprovada', origem: 'manual', motivo: 'Preço acima do esperado', em: '2026-10-10T12:00:00Z', por: 'Maria' },
  total: 1000, economia: 0, validaAte: '2026-10-30T12:00:00Z', fileName: 'x.pdf', envios: [], criadaEm: '2026-10-12T12:00:00Z', criadaPor: 'Ana',
}

const quote: ClientQuoteDto = {
  tipo: 'cotacao', id: 'a', leadId: 'l1', codigo: 'COT-000001', situacao: 'aguardando', motivoPerda: null, montadaPeloAgente: false, total: 10, itens: 1,
  ultimoEnvio: null, criadaEm: '2026-10-12T12:00:00Z', criadaPor: null, cancelamento: null,
  documentoKey: 'cotacao:a', filialNome: null, enviadaEm: null, vencimento: null, responsavelNome: null, naoEnviada: true,
}

const wrapperFor = (client: QueryClient) =>
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.handlers = {}
})

describe('hooks do histórico na página do cliente', () => {
  it('tempo real: proposta aprovada por outra pessoa na ficha do funil refaz o histórico (critério 10)', () => {
    const client = new QueryClient()
    client.setQueryData(KEY, [proposal])
    renderHook(() => useClientProposalsRealtime('c1', true), { wrapper: wrapperFor(client) })
    expect(client.getQueryState(KEY)?.isInvalidated).toBe(false)
    mocks.handlers['lead-updated']!()
    expect(client.getQueryState(KEY)?.isInvalidated).toBe(true)
    expect(mocks.handlers['lead-moved']).toBeTypeOf('function')
  })

  it('busca cotações e propostas na rota de documentos do cliente', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: [quote, proposal] } })
    const { result } = renderHook(() => useClientProposals('c1', true), { wrapper: wrapperFor(new QueryClient()) })
    await waitFor(() => expect(result.current.data).toHaveLength(2))
    expect(mocks.get).toHaveBeenCalledWith('/acme/clients/c1/documents')
  })

  it('tempo real: o padrão da empresa para as canceladas refaz a configuração efetiva', () => {
    const client = new QueryClient()
    client.setQueryData(PREFERENCE_KEY, { empresa: true, usuario: null, efetiva: true })
    renderHook(() => useClientProposalsRealtime('c1', true), { wrapper: wrapperFor(client) })
    mocks.handlers['sales-settings-updated']!()
    expect(client.getQueryState(PREFERENCE_KEY)?.isInvalidated).toBe(true)
  })

})

describe('preferência "Mostrar canceladas"', () => {
  const initial: ClientHistoryPreferenceDto = { empresa: false, usuario: null, efetiva: false }

  it('valor diferente do padrão da empresa grava a preferência própria na hora (PUT)', async () => {
    const client = new QueryClient()
    client.setQueryData(PREFERENCE_KEY, initial)
    mocks.put.mockResolvedValue({ data: { success: true, data: { empresa: false, usuario: true, efetiva: true } } })
    const { result } = renderHook(() => useSaveClientHistoryPreference(), { wrapper: wrapperFor(client) })
    act(() => result.current.save(true))
    await waitFor(() => expect(client.getQueryData<ClientHistoryPreferenceDto>(PREFERENCE_KEY)).toEqual({ empresa: false, usuario: true, efetiva: true }))
    expect(mocks.put).toHaveBeenCalledWith('/acme/me/preferences/client-history', { exibirCanceladas: true })
    expect(mocks.del).not.toHaveBeenCalled()
  })

  it('voltar ao valor do padrão da empresa apaga a preferência (DELETE); falha volta o switch e avisa', async () => {
    const client = new QueryClient()
    client.setQueryData(PREFERENCE_KEY, { empresa: false, usuario: true, efetiva: true })
    let reject: (error: Error) => void = () => {}
    mocks.del.mockReturnValue(new Promise((_resolve, fail) => { reject = fail }))
    const { result } = renderHook(() => useSaveClientHistoryPreference(), { wrapper: wrapperFor(client) })
    act(() => result.current.save(false))
    await waitFor(() => expect(client.getQueryData<ClientHistoryPreferenceDto>(PREFERENCE_KEY)).toEqual({ empresa: false, usuario: null, efetiva: false }))
    expect(mocks.del).toHaveBeenCalledWith('/acme/me/preferences/client-history')
    expect(mocks.put).not.toHaveBeenCalled()
    await act(async () => reject(new Error('falhou')))
    await waitFor(() => expect(client.getQueryData<ClientHistoryPreferenceDto>(PREFERENCE_KEY)?.efetiva).toBe(true))
    expect(mocks.toastError).toHaveBeenCalledWith('Não foi possível salvar a sua preferência.')
  })
})

describe('useOpenProposalPdf', () => {
  it('baixa o PDF pelo lead do documento', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    mocks.get.mockResolvedValue({ data: { success: true, data: { url: 'https://s3/x.pdf' } } })
    const { result } = renderHook(() => useOpenProposalPdf(), { wrapper: wrapperFor(new QueryClient()) })
    act(() => result.current.download('a', 'l1'))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://s3/x.pdf'))
    expect(mocks.get).toHaveBeenCalledWith('/acme/leads/l1/proposals/a/pdf', { params: { download: 1 } })
    vi.unstubAllGlobals()
  })

  it('sem lead, não chama a API (evita /leads//proposals) e avisa', () => {
    const open = vi.spyOn(window, 'open')
    const { result } = renderHook(() => useOpenProposalPdf(), { wrapper: wrapperFor(new QueryClient()) })
    act(() => result.current.open('a', ''))
    act(() => result.current.download('a', ''))
    expect(mocks.get).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalledTimes(2)
    expect(mocks.toastError).toHaveBeenCalledWith('Não foi possível abrir o PDF agora.')
  })
})
