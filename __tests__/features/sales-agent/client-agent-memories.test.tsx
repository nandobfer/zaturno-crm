/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

/**
 * "Memórias do agente" na ficha (ZC-74): lista com título e prévia, clique abre/fecha o texto completo, some enquanto
 * carrega e sem ativas, arquivar/restaurar otimistas (com reversão e toast) pela permissão do contato e tempo real
 * restrito ao cliente da ficha.
 */

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  delete: vi.fn(),
  post: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  permissions: new Set<string>(),
  handlers: {} as Record<string, (payload: Record<string, unknown>) => void>,
  channels: undefined as string[] | undefined,
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }))
vi.mock('@/lib/api', () => ({
  api: { get: mocks.get, delete: mocks.delete, post: mocks.post },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
}))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.permissions.has(key) }) }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({
  useCompanyRealtime: (handlers: Record<string, (payload: Record<string, unknown>) => void>, channels?: string[]) => {
    mocks.handlers = handlers
    mocks.channels = channels
  },
}))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { empresas: [{ id: 'cccccccccccccccccccccccc', slug: 'acme' }] } }) }))
vi.mock('@/components/zaturno/tooltip', () => ({ Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('@/components/motion/AnimatedNumber', () => ({ AnimatedNumber: ({ value }: { value: number }) => <>{value}</> }))

import { ClientAgentMemories } from '@/features/sales-agent/components/memories/ClientAgentMemories'
import { ContactMemoriesSection } from '@/features/sales-agent/components/conversation/ContactMemoriesSection'

const CONVERSATION = 'eeeeeeeeeeeeeeeeeeeeeeee'

const CLIENT = 'dddddddddddddddddddddddd'
const memory = (id: string, resumo: string, texto: string, contato?: string) => ({ id, resumo, texto, origem: 'agente', autor: 'Agente Atendente', criadaEm: '2026-11-01T00:00:00.000Z', atualizadaEm: '2026-11-01T00:00:00.000Z', ...(contato ? { contato } : {}) })
const LONG = 'Prefere pneus Michelin para a frota inteira e compra a cada trimestre, sempre com entrega em Pato Branco.'

let ativas: unknown[] = []
let arquivadas: unknown[] = []

const ok = (data: unknown) => ({ data: { success: true, data } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.permissions = new Set()
  mocks.handlers = {}
  mocks.channels = undefined
  ativas = [memory('m_1', 'Prefere Michelin', LONG, 'Helena'), memory('m_2', 'Hilux 2020', 'Hilux 2020 para trabalho')]
  arquivadas = [memory('m_9', 'Entrega aos sábados', 'Recebe entregas aos sábados')]
  mocks.get.mockImplementation(async (_url: string, config?: { params?: { arquivadas?: number } }) => ok(config?.params?.arquivadas ? arquivadas : ativas))
  mocks.delete.mockResolvedValue(ok({ id: 'm_1' }))
  mocks.post.mockResolvedValue(ok({ id: 'm_9' }))
})
afterEach(cleanup)

function renderList(ui: React.ReactElement = <ClientAgentMemories clientId={CLIENT} />) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
  return { queryClient, invalidate }
}

const items = () => screen.queryAllByTestId('agent-memory-item')

describe('Memórias do agente na ficha (lista, ZC-74)', () => {
  it('lista título, contato e prévia; clique abre o texto completo e outro clique fecha', async () => {
    renderList()
    await waitFor(() => expect(items()).toHaveLength(2))
    expect(screen.queryByTestId('agent-memory-universe')).toBeNull()
    expect(screen.getByTestId('agent-memory-count').textContent).toContain('2 ativas')
    expect(screen.getByText('Helena')).toBeTruthy()
    const toggle = screen.getByRole('button', { name: /Prefere Michelin/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(items()[0]!.querySelector('[data-testid="agent-memory-preview"]')!.className).toContain('line-clamp-2')
    expect(items()[0]!.querySelector('[data-testid="agent-memory-full"]')).toBeNull()

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const full = items()[0]!.querySelector('[data-testid="agent-memory-full"]')!
    expect(full.textContent).toBe(LONG)
    expect(full.parentElement!.id).toBe(toggle.getAttribute('aria-controls'))

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(items()[0]!.querySelector('[data-testid="agent-memory-full"]')).toBeNull()
  })

  it('some enquanto carrega e quando não há memória ativa', async () => {
    mocks.get.mockImplementation(() => new Promise(() => {}))
    renderList()
    await waitFor(() => expect(mocks.get).toHaveBeenCalled())
    expect(screen.queryByTestId('agent-memory-list')).toBeNull()
    cleanup()
    ativas = []
    mocks.get.mockImplementation(async (_url: string, config?: { params?: { arquivadas?: number } }) => ok(config?.params?.arquivadas ? arquivadas : ativas))
    const { queryClient } = renderList()
    await waitFor(() => expect(queryClient.getQueryData(['agent-contact-memories', 'acme', 'cliente', CLIENT, 'ativas'])).toEqual([]))
    expect(screen.queryByTestId('agent-memory-list')).toBeNull()
  })

  it('erro ao carregar: aviso com "Tentar novamente"', async () => {
    mocks.get.mockRejectedValueOnce(new Error('fora do ar'))
    renderList()
    const retry = await screen.findByRole('button', { name: 'Tentar novamente' })
    fireEvent.click(retry)
    await waitFor(() => expect(items()).toHaveLength(2))
  })

  it('sem "conversations.contact_memories": só leitura (sem arquivar nem restaurar)', async () => {
    renderList()
    await waitFor(() => expect(items()).toHaveLength(2))
    await screen.findByText('Arquivadas recentemente (1)')
    expect(screen.queryByRole('button', { name: 'Arquivar memória' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Restaurar/ })).toBeNull()
  })

  it('arquivar tira o item na hora, oferece "Desfazer" e o move para as arquivadas', async () => {
    mocks.permissions = new Set(['conversations.contact_memories'])
    let finish: (value: unknown) => void = () => {}
    mocks.delete.mockImplementation(() => new Promise((done) => (finish = done)))
    renderList()
    await waitFor(() => expect(items()).toHaveLength(2))
    fireEvent.click(screen.getAllByRole('button', { name: 'Arquivar memória' })[0]!)
    await waitFor(() => expect(items()).toHaveLength(1))
    expect(screen.getByText('Arquivadas recentemente (2)')).toBeTruthy()
    expect(mocks.delete).toHaveBeenCalledWith('/acme/clients/dddddddddddddddddddddddd/contact-memories/m_1')
    await act(async () => finish(ok({ id: 'm_1' })))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('Memória arquivada', expect.objectContaining({ action: expect.objectContaining({ label: 'Desfazer' }) })))
    const undo = mocks.toastSuccess.mock.calls[0]![1].action.onClick as () => void
    await act(async () => undo())
    expect(mocks.post).toHaveBeenCalledWith('/acme/clients/dddddddddddddddddddddddd/contact-memories/m_1/restore')
  })

  it('arquivar que falha: o item volta e aparece o toast de erro', async () => {
    mocks.permissions = new Set(['conversations.contact_memories'])
    mocks.delete.mockRejectedValue(new Error('Engramind indisponível no momento.'))
    renderList()
    await waitFor(() => expect(items()).toHaveLength(2))
    fireEvent.click(screen.getAllByRole('button', { name: 'Arquivar memória' })[0]!)
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Engramind indisponível no momento.'))
    expect(items()).toHaveLength(2)
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
  })

  it('restaurar uma arquivada a devolve à lista na hora', async () => {
    mocks.permissions = new Set(['conversations.contact_memories'])
    mocks.post.mockImplementation(() => new Promise(() => {}))
    renderList()
    await screen.findByText('Arquivadas recentemente (1)')
    fireEvent.click(screen.getByRole('button', { name: /Restaurar/ }))
    await waitFor(() => expect(items()).toHaveLength(3))
    expect(mocks.post).toHaveBeenCalledWith('/acme/clients/dddddddddddddddddddddddd/contact-memories/m_9/restore')
  })

  it('mais de 50 ativas (vários contatos): virtualiza e monta só parte dos itens; até 50, todos', async () => {
    // O happy-dom não tem layout: a área que rola mede 448 px (28rem) e cada item, 76 px.
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'agent-memory-virtual' ? 448 : 76
    })
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(320)
    ativas = Array.from({ length: 60 }, (_, index) => memory(`m_${index}`, `Memória ${index}`, `Texto da memória ${index}`))
    renderList()
    await screen.findByTestId('agent-memory-virtual')
    expect(screen.getByTestId('agent-memory-count').textContent).toContain('60 ativas')
    expect(items().length).toBeGreaterThan(0)
    expect(items().length).toBeLessThan(60)
    cleanup()
    ativas = ativas.slice(0, 50)
    renderList()
    await waitFor(() => expect(items()).toHaveLength(50))
    expect(screen.queryByTestId('agent-memory-virtual')).toBeNull()
    height.mockRestore()
    width.mockRestore()
  })

  it('tempo real: relê só quando o aviso é do mesmo cliente', async () => {
    const { invalidate } = renderList()
    await waitFor(() => expect(items()).toHaveLength(2))
    invalidate.mockClear()
    act(() => mocks.handlers['client-contact-memories-updated']!({ clientId: 'ffffffffffffffffffffffff' }))
    expect(invalidate).not.toHaveBeenCalled()
    act(() => mocks.handlers['client-contact-memories-updated']!({ clientId: CLIENT }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['agent-contact-memories', 'acme', 'cliente', CLIENT] })
    expect(mocks.channels).toBeUndefined()
  })
})

describe('Memórias do agente no painel do Atendimento sem cliente vinculado (lista, ZC-74)', () => {
  it('lista as memórias do contato da conversa, sem o universo; clique abre e fecha o texto', async () => {
    renderList(<ContactMemoriesSection conversationId={CONVERSATION} />)
    await waitFor(() => expect(items()).toHaveLength(2))
    expect(screen.queryByTestId('agent-memory-universe')).toBeNull()
    expect(mocks.get).toHaveBeenCalledWith(`/acme/conversations/${CONVERSATION}/contact-memories`, { params: undefined })
    expect(mocks.get).toHaveBeenCalledWith(`/acme/conversations/${CONVERSATION}/contact-memories`, { params: { arquivadas: 1 } })
    const toggle = screen.getByRole('button', { name: /Prefere Michelin/ })
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(items()[0]!.querySelector('[data-testid="agent-memory-full"]')!.textContent).toBe(LONG)
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
  })

  it('arquivar e restaurar usam o caminho da conversa', async () => {
    mocks.permissions = new Set(['conversations.contact_memories'])
    renderList(<ContactMemoriesSection conversationId={CONVERSATION} />)
    await waitFor(() => expect(items()).toHaveLength(2))
    fireEvent.click(screen.getAllByRole('button', { name: 'Arquivar memória' })[0]!)
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith(`/acme/conversations/${CONVERSATION}/contact-memories/m_1`))
    fireEvent.click(screen.getAllByRole('button', { name: /Restaurar/ })[0]!)
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^/acme/conversations/${CONVERSATION}/contact-memories/m_\\d/restore$`))))
  })

  it('some sem memória ativa', async () => {
    ativas = []
    const { queryClient } = renderList(<ContactMemoriesSection conversationId={CONVERSATION} />)
    await waitFor(() => expect(queryClient.getQueryData(['agent-contact-memories', 'acme', 'conversa', CONVERSATION, 'ativas'])).toEqual([]))
    expect(screen.queryByTestId('agent-memory-list')).toBeNull()
  })

  it('tempo real: assina o canal privado da conversa e relê a lista dela', async () => {
    const { invalidate } = renderList(<ContactMemoriesSection conversationId={CONVERSATION} />)
    await waitFor(() => expect(items()).toHaveLength(2))
    expect(mocks.channels).toHaveLength(1)
    expect(mocks.channels![0]).toContain(CONVERSATION)
    expect(mocks.handlers['client-contact-memories-updated']).toBeUndefined()
    invalidate.mockClear()
    act(() => mocks.handlers['contact-memories-updated']!({ conversationId: CONVERSATION }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['agent-contact-memories', 'acme', 'conversa', CONVERSATION] })
  })
})
