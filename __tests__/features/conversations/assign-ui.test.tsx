/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider, type InfiniteData } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ post: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn(), toastInfo: vi.fn(), toastWarning: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/sales-agent/components/conversation/AgentHeaderControls', () => ({ AgentHeaderControls: () => null }))
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess, info: mocks.toastInfo, warning: mocks.toastWarning } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/lib/api', () => ({
  api: { post: mocks.post, get: vi.fn(), patch: vi.fn() },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
  apiErrorCode: (error: { code?: string }) => error?.code ?? null,
}))

import { ChatHeader } from '@/features/conversations/components/ChatHeader'
import { ConversationListItem } from '@/features/conversations/components/ConversationListItem'
import { eventLabel } from '@/features/conversations/components/EventPill'
import { useAssignConversation, useBulkAssignConversations } from '@/features/conversations/hooks/useAssignConversation'
import { assignmentToastText, parseAssignedPayload } from '@/features/conversations/hooks/useConversationAssignmentNotifications'
import { lostAccess } from '@/features/conversations/hooks/useCloseOnLostAccess'
import { conversationKeys, DEFAULT_CONVERSATION_FILTERS } from '@/features/conversations/hooks/useConversations'
import { applyOwnerToList, bulkAssignSummary, chunk, listKeepsOwner } from '@/features/conversations/utils/assignment-cache'
import type { BolsaoCountDto, ConversationAssignedPayload, ConversationDetailDto, ConversationListItemDto, ConversationListResponse } from '@/features/conversations/types'

const item = (over: Partial<ConversationListItemDto> = {}): ConversationListItemDto => ({
  id: 'c1', contactId: 'ct1', clientId: 'cl1', nome: 'Maria', razaoSocial: 'Agro Maria', celular: '5541999990000', previa: 'Oi', previaTipo: 'text',
  ultimaMensagemEm: new Date().toISOString(), naoLidas: 0, naoLidasDoResponsavel: false, responsavelId: null, responsavelNome: null, optOut: false, naoIdentificado: false,
  janelaExpiraEm: null, filas: [], bolsao: false, bolsaoMotivo: null, ...over,
})
const detail = (over: Partial<ConversationListItemDto> = {}) => ({ ...item(over), filialId: null, leadId: null, assumidaEm: null }) as ConversationDetailDto
const page = (items: ConversationListItemDto[]): InfiniteData<ConversationListResponse> => ({ pages: [{ items, nextCursor: null }], pageParams: [undefined] })

afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())

describe('pílulas de atribuição e transferência', () => {
  it('transferida: "de Ana para Bruno por Carlos"; atribuída: com "(do Bolsão)" quando for o caso', () => {
    expect(eventLabel({ tipo: 'transferida', dados: { deNome: 'Ana', paraNome: 'Bruno' }, userNome: 'Carlos' })).toBe('Conversa transferida de Ana para Bruno por Carlos')
    expect(eventLabel({ tipo: 'atribuida', dados: { responsavelNome: 'Bruno', doBolsao: false }, userNome: 'Carlos' })).toBe('Conversa atribuída a Bruno por Carlos')
    expect(eventLabel({ tipo: 'atribuida', dados: { responsavelNome: 'Bruno', doBolsao: true }, userNome: 'Carlos' })).toBe('Conversa atribuída a Bruno por Carlos (do Bolsão)')
  })
})

describe('cache otimista e resumo do lote', () => {
  it('a conversa sai do Bolsão e de listas filtradas por outro responsável; nas demais, troca o responsável', () => {
    expect(listKeepsOwner({ ...DEFAULT_CONVERSATION_FILTERS, filtro: 'bolsao' }, 'b')).toBe(false)
    expect(listKeepsOwner({ ...DEFAULT_CONVERSATION_FILTERS, responsavel: ['a'] }, 'b')).toBe(false)
    expect(listKeepsOwner({ ...DEFAULT_CONVERSATION_FILTERS, responsavel: ['b'] }, 'b')).toBe(true)
    const data = page([item({ bolsao: true, bolsaoMotivo: 'inativo' }), item({ id: 'c2' })])
    const updated = applyOwnerToList(data, DEFAULT_CONVERSATION_FILTERS, new Set(['c1']), { id: 'b', nome: 'Bruno' })!
    expect(updated.pages[0]!.items[0]).toMatchObject({ id: 'c1', responsavelId: 'b', responsavelNome: 'Bruno', bolsao: false, bolsaoMotivo: null })
    expect(updated.pages[0]!.items[1]).toMatchObject({ id: 'c2', responsavelId: null })
  })

  it('resumo: "8 transferidas, 2 ignoradas" com o motivo de cada ignorada', () => {
    const summary = bulkAssignSummary(
      {
        aplicadas: Array.from({ length: 8 }, (_, index) => ({ id: `t${index}`, acao: 'transferida' as const })),
        ignoradas: [{ id: 'x1', motivo: 'nao_elegivel' }, { id: 'x2', motivo: 'ja_responsavel' }],
      },
      new Map([['x1', 'Maria']]),
    )
    expect(summary.title).toBe('8 transferidas, 2 ignoradas')
    expect(summary.lines).toEqual(['Maria: vendedor não elegível', 'Conversa: já é o responsável'])
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })
})

describe('avisos de tempo real', () => {
  const event: ConversationAssignedPayload = {
    companyId: 'co', conversationId: 'c1', acao: 'transferida', deUserId: 'ana', deNome: 'Ana', paraUserId: 'bruno', paraNome: 'Bruno',
    porUserId: 'carlos', porNome: 'Carlos', contatoNome: 'Maria',
  }

  it('quem recebe e quem perde veem textos próprios; quem fez a ação não recebe toast', () => {
    expect(assignmentToastText(event, 'bruno')).toEqual({ kind: 'recebida', text: 'Carlos transferiu a conversa com Maria para você' })
    expect(assignmentToastText({ ...event, acao: 'atribuida', deUserId: null }, 'bruno')!.text).toBe('Carlos atribuiu a conversa com Maria para você')
    expect(assignmentToastText(event, 'ana')).toEqual({ kind: 'perdida', text: 'Carlos transferiu a conversa com Maria para Bruno' })
    expect(assignmentToastText({ ...event, porUserId: 'bruno' }, 'bruno')).toBeNull()
    expect(assignmentToastText(event, 'outro')).toBeNull()
  })

  it('payload inválido é ignorado', () => {
    expect(parseAssignedPayload({ conversationId: 'c1' })).toBeNull()
    expect(parseAssignedPayload({ ...event })).toMatchObject({ acao: 'transferida', paraUserId: 'bruno' })
  })

  it('conversa já mostrada que passa a dar 404 = perdeu o acesso (fecha com aviso)', () => {
    const notFound = { isAxiosError: true, response: { status: 404 } }
    expect(lostAccess({ id: 'c1' }, notFound)).toBe(true)
    expect(lostAccess(undefined, notFound)).toBe(false)
    expect(lostAccess({ id: 'c1' }, { isAxiosError: true, response: { status: 500 } })).toBe(false)
  })
})

describe('interface', () => {
  const header = (over: Partial<ConversationListItemDto>, canAssign: boolean, onAssign = vi.fn()) =>
    render(
      <ChatHeader slug="acme" conversation={detail(over)} currentUserId="me" canTake={false} canOptOut={false} canAssign={canAssign} pending={false}
        onTake={vi.fn()} onRelease={vi.fn()} onAssign={onAssign} onOpenPanel={vi.fn()} onOptOut={vi.fn()} onBack={vi.fn()} />,
    )

  it('cabeçalho: "Atribuir" sem responsável, "Transferir" com responsável, só com a permissão', () => {
    const onAssign = vi.fn()
    header({}, true, onAssign)
    fireEvent.click(screen.getByRole('button', { name: 'Atribuir' }))
    expect(onAssign).toHaveBeenCalled()
    cleanup()
    header({ responsavelId: 'ana', responsavelNome: 'Ana' }, true)
    expect(screen.getByRole('button', { name: 'Transferir' })).toBeTruthy()
    cleanup()
    header({}, false)
    expect(screen.queryByRole('button', { name: 'Atribuir' })).toBeNull()
  })

  it('modo "Selecionar": o clique marca a conversa em vez de abri-la', () => {
    const onSelect = vi.fn()
    const onToggle = vi.fn()
    render(<ConversationListItem conversation={item()} active={false} onSelect={onSelect} selection={{ checked: true, onToggle }} />)
    const row = screen.getByRole('checkbox', { name: 'Selecionar conversa com Maria' })
    expect(row.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(row)
    expect(onToggle).toHaveBeenCalledWith('c1')
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('mutações otimistas', () => {
  function setup() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    const bolsaoKey = conversationKeys.list('acme', { ...DEFAULT_CONVERSATION_FILTERS, filtro: 'bolsao' })
    const countKey = conversationKeys.bolsaoCount('acme', [])
    queryClient.setQueryData(bolsaoKey, page([item({ bolsao: true, bolsaoMotivo: 'inativo' }), item({ id: 'c2', bolsao: true, bolsaoMotivo: 'inativo' })]))
    queryClient.setQueryData<BolsaoCountDto>(countKey, { total: 2 })
    queryClient.setQueryData(conversationKeys.detail('acme', 'c1'), detail({ bolsao: true, bolsaoMotivo: 'inativo' }))
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    const ids = () => queryClient.getQueryData<InfiniteData<ConversationListResponse>>(bolsaoKey)!.pages[0]!.items.map((entry) => entry.id)
    const total = () => queryClient.getQueryData<BolsaoCountDto>(countKey)!.total
    const owner = () => queryClient.getQueryData<ConversationDetailDto>(conversationKeys.detail('acme', 'c1'))!.responsavelId
    return { queryClient, wrapper, ids, total, owner }
  }

  it('atribuir do Bolsão: sai da lista e o contador diminui na hora; sucesso avisa', async () => {
    let resolve!: () => void
    mocks.post.mockReturnValue(new Promise((done) => (resolve = () => done({ data: { success: true, data: { resultado: 'atribuida', responsavelId: 'b', responsavelNome: 'Bruno' } } }))))
    const { wrapper, ids, total, owner } = setup()
    const { result } = renderHook(() => useAssignConversation(), { wrapper })
    act(() => result.current.mutate({ conversationId: 'c1', responsavelId: 'b', responsavelNome: 'Bruno' }))
    await vi.waitFor(() => expect(ids()).toEqual(['c2']))
    expect(total()).toBe(1)
    expect(owner()).toBe('b')
    expect(mocks.post).toHaveBeenCalledWith('/acme/conversations/c1/assign', { responsavelId: 'b' })
    await act(async () => resolve())
    await vi.waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('Conversa atribuída a Bruno'))
  })

  it('falha (409): tudo volta ao estado anterior e o toast mostra o motivo', async () => {
    mocks.post.mockRejectedValue({ message: 'O responsável por esta conversa mudou para Ana', code: 'ALREADY_TAKEN' })
    const { wrapper, ids, total, owner } = setup()
    const { result } = renderHook(() => useAssignConversation(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ conversationId: 'c1', responsavelId: 'b', responsavelNome: 'Bruno' }).catch(() => undefined)
    })
    expect(ids()).toEqual(['c1', 'c2'])
    expect(total()).toBe(2)
    expect(owner()).toBeNull()
    expect(mocks.toastError).toHaveBeenCalledWith('O responsável por esta conversa mudou para Ana')
  })

  it('lote: envia em blocos de 25 e junta tudo num resumo; bloco que falha conta como ignorado', async () => {
    const ids = Array.from({ length: 30 }, (_, index) => `c${index}`)
    mocks.post
      .mockResolvedValueOnce({ data: { success: true, data: { aplicadas: ids.slice(0, 25).map((id) => ({ id, acao: 'transferida' })), ignoradas: [] } } })
      .mockRejectedValueOnce(new Error('rede'))
    const { wrapper } = setup()
    const { result } = renderHook(() => useBulkAssignConversations(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ conversationIds: ids, responsavelId: 'b', responsavelNome: 'Bruno' })
    })
    expect(mocks.post).toHaveBeenCalledTimes(2)
    expect(mocks.post.mock.calls[0]![1].conversationIds).toHaveLength(25)
    expect(mocks.post.mock.calls[1]![1].conversationIds).toHaveLength(5)
    expect(mocks.toastWarning).toHaveBeenCalledWith('25 transferidas, 5 ignoradas', expect.objectContaining({ description: expect.stringContaining('erro inesperado') }))
  })
})
