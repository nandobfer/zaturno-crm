/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AssistantSessionDto } from '@/features/assistant/types'

/**
 * ZC-55 (reaberta): com o chat aberto em duas abas do navegador, criar uma conversa (ou abrir pela lista uma que a
 * outra aba não conhecia) não pode fechar a aba nova e voltar para a anterior. As abas são compartilhadas pelo
 * `localStorage`; a outra aba, com a lista em cache velha, só fecha uma aba depois de buscar a lista de novo.
 */

const mocks = vi.hoisted(() => ({
  server: [] as AssistantSessionDto[],
  get: vi.fn(),
  post: vi.fn(),
  fetch: vi.fn(),
  del: vi.fn(),
}))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/inicio', useSearchParams: () => new URLSearchParams() }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/features/assistant/components/AssistantMark', () => ({ AssistantMark: () => null }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, post: mocks.post, patch: vi.fn(), delete: mocks.del }, apiErrorCode: () => null }))

import { ASSISTANT_TABS_STORAGE_KEY } from '@/features/assistant/constants'
import { AssistantPanel } from '@/features/assistant/components/AssistantPanel'

const session = (id: string, title = id): AssistantSessionDto => ({
  id,
  title,
  summary: '',
  titleSource: 'auto',
  status: 'idle',
  archived: false,
  messageCount: 0,
  lastMessageAt: '2026-11-26T10:00:00.000Z',
  createdAt: '2026-11-26T10:00:00.000Z',
  tipo: 'conversa',
  guia: null,
})

const stored = () => JSON.parse(window.localStorage.getItem(ASSISTANT_TABS_STORAGE_KEY) ?? 'null')
const encoder = new TextEncoder()

function streamOf(lines: unknown[]) {
  return new Response(new ReadableStream({ start(controller) {
    for (const line of lines) controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`))
    controller.close()
  } }), { status: 200 })
}

/** Uma "aba do navegador": painel com o próprio cache, já carregado com a lista que ela conhecia. */
function browserTab(cached: AssistantSessionDto[], testId: string, client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })) {
  client.setQueryData(['assistant', 'sessions'], cached)
  return (
    <div data-testid={testId}>
      <QueryClientProvider client={client}>
        <AssistantPanel displayName="Agente Titania" canConfigure={false} slug={null} unavailableReason={null} maximized={false} onClose={() => undefined} />
      </QueryClientProvider>
    </div>
  )
}

beforeEach(() => {
  window.localStorage.clear()
  mocks.server = [session('c1', 'Investigação de leads')]
  mocks.get.mockReset().mockImplementation(async (url: string) => {
    if (url === '/assistant/sessions') return { data: { data: [...mocks.server] } }
    if (url === '/assistant/status') return { data: { data: {} } }
    const id = url.split('/').pop()!
    const found = mocks.server.find((item) => item.id === id)
    return { data: { data: { session: found, messages: [] } } }
  })
  mocks.post.mockReset().mockImplementation(async (url: string) => {
    if (url !== '/assistant/sessions') throw new Error(`inesperado: ${url}`)
    const created = session('x', 'Nova conversa')
    mocks.server = [created, ...mocks.server]
    return { data: { data: created } }
  })
  mocks.fetch.mockReset().mockImplementation(async () => streamOf([{ type: 'turn-end', status: 'complete', errorCode: null }]))
  mocks.del.mockReset()
  vi.stubGlobal('fetch', mocks.fetch)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('abas do chat com o chat aberto em duas abas do navegador', () => {
  it('Nova conversa + Enter: a aba criada continua ativa e a mensagem é enviada nela', async () => {
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1'], active: 'c1' }))
    render(
      <>
        {browserTab([session('c1', 'Investigação de leads')], 'aba-a')}
        {browserTab([session('c1', 'Investigação de leads')], 'aba-b')}
      </>,
    )
    const a = within(screen.getByTestId('aba-a'))
    fireEvent.click(a.getByRole('button', { name: 'Nova conversa' }))
    const box = await a.findByRole('textbox', { name: 'Mensagem para o Agente Titania' })
    fireEvent.change(box, { target: { value: 'Oi' } })
    fireEvent.keyDown(box, { key: 'Enter' })

    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledWith('/api/assistant/sessions/x/messages', expect.objectContaining({ method: 'POST' })))
    await act(async () => undefined)
    expect(stored()).toEqual({ open: ['c1', 'x'], active: 'x' })
    // A outra aba confirmou com uma busca nova em vez de confiar na lista velha.
    expect(mocks.get.mock.calls.filter(([url]) => url === '/assistant/sessions').length).toBeGreaterThan(0)
    for (const tab of ['aba-a', 'aba-b']) {
      expect(within(screen.getByTestId(tab)).getByRole('tab', { name: /Nova conversa/ }).getAttribute('aria-selected')).toBe('true')
    }
  })

  it('abrir pela lista uma conversa que a outra aba não conhecia não volta para a anterior', async () => {
    mocks.server = [session('x', 'Nova conversa'), session('c1', 'Investigação de leads')]
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1'], active: 'c1' }))
    render(
      <>
        {browserTab([...mocks.server], 'aba-a')}
        {browserTab([session('c1', 'Investigação de leads')], 'aba-b')}
      </>,
    )
    const a = within(screen.getByTestId('aba-a'))
    fireEvent.click(a.getByRole('button', { name: 'Ver conversas' }))
    fireEvent.click(await a.findByText('Nova conversa', { selector: 'span' }))
    await act(async () => undefined)
    await waitFor(() => expect(stored()).toEqual({ open: ['c1', 'x'], active: 'x' }))
    await act(async () => undefined)
    expect(stored()).toEqual({ open: ['c1', 'x'], active: 'x' })
  })

  it('excluir pela lista a conversa aberta em aba: a aba sai e a conversa não volta, mesmo com a lista buscada durante o DELETE', async () => {
    mocks.server = [session('x', 'Nova conversa'), session('c1', 'Investigação de leads')]
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1', 'x'], active: 'x' }))
    let finishDelete: () => void = () => undefined
    mocks.del.mockImplementation(() => new Promise((done) => (finishDelete = () => {
      mocks.server = mocks.server.filter((item) => item.id !== 'x')
      done({ data: { data: { id: 'x' } } })
    })))
    render(browserTab([...mocks.server], 'aba-a'))
    const a = within(screen.getByTestId('aba-a'))
    fireEvent.click(a.getByRole('button', { name: 'Ver conversas' }))
    fireEvent.click((await a.findAllByRole('button', { name: 'Excluir' }))[0])
    const confirm = await screen.findByRole('alertdialog')
    fireEvent.click(within(confirm).getByRole('button', { name: 'Excluir' }))
    // DELETE em andamento: a lista buscada agora ainda traz a conversa.
    await act(async () => undefined)
    expect(mocks.del).toHaveBeenCalledWith('/assistant/sessions/x')
    await waitFor(() => expect(mocks.get.mock.calls.some(([url]) => url === '/assistant/sessions')).toBe(true))
    await act(async () => undefined)
    // Daqui em diante a lista não responde: a aba só pode sair pelo fechamento imediato no sucesso do DELETE,
    // nunca pela limpeza (que depende de uma busca nova).
    const pendingLists: Array<() => void> = []
    const answered = mocks.get.getMockImplementation()!
    mocks.get.mockImplementation((url: string) => (url === '/assistant/sessions' ? new Promise((done) => pendingLists.push(() => done(answered(url)))) : answered(url)))
    await act(async () => finishDelete())
    await act(async () => undefined)
    expect(stored()).toEqual({ open: ['c1'], active: 'c1' })
    // A lista volta do servidor (onSettled) sem a conversa excluída.
    await act(async () => pendingLists.splice(0).forEach((resolve) => resolve()))
    await waitFor(() => expect(a.queryByText('Nova conversa', { selector: 'span' })).toBeNull())
  })

  it('cancelar a lista em cache (renomear/arquivar/excluir) durante a verificação não fecha a aba nova com a lista velha', async () => {
    mocks.server = [session('x', 'Nova conversa'), session('c1', 'Investigação de leads')]
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1', 'x'], active: 'x' }))
    const pending: Array<() => void> = []
    mocks.get.mockImplementation((url: string) => {
      if (url === '/assistant/sessions') return new Promise((done) => pending.push(() => done({ data: { data: [...mocks.server] } })))
      if (url === '/assistant/status') return Promise.resolve({ data: { data: {} } })
      return Promise.resolve({ data: { data: { session: mocks.server.find((item) => url.endsWith(item.id)), messages: [] } } })
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(browserTab([session('c1', 'Investigação de leads')], 'aba-b', client))
    await waitFor(() => expect(pending.length).toBeGreaterThan(0))
    // Uma mutação otimista cancela as buscas da lista no meio da verificação.
    await act(async () => client.cancelQueries({ queryKey: ['assistant', 'sessions'] }))
    await act(async () => undefined)
    expect(stored()).toEqual({ open: ['c1', 'x'], active: 'x' })
    await act(async () => pending.splice(0).forEach((resolve) => resolve()))
    await act(async () => undefined)
    expect(stored()).toEqual({ open: ['c1', 'x'], active: 'x' })
  })
})
