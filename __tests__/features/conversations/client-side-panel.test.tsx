/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

type Props = Record<string, unknown>
const mocks = vi.hoisted(() => ({
  client: null as unknown,
  quotes: null as Props | null,
  proposals: null as Props | null,
  realtime: vi.fn(),
  sourcePanels: vi.fn<(props: { clientId: string }) => React.ReactNode>(() => <section>Painéis da fonte</section>),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock('@/components/ui/sheet', () => ({
  Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  SheetContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SheetHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SheetTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  SheetDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
}))
vi.mock('@/features/clients/hooks/useClients', () => ({
  clientKeys: { detail: (slug: string, id: string) => ['clients', slug, 'detail', id] },
  useClient: (id: string | null) => ({ data: id ? mocks.client : undefined, isLoading: false, isError: false, refetch: vi.fn() }),
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/stock/hooks/useStock', () => ({ useStockAccess: () => ({ enabled: false }) }))
vi.mock('@/features/stock/components/StockLookupDialog', () => ({ StockLookupDialog: () => null }))
vi.mock('@/features/funnel/hooks/useLeadDocumentsRealtime', () => ({ useLeadDocumentsRealtime: mocks.realtime }))
vi.mock('@/features/clients/components/profile/StageSection', () => ({ StageSection: () => <section>Etapa no funil</section> }))
vi.mock('@/features/clients/components/profile/QuotesSection', () => ({
  QuotesSection: (props: Props) => {
    mocks.quotes = props
    return <section>Cotações</section>
  },
}))
vi.mock('@/features/proposals/components/ProposalsSection', () => ({
  ProposalsSection: (props: Props) => {
    mocks.proposals = props
    return <section>Propostas</section>
  },
}))
vi.mock('@/features/clients/components/profile/ContactsSection', () => ({ ContactsSection: () => <section>Contatos</section> }))
vi.mock('@/features/clients/components/profile/MemoriesSection', () => ({ MemoriesSection: () => <section>Memórias</section> }))
vi.mock('@/features/clients/components/profile/HistorySection', () => ({ HistorySection: () => <section>Histórico</section> }))
vi.mock('@/features/sales-agent/components/conversation/ContactMemoriesSection', () => ({ ContactMemoriesSection: ({ conversationId }: { conversationId: string }) => <div data-testid="contact-memories" data-conversation={conversationId} /> }))
vi.mock('@/features/sales-agent/components/memories/ClientAgentMemories', () => ({ ClientAgentMemories: ({ clientId }: { clientId: string }) => <div data-testid="client-agent-memories" data-client={clientId} /> }))
vi.mock('@/features/engramind/components/AgentMemoryUniverseCard', () => ({ AgentMemoryUniverseCard: () => <div data-testid="agent-memory-universe" /> }))
vi.mock('@/features/client-importance/components/ClientImportanceFacts', () => ({ ClientImportanceFacts: () => null }))
vi.mock('@/features/clients/components/PurchaseStatusBadge', () => ({ PurchaseStatusBadge: () => null }))
vi.mock('@/features/clients/components/PurchaseTags', () => ({ PurchaseTags: () => null }))
vi.mock('@/features/clients/components/source-panels/ClientSourcePanels', () => ({ ClientSourcePanels: (props: { clientId: string }) => mocks.sourcePanels(props) }))

import { ClientSidePanel } from '@/features/conversations/components/ClientSidePanel'
import { ClientDockedPanel } from '@/features/conversations/components/client-panel/ClientDockedPanel'

const lead = { id: 'l1', clientId: 'c1', etapa: 'venda_quente' }
const client = {
  id: 'c1', razaoSocial: 'Auto Center', documento: '12345678000190', nomeFantasia: null, filialNome: 'Maringá', cidade: 'Maringá', uf: 'PR',
  optOut: false, externo: null, situacaoCompra: { status: 'sem_compra' }, tags: [], importancia: null, ultimaCompraEm: null,
  lead, contatos: [], memorias: [], responsavelNome: 'Ana',
}

const queryClient = new QueryClient()
function renderPanel(props: Partial<React.ComponentProps<typeof ClientSidePanel>> = {}) {
  const onOpenChange = vi.fn()
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ClientSidePanel slug="orbita" clientId="c1" conversationId="conv1" contactId="contato1" open onOpenChange={onOpenChange} {...props} />
    </QueryClientProvider>,
  )
  return { ...view, onOpenChange }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.client = client
  mocks.quotes = null
  mocks.proposals = null
})
afterEach(() => cleanup())

describe('propostas no painel do cliente do Atendimento (issue #218)', () => {
  it('ordem do painel: Etapa no funil → Cotações → Propostas → Contatos', () => {
    renderPanel()
    const sections = Array.from(document.querySelectorAll('section')).map((node) => node.textContent)
    expect(sections.slice(0, 4)).toEqual(['Etapa no funil', 'Cotações', 'Propostas', 'Contatos'])
  })

  it('"Gerar proposta" da cotação abre o assistente com ela; fechar o assistente mantém o painel aberto', () => {
    const { onOpenChange } = renderPanel()
    expect(mocks.proposals!.wizardQuoteId).toBeUndefined()
    act(() => (mocks.quotes!.onPropose as (id: string) => void)('q1'))
    expect(mocks.proposals!.wizardQuoteId).toBe('q1')
    act(() => (mocks.proposals!.onCloseWizard as () => void)())
    expect(mocks.proposals!.wizardQuoteId).toBeUndefined()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByText('Propostas')).toBeTruthy()
  })

  it('"Nova proposta" abre o assistente sem cotação escolhida', () => {
    renderPanel()
    act(() => (mocks.proposals!.onOpenWizard as (id: string | null) => void)(null))
    expect(mocks.proposals!.wizardQuoteId).toBeNull()
  })

  it('memórias do agente (ZC-74): com cliente vinculado, a lista do cliente; sem vínculo, a lista do contato da conversa; nunca o universo', () => {
    renderPanel()
    expect(screen.getByTestId('client-agent-memories').getAttribute('data-client')).toBe('c1')
    expect(screen.queryByTestId('contact-memories')).toBeNull()
    expect(screen.queryByTestId('agent-memory-universe')).toBeNull()
    cleanup()
    renderPanel({ clientId: null })
    expect(screen.getByTestId('contact-memories').getAttribute('data-conversation')).toBe('conv1')
    expect(screen.queryByTestId('client-agent-memories')).toBeNull()
    expect(screen.queryByTestId('agent-memory-universe')).toBeNull()
  })

  it('o contato da conversa é o destinatário preferido e o tempo real é do lead aberto', () => {
    renderPanel()
    expect(mocks.proposals!.preferredContactId).toBe('contato1')
    expect(mocks.proposals!.lead).toEqual(lead)
    expect(mocks.realtime).toHaveBeenLastCalledWith('l1', 'c1')
  })

  it('trocar de cliente com o assistente aberto descarta o assistente', () => {
    const view = renderPanel()
    act(() => (mocks.quotes!.onPropose as (id: string) => void)('q1'))
    view.rerender(
      <QueryClientProvider client={queryClient}>
        <ClientSidePanel slug="orbita" clientId="c2" conversationId="conv2" contactId="contato2" open onOpenChange={vi.fn()} />
      </QueryClientProvider>,
    )
    expect(mocks.proposals!.wizardQuoteId).toBeUndefined()
  })

  it('painéis da fonte (crédito, compras e frota) no fim, depois de Histórico, no lugar dos cartões "Em desenvolvimento"', () => {
    renderPanel()
    const sections = Array.from(document.querySelectorAll('section')).map((node) => node.textContent)
    expect(sections.slice(-2)).toEqual(['Histórico', 'Painéis da fonte'])
    expect(mocks.sourcePanels.mock.lastCall?.[0].clientId).toBe('c1')
    expect(screen.queryByText('Em desenvolvimento')).toBeNull()
    expect(screen.queryByText('Crédito do cliente')).toBeNull()
    expect(screen.queryByText('Histórico de compras')).toBeNull()
  })

  it('contato não identificado: sem Cotações, Propostas nem painéis da fonte, e sem assinar tempo real', () => {
    renderPanel({ clientId: null })
    expect(mocks.sourcePanels).not.toHaveBeenCalled()
    expect(screen.queryByText('Propostas')).toBeNull()
    expect(screen.queryByText('Cotações')).toBeNull()
    expect(mocks.realtime).toHaveBeenLastCalledWith(null, null)
  })
})

describe('painel do cliente em coluna ao lado da conversa', () => {
  const size = { width: 450, bounds: { min: 320, max: 700 }, onWidthChange: vi.fn(), onResetWidth: vi.fn() }
  function renderDocked(open = true) {
    const onClose = vi.fn()
    const view = render(
      <QueryClientProvider client={queryClient}>
        <ClientDockedPanel slug="orbita" clientId="c1" conversationId="conv1" contactId="contato1" open={open} onClose={onClose} {...size} />
      </QueryClientProvider>,
    )
    return { ...view, onClose }
  }

  it('mesmas seções do modal, com o cliente no título e o contato da conversa nas propostas', () => {
    renderDocked()
    expect(screen.getByRole('heading', { name: 'Auto Center' })).toBeTruthy()
    const sections = Array.from(document.querySelectorAll('section')).map((node) => node.textContent)
    expect(sections.slice(0, 4)).toEqual(['Etapa no funil', 'Cotações', 'Propostas', 'Contatos'])
    expect(mocks.proposals!.preferredContactId).toBe('contato1')
    expect(mocks.realtime).toHaveBeenLastCalledWith('l1', 'c1')
  })

  it('aplica a largura recebida e o cabeçalho fica fora da área com rolagem', () => {
    renderDocked()
    const panel = document.getElementById('painel-cliente')!
    expect(panel.getAttribute('data-width')).toBe('450')
    const inner = panel.querySelector<HTMLElement>('div[style]')!
    expect(inner.style.width).toBe('450px')
    const header = panel.querySelector('header')!
    const scroll = panel.querySelector('.overflow-y-auto')!
    expect(scroll.contains(header)).toBe(false)
    expect(scroll.textContent).toContain('Etapa no funil')
  })

  it('o botão Fechar chama onClose', () => {
    const { onClose } = renderDocked()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar painel do cliente' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('fechado não renderiza nada nem assina o tempo real; fechar com o assistente aberto o descarta', () => {
    const view = renderDocked()
    act(() => (mocks.quotes!.onPropose as (id: string) => void)('q1'))
    expect(mocks.proposals!.wizardQuoteId).toBe('q1')
    mocks.realtime.mockClear()
    view.rerender(
      <QueryClientProvider client={queryClient}>
        <ClientDockedPanel slug="orbita" clientId="c1" conversationId="conv1" contactId="contato1" open={false} onClose={vi.fn()} {...size} />
      </QueryClientProvider>,
    )
    expect(document.getElementById('painel-cliente')).toBeNull()
    expect(mocks.realtime).not.toHaveBeenCalled()
    mocks.proposals = null
    view.rerender(
      <QueryClientProvider client={queryClient}>
        <ClientDockedPanel slug="orbita" clientId="c1" conversationId="conv1" contactId="contato1" open onClose={vi.fn()} {...size} />
      </QueryClientProvider>,
    )
    expect(mocks.proposals!.wizardQuoteId).toBeUndefined()
  })
})
