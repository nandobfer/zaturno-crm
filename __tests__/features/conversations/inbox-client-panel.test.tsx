/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

type ViewProps = {
  conversationId: string
  panelOpen: boolean
  docked: boolean | null
  onPanelOpenChange: (open: boolean) => void
  onSelect: (id: string) => void
  onBack: () => void
  panelSize: { width: number; bounds: { min: number; max: number }; onWidthChange: (width: number) => void; onResetWidth: () => void }
  onReadyChange?: (id: string, ready: boolean) => void
}
const mocks = vi.hoisted(() => ({ docked: true as boolean | null, area: 1200 as number | null, ready: true, view: null as ViewProps | null }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => mocks.docked }))
vi.mock('@/hooks/useElementWidth', () => ({ useElementWidth: () => mocks.area }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ escoposRestritos: [], can: () => true }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({
  useCompanyBranches: () => ({ data: [] }),
  useCompanyMembers: () => ({ data: [] }),
}))
vi.mock('@/features/conversations/hooks/useConversations', () => ({
  DEFAULT_CONVERSATION_FILTERS: { busca: '', filtro: 'todas', filial: [], responsavel: [], numero: [], agente: '', minhas: '' },
  useConversations: () => ({ data: { pages: [{ items: [] }] }, isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn() }),
}))
vi.mock('@/features/conversations/hooks/useConversationListRealtime', () => ({ useConversationListRealtime: () => undefined }))
vi.mock('@/features/conversations/hooks/useBolsaoCount', () => ({ useBolsaoCount: () => ({ data: { total: 0 } }) }))
vi.mock('@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions', () => ({ useWhatsAppNumberOptions: () => ({ data: [] }) }))
vi.mock('@/features/conversations/hooks/useConversationSelection', () => ({
  useConversationSelection: () => ({ active: true, selected: new Set(), ids: ['x'], toggle: vi.fn(), setActive: vi.fn(), exit: vi.fn(), clear: vi.fn(), selectAll: vi.fn(), loadingAll: false }),
}))
vi.mock('@/features/conversations/components/ConversationBulkBar', () => ({ ConversationBulkBar: () => <div data-testid="bulk-bar" /> }))
vi.mock('@/features/conversations/components/ConversationFilters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/conversations/components/ConversationFilters')>()),
  ConversationFilters: () => <div>Filtros</div>,
}))
vi.mock('@/features/conversations/components/ConversationList', () => ({ ConversationList: () => <ul>Lista de conversas</ul> }))
vi.mock('@/features/conversations/components/new-conversation/NewConversationButton', () => ({ NewConversationButton: () => null }))
vi.mock('@/features/conversations/components/ConversationView', () => ({
  ConversationView: (props: ViewProps) => {
    mocks.view = props
    const { conversationId, onReadyChange } = props
    // Como o componente real: avisa se a conversa abriu (fora do esqueleto e do erro).
    React.useEffect(() => onReadyChange?.(conversationId, mocks.ready), [conversationId, onReadyChange])
    return <div data-testid="conversation">{props.conversationId}</div>
  },
}))

import { InboxView } from '@/features/conversations/components/InboxView'

const aside = () => screen.getByRole('complementary', { hidden: true })
const search = () => new URLSearchParams(window.location.search)

function renderAt(query: string) {
  window.history.replaceState(null, '', `/acme/atendimento${query}`)
  return render(<InboxView />)
}

beforeEach(() => {
  mocks.docked = true
  mocks.area = 1200
  mocks.ready = true
  mocks.view = null
})
afterEach(() => cleanup())

describe('conversa carregando ou em erro com ?painel=cliente', () => {
  it('não recolhe a lista: a pessoa continua podendo trocar de conversa', () => {
    mocks.ready = false
    renderAt('?conversa=c1&painel=cliente')
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
    expect(aside().hasAttribute('inert')).toBe(false)
    expect(screen.getByTestId('bulk-bar')).toBeTruthy()
    expect(mocks.view).toMatchObject({ panelOpen: true, docked: true })
  })

  it('recolhe assim que a conversa abre e volta a mostrar a lista se ela deixar de estar aberta', () => {
    mocks.ready = false
    renderAt('?conversa=c1&painel=cliente')
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
    act(() => mocks.view!.onReadyChange!('c1', true))
    expect(aside().getAttribute('data-collapsed')).toBe('true')
    act(() => mocks.view!.onReadyChange!('c1', false))
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
  })

  it('aviso atrasado de outra conversa não recolhe a lista da conversa atual', () => {
    mocks.ready = false
    renderAt('?conversa=c1&painel=cliente')
    act(() => mocks.view!.onReadyChange!('c0', true))
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
  })
})

describe('largura arrastável do painel em coluna', () => {
  it('área menor que as duas mínimas (420 + 320): o painel abre como modal e a lista não recolhe', () => {
    mocks.area = 739
    renderAt('?conversa=c1&painel=cliente')
    expect(mocks.view!.docked).toBe(false)
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
  })

  it('área que comporta as mínimas: coluna, com a largura inicial e os limites da área', () => {
    mocks.area = 740
    renderAt('?conversa=c1&painel=cliente')
    expect(mocks.view!.docked).toBe(true)
    // Tela ≥1280px (mock): largura inicial 440, reajustada ao máximo de 740 − 420 = 320.
    expect(mocks.view!.panelSize).toMatchObject({ width: 320, bounds: { min: 320, max: 320 } })
  })

  it('largura da área ainda não medida: formato indefinido', () => {
    mocks.area = null
    renderAt('?conversa=c1&painel=cliente')
    expect(mocks.view!.docked).toBeNull()
  })

  it('a largura arrastada vale ao trocar de conversa e volta à inicial ao fechar e reabrir o painel', () => {
    renderAt('?conversa=c1&painel=cliente')
    expect(mocks.view!.panelSize.width).toBe(440)
    act(() => mocks.view!.panelSize.onWidthChange(600))
    expect(mocks.view!.panelSize.width).toBe(600)
    act(() => mocks.view!.onSelect('c2'))
    expect(mocks.view!.panelSize.width).toBe(600)
    act(() => mocks.view!.onPanelOpenChange(false))
    act(() => mocks.view!.onPanelOpenChange(true))
    expect(mocks.view!.panelSize.width).toBe(440)
  })

  it('largura acima do máximo é reajustada; o duplo clique (reset) volta à inicial', () => {
    renderAt('?conversa=c1&painel=cliente')
    act(() => mocks.view!.panelSize.onWidthChange(5000))
    expect(mocks.view!.panelSize.width).toBe(1200 - 420)
    act(() => mocks.view!.panelSize.onResetWidth())
    expect(mocks.view!.panelSize.width).toBe(440)
  })
})

describe('painel do cliente ao lado da conversa', () => {
  it('tela larga com ?painel=cliente: a lista recolhe, a barra de lote some e a conversa recebe o painel em coluna', () => {
    renderAt('?conversa=c1&painel=cliente')
    expect(aside().getAttribute('data-collapsed')).toBe('true')
    expect(aside().getAttribute('aria-hidden')).toBe('true')
    expect(aside().hasAttribute('inert')).toBe(true)
    expect(screen.queryByTestId('bulk-bar')).toBeNull()
    expect(mocks.view).toMatchObject({ conversationId: 'c1', panelOpen: true, docked: true })
  })

  it('fechar o painel tira o parâmetro da URL e restaura a lista e a barra de lote', () => {
    renderAt('?conversa=c1&painel=cliente')
    act(() => mocks.view!.onPanelOpenChange(false))
    expect(search().get('painel')).toBeNull()
    expect(search().get('conversa')).toBe('c1')
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
    expect(aside().hasAttribute('inert')).toBe(false)
    expect(screen.getByTestId('bulk-bar')).toBeTruthy()
    expect(mocks.view!.panelOpen).toBe(false)
  })

  it('abrir o painel grava ?painel=cliente e recolhe a lista', () => {
    renderAt('?conversa=c1')
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
    act(() => mocks.view!.onPanelOpenChange(true))
    expect(search().get('painel')).toBe('cliente')
    expect(aside().getAttribute('data-collapsed')).toBe('true')
  })

  it('abaixo de 1024px o painel é modal: a lista não recolhe', () => {
    mocks.docked = false
    renderAt('?conversa=c1&painel=cliente')
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
    expect(mocks.view).toMatchObject({ panelOpen: true, docked: false })
  })

  it('largura ainda desconhecida (hidratação) não recolhe a lista', () => {
    mocks.docked = null
    renderAt('?conversa=c1&painel=cliente')
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
    expect(mocks.view!.docked).toBeNull()
  })

  it('?painel=cliente sem conversa aberta é ignorado', () => {
    renderAt('?painel=cliente')
    expect(aside().hasAttribute('data-collapsed')).toBe(false)
    expect(screen.queryByTestId('conversation')).toBeNull()
    expect(screen.getByText('Selecione uma conversa')).toBeTruthy()
  })

  it('trocar de conversa mantém o painel aberto; voltar limpa conversa e painel', () => {
    renderAt('?conversa=c1&painel=cliente')
    act(() => mocks.view!.onSelect('c2'))
    expect(search().get('conversa')).toBe('c2')
    expect(search().get('painel')).toBe('cliente')
    act(() => mocks.view!.onBack())
    expect(search().get('conversa')).toBeNull()
    expect(search().get('painel')).toBeNull()
  })
})
