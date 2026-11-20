/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const { idle, conversation, state } = vi.hoisted(() => ({
  state: { isLoading: false, isError: false },
  idle: () => ({ mutate: vi.fn(), isPending: false }),
  conversation: {
    id: 'conv1', clientId: 'c1', contactId: 'k1', nome: 'Ana', razaoSocial: 'Auto Center', celular: null,
    responsavelId: 'u1', responsavelNome: 'Ana Vendedora', optOut: false, janelaExpiraEm: new Date(Date.now() + 3_600_000).toISOString(),
    naoLidas: 0, naoIdentificado: false, bolsao: false, bolsaoMotivo: null, agente: null,
  },
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ userId: 'u1', can: () => true }) }))
vi.mock('@/features/conversations/hooks/useConversations', () => ({
  useConversation: () => ({ data: state.isLoading || state.isError ? undefined : conversation, ...state, refetch: vi.fn() }),
  useMarkConversationRead: () => idle(),
}))
vi.mock('@/features/conversations/hooks/useConversationRealtime', () => ({ useConversationRealtime: () => undefined }))
vi.mock('@/features/conversations/hooks/useConversationTimeline', () => ({
  useConversationTimeline: () => ({ items: [], isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, refetch: vi.fn(), fetchNextPage: vi.fn() }),
}))
vi.mock('@/features/conversations/hooks/useSendMessage', () => ({ inputFromMessage: () => null, useRetryMessage: idle, useSendMessage: idle }))
vi.mock('@/features/conversations/hooks/useSendAttachments', () => ({ useSendAttachments: () => ({ send: vi.fn(), retry: vi.fn() }) }))
vi.mock('@/features/conversations/hooks/useReactToMessage', () => ({ useReactToMessage: idle }))
vi.mock('@/features/conversations/hooks/useTakeConversation', () => ({ useManualOptOut: idle, useReleaseConversation: idle, useTakeConversation: idle }))
vi.mock('@/features/conversations/hooks/useAssignConversation', () => ({ useAssignConversation: idle }))
vi.mock('@/features/conversations/hooks/useCloseOnLostAccess', () => ({ useCloseOnLostAccess: () => false }))
vi.mock('@/features/sales-agent/components/conversation/AgentHeaderControls', () => ({ AgentHeaderControls: () => null }))
vi.mock('@/features/conversations/components/ConversationWorkspace', () => ({
  ConversationWorkspace: ({ children, canReply }: { children: React.ReactNode; canReply: boolean }) => (
    <div>
      {children}
      <textarea aria-label="Mensagem" disabled={!canReply} />
    </div>
  ),
}))
vi.mock('@/features/conversations/components/MessageTimeline', () => ({ MessageTimeline: () => null }))
vi.mock('@/features/conversations/components/MediaViewer', () => ({ MediaViewer: () => null }))
vi.mock('@/features/conversations/components/LinkContactDialog', () => ({ LinkContactDialog: () => null }))
vi.mock('@/features/conversations/components/AssignConversationDialog', () => ({ AssignConversationDialog: () => null }))
vi.mock('@/features/conversations/components/OptOutConfirmDialog', () => ({ OptOutConfirmDialog: () => null }))
vi.mock('@/features/conversations/components/CampaignRulesBanner', () => ({ CampaignRulesBanner: () => null }))
vi.mock('@/features/conversations/components/ClientSidePanel', () => ({
  ClientSidePanel: ({ open }: { open: boolean }) => <div data-testid="sheet" data-open={String(open)} />,
}))
vi.mock('@/features/conversations/components/client-panel/ClientPanelContent', () => ({
  ClientPanelContent: ({ renderHeader }: { renderHeader: (header: { title: string; description: string }) => React.ReactNode }) => (
    <>
      {renderHeader({ title: 'Auto Center', description: '12.345.678/0001-90' })}
      <section>Seções da ficha</section>
    </>
  ),
}))

import { ConversationView } from '@/features/conversations/components/ConversationView'
import { CHAT_HEADER_HEIGHT } from '@/features/conversations/components/chat-layout'

const panelSize = { width: 400, bounds: { min: 320, max: 700 }, onWidthChange: vi.fn(), onResetWidth: vi.fn() }

function renderView(props: { panelOpen: boolean; docked: boolean | null }) {
  const onPanelOpenChange = vi.fn()
  render(<ConversationView conversationId="conv1" onBack={vi.fn()} onSelect={vi.fn()} onPanelOpenChange={onPanelOpenChange} panelSize={panelSize} {...props} />)
  return { onPanelOpenChange }
}
const headerToggle = () => document.querySelector<HTMLButtonElement>('header button[aria-controls="painel-cliente"][aria-label$="painel do cliente"]')!

beforeEach(() => {
  vi.clearAllMocks()
  state.isLoading = false
  state.isError = false
})
afterEach(() => cleanup())

describe('aviso de conversa aberta para o InboxView (GO-DEV-900)', () => {
  const renderReady = () => {
    const onReadyChange = vi.fn()
    render(<ConversationView conversationId="conv1" onBack={vi.fn()} onSelect={vi.fn()} onPanelOpenChange={vi.fn()} panelSize={panelSize} panelOpen docked onReadyChange={onReadyChange} />)
    return onReadyChange
  }

  it('aberta: avisa pronta', () => {
    expect(renderReady()).toHaveBeenLastCalledWith('conv1', true)
  })

  it('em erro ou carregando: avisa não pronta (a lista não recolhe)', () => {
    state.isError = true
    expect(renderReady()).toHaveBeenLastCalledWith('conv1', false)
    expect(screen.getByText('Não foi possível abrir a conversa')).toBeTruthy()
    cleanup()
    state.isError = false
    state.isLoading = true
    expect(renderReady()).toHaveBeenLastCalledWith('conv1', false)
  })

  it('ao desmontar avisa não pronta', () => {
    const onReadyChange = renderReady()
    cleanup()
    expect(onReadyChange).toHaveBeenLastCalledWith('conv1', false)
  })
})

describe('painel do cliente na conversa (GO-DEV-900)', () => {
  it('em coluna: divisor arrastável com a largura e os limites recebidos', () => {
    renderView({ panelOpen: true, docked: true })
    const separator = screen.getByRole('separator', { name: 'Redimensionar painel do cliente' })
    expect(separator.getAttribute('aria-valuenow')).toBe('400')
    expect(separator.getAttribute('aria-valuemin')).toBe('320')
    expect(separator.getAttribute('aria-valuemax')).toBe('700')
    expect(separator.getAttribute('aria-controls')).toBe('painel-cliente')
  })

  it('cabeçalho da conversa e do painel com a mesma altura', () => {
    renderView({ panelOpen: true, docked: true })
    const headers = Array.from(document.querySelectorAll('header'))
    expect(headers).toHaveLength(2)
    headers.forEach((header) => expect(header.classList.contains(CHAT_HEADER_HEIGHT)).toBe(true))
  })

  it('no modal não há divisor', () => {
    renderView({ panelOpen: true, docked: false })
    expect(screen.queryByRole('separator')).toBeNull()
  })

  it('em coluna: o painel abre ao lado e o compositor continua habilitado', () => {
    renderView({ panelOpen: true, docked: true })
    const panel = document.getElementById('painel-cliente')!
    expect(panel.tagName).toBe('ASIDE')
    expect(panel.textContent).toContain('Auto Center')
    expect(panel.textContent).toContain('Seções da ficha')
    expect((screen.getByLabelText('Mensagem') as HTMLTextAreaElement).disabled).toBe(false)
    expect(screen.queryByTestId('sheet')).toBeNull()
    expect(headerToggle().getAttribute('aria-expanded')).toBe('true')
  })

  it('o X do painel fecha e devolve o foco ao botão do painel no cabeçalho', () => {
    const { onPanelOpenChange } = renderView({ panelOpen: true, docked: true })
    const close = document.querySelector<HTMLButtonElement>('#painel-cliente button[aria-label="Fechar painel do cliente"]')!
    fireEvent.click(close)
    expect(onPanelOpenChange).toHaveBeenCalledWith(false)
    expect(document.activeElement).toBe(headerToggle())
  })

  it('o botão do cabeçalho alterna: fecha com o painel aberto e abre com ele fechado', () => {
    const { onPanelOpenChange } = renderView({ panelOpen: true, docked: true })
    fireEvent.click(headerToggle())
    expect(onPanelOpenChange).toHaveBeenLastCalledWith(false)
    cleanup()
    const closed = renderView({ panelOpen: false, docked: true })
    expect(document.getElementById('painel-cliente')).toBeNull()
    expect(headerToggle().getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Abrir dados de Ana' }))
    expect(closed.onPanelOpenChange).toHaveBeenLastCalledWith(true)
  })

  it('com o painel já aberto em coluna, o nome do contato só leva o foco ao painel', () => {
    const { onPanelOpenChange } = renderView({ panelOpen: true, docked: true })
    fireEvent.click(screen.getByRole('button', { name: 'Abrir dados de Ana' }))
    expect(onPanelOpenChange).not.toHaveBeenCalled()
    expect(document.activeElement?.id).toBe('painel-cliente-titulo')
  })

  it('abaixo de 1024px o painel é o modal lateral', () => {
    renderView({ panelOpen: true, docked: false })
    expect(screen.getByTestId('sheet').getAttribute('data-open')).toBe('true')
    expect(document.getElementById('painel-cliente')).toBeNull()
  })

  it('largura desconhecida (hidratação): nem coluna nem modal', () => {
    renderView({ panelOpen: true, docked: null })
    expect(screen.queryByTestId('sheet')).toBeNull()
    expect(document.getElementById('painel-cliente')).toBeNull()
  })
})
