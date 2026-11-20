/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider, type InfiniteData } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ post: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ userId: 'u1', can: () => true }) }))
vi.mock('@/lib/api', () => ({
  api: { post: mocks.post, get: vi.fn(), patch: vi.fn() },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
  apiErrorCode: () => null,
}))

import { ConversationFilters } from '@/features/conversations/components/ConversationFilters'
import { ConversationList } from '@/features/conversations/components/ConversationList'
import { ConversationListItem } from '@/features/conversations/components/ConversationListItem'
import { eventLabel } from '@/features/conversations/components/EventPill'
import { conversationKeys, DEFAULT_CONVERSATION_FILTERS } from '@/features/conversations/hooks/useConversations'
import { useTakeConversation } from '@/features/conversations/hooks/useTakeConversation'
import type { BolsaoCountDto, ConversationDetailDto, ConversationListItemDto, ConversationListResponse } from '@/features/conversations/types'

const item = (over: Partial<ConversationListItemDto> = {}): ConversationListItemDto => ({
  id: 'c1', contactId: 'ct1', clientId: 'cl1', nome: 'Maria', razaoSocial: 'Agro Maria', celular: '5541999990000', previa: 'Oi', previaTipo: 'text',
  ultimaMensagemEm: new Date().toISOString(), naoLidas: 0, naoLidasDoResponsavel: false, responsavelId: null, responsavelNome: null, optOut: false, naoIdentificado: false,
  janelaExpiraEm: null, filas: [], bolsao: true, bolsaoMotivo: 'inativo', ...over,
})

afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())

describe('chip "Bolsão"', () => {
  const renderFilters = (bolsao: { visible: boolean; total: number | null }, onChange = vi.fn()) =>
    render(<ConversationFilters values={DEFAULT_CONVERSATION_FILTERS} onChange={onChange} branches={[]} members={[]} showScopeFilters={false} bolsao={bolsao} />)

  it('só aparece com a permissão e mostra o contador', () => {
    renderFilters({ visible: false, total: null })
    expect(screen.queryByRole('button', { name: /Bolsão/ })).toBeNull()
    cleanup()
    const onChange = vi.fn()
    renderFilters({ visible: true, total: 12 }, onChange)
    const chip = screen.getByRole('button', { name: /Bolsão/ })
    expect(chip.textContent).toBe('Bolsão12')
    fireEvent.click(chip)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ filtro: 'bolsao' }))
  })
})

describe('lista e item do Bolsão', () => {
  it('item mostra a marca do Bolsão com a situação do cliente', () => {
    render(<ConversationListItem conversation={item()} active={false} onSelect={vi.fn()} />)
    expect(document.querySelector('[data-bolsao]')?.textContent).toContain('Bolsão · Inativo')
    expect(screen.queryByText('Sem responsável')).toBeNull()
  })

  it('estado vazio próprio do Bolsão', () => {
    render(<ConversationList items={[]} activeId={null} onSelect={vi.fn()} isLoading={false} isError={false} onRetry={vi.fn()} hasMore={false} loadingMore={false} onLoadMore={vi.fn()} filtered bolsao />)
    expect(screen.getByText('Nenhuma conversa no Bolsão')).toBeTruthy()
  })

  it('pílulas da atribuição automática e da ida ao Bolsão', () => {
    expect(eventLabel({ tipo: 'atribuida_auto', dados: { responsavelNome: 'Ana', motivo: 'carteira' }, userNome: null })).toBe('Atribuída automaticamente a Ana (vendedor da carteira)')
    expect(eventLabel({ tipo: 'bolsao', dados: { motivo: 'sem_vendedor' }, userNome: null })).toBe('Enviada ao Bolsão · Sem vendedor')
    expect(eventLabel({ tipo: 'assumida', dados: { doBolsao: true }, userNome: 'Bruno' })).toBe('Bruno assumiu a conversa do Bolsão')
  })
})

describe('assumir do Bolsão (resposta otimista)', () => {
  function setup() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    const listKey = conversationKeys.list('acme', { ...DEFAULT_CONVERSATION_FILTERS, filtro: 'bolsao' })
    const countKey = conversationKeys.bolsaoCount('acme', [])
    queryClient.setQueryData<InfiniteData<ConversationListResponse>>(listKey, { pages: [{ items: [item(), item({ id: 'c2' })], nextCursor: null }], pageParams: [undefined] })
    queryClient.setQueryData<BolsaoCountDto>(countKey, { total: 2 })
    queryClient.setQueryData<ConversationDetailDto>(conversationKeys.detail('acme', 'c1'), { ...item(), filialId: null, leadId: null, assumidaEm: null } as ConversationDetailDto)
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useTakeConversation(), { wrapper })
    const ids = () => queryClient.getQueryData<InfiniteData<ConversationListResponse>>(listKey)!.pages[0]!.items.map((entry) => entry.id)
    const total = () => queryClient.getQueryData<BolsaoCountDto>(countKey)!.total
    return { result, ids, total }
  }

  it('tira a conversa do Bolsão e decrementa o contador na hora', async () => {
    let resolve: () => void = () => {}
    mocks.post.mockReturnValue(new Promise<void>((done) => (resolve = done)))
    const { result, ids, total } = setup()
    act(() => result.current.mutate({ conversationId: 'c1' }))
    await waitFor(() => expect(ids()).toEqual(['c2']))
    expect(total()).toBe(1)
    await act(async () => resolve())
  })

  it('409: desfaz a remoção (a conversa volta) e avisa quem assumiu', async () => {
    mocks.post.mockRejectedValue({ message: 'Esta conversa já foi assumida por Bruno' })
    const { result, ids, total } = setup()
    await act(async () => {
      await result.current.mutateAsync({ conversationId: 'c1' }).catch(() => undefined)
    })
    expect(ids()).toEqual(['c1', 'c2'])
    expect(total()).toBe(2)
    expect(mocks.toastError).toHaveBeenCalledWith('Esta conversa já foi assumida por Bruno')
  })
})
