/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

type ViewProps = { conversationId: string; onBack: () => void; onSelect: (id: string) => void }
const mocks = vi.hoisted(() => ({ split: false as boolean | null, view: null as ViewProps | null }))

vi.mock('framer-motion', () => framerMotionMock())
// Só a media query do ponto de quebra da tela muda por caso; o layout do painel do cliente fica "coluna".
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: (query: string) => (query === '(min-width: 768px)' ? mocks.split : true) }))
vi.mock('@/hooks/useElementWidth', () => ({ useElementWidth: () => 1200 }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ escoposRestritos: [], can: () => true }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyBranches: () => ({ data: [] }), useCompanyMembers: () => ({ data: [] }) }))
vi.mock('@/features/conversations/hooks/useConversations', () => ({
  DEFAULT_CONVERSATION_FILTERS: { busca: '', filtro: 'todas', filial: [], responsavel: [], numero: [], agente: '', minhas: '' },
  useConversations: () => ({ data: { pages: [{ items: [] }] }, isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn() }),
}))
vi.mock('@/features/conversations/hooks/useConversationListRealtime', () => ({ useConversationListRealtime: () => undefined }))
vi.mock('@/features/conversations/hooks/useBolsaoCount', () => ({ useBolsaoCount: () => ({ data: { total: 0 } }) }))
vi.mock('@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions', () => ({ useWhatsAppNumberOptions: () => ({ data: [] }) }))
vi.mock('@/features/conversations/hooks/useConversationSelection', () => ({
  useConversationSelection: () => ({ active: false, selected: new Set(), ids: [], toggle: vi.fn(), setActive: vi.fn(), exit: vi.fn(), clear: vi.fn(), selectAll: vi.fn(), loadingAll: false }),
}))
vi.mock('@/features/conversations/components/ConversationBulkBar', () => ({ ConversationBulkBar: () => null }))
vi.mock('@/features/conversations/components/ConversationFilters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/conversations/components/ConversationFilters')>()),
  ConversationFilters: () => null,
}))
vi.mock('@/features/conversations/components/ConversationList', () => ({
  ConversationList: ({ onSelect }: { onSelect: (id: string) => void }) => (
    <button type="button" onClick={() => onSelect('c1')}>
      Abrir c1
    </button>
  ),
}))
vi.mock('@/features/conversations/components/new-conversation/NewConversationButton', () => ({ NewConversationButton: () => null }))
vi.mock('@/features/conversations/components/ConversationView', () => ({
  ConversationView: (props: ViewProps) => {
    mocks.view = props
    return <div data-testid="conversation">{props.conversationId}</div>
  },
}))

import { InboxView } from '@/features/conversations/components/InboxView'
import { INBOX_CONVERSATION_ENTRY } from '@/features/conversations/hooks/useInboxHistory'

const conversa = () => new URLSearchParams(window.location.search).get('conversa')
const openFromList = () => fireEvent.click(screen.getByRole('button', { name: 'Abrir c1' }))
/** Voltar do aparelho: o navegador volta a entrada e entrega o `popstate`. */
const deviceBack = (search: string) =>
  act(() => {
    window.history.replaceState(null, '', `/acme/atendimento${search}`)
    window.dispatchEvent(new PopStateEvent('popstate'))
  })

function renderAt(query: string) {
  window.history.replaceState(null, '', `/acme/atendimento${query}`)
  return render(<InboxView />)
}

beforeEach(() => {
  mocks.split = false
  mocks.view = null
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('voltar do Atendimento no celular (ZC-59)', () => {
  it('abrir pela lista empilha uma entrada marcada; o voltar do aparelho volta para a lista com os filtros', () => {
    renderAt('?filtro=nao_lidas')
    const push = vi.spyOn(window.history, 'pushState')
    openFromList()
    expect(push).toHaveBeenCalledTimes(1)
    expect(window.history.state).toMatchObject({ [INBOX_CONVERSATION_ENTRY]: true })
    expect(conversa()).toBe('c1')
    expect(new URLSearchParams(window.location.search).get('filtro')).toBe('nao_lidas')
    expect(screen.getByTestId('conversation').textContent).toBe('c1')

    deviceBack('?filtro=nao_lidas')
    expect(screen.queryByTestId('conversation')).toBeNull()
  })

  it('o "Voltar" da tela, na entrada empilhada, desfaz a mesma entrada (history.back)', () => {
    renderAt('')
    openFromList()
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    act(() => mocks.view!.onBack())
    expect(back).toHaveBeenCalledTimes(1)
  })

  it('por link direto (?conversa=) não há entrada para desfazer: o "Voltar" fecha pela URL', () => {
    renderAt('?conversa=c9')
    const back = vi.spyOn(window.history, 'back')
    const push = vi.spyOn(window.history, 'pushState')
    act(() => mocks.view!.onBack())
    expect(back).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(conversa()).toBeNull()
    expect(screen.queryByTestId('conversation')).toBeNull()
  })

  it('trocar de conversa com uma aberta não empilha', () => {
    renderAt('')
    openFromList()
    const push = vi.spyOn(window.history, 'pushState')
    act(() => mocks.view!.onSelect('c2'))
    expect(push).not.toHaveBeenCalled()
    expect(conversa()).toBe('c2')
  })

  it('no computador (lista e conversa lado a lado) abrir continua sem entrada no histórico', () => {
    mocks.split = true
    renderAt('')
    const push = vi.spyOn(window.history, 'pushState')
    openFromList()
    expect(push).not.toHaveBeenCalled()
    expect(conversa()).toBe('c1')
  })
})
