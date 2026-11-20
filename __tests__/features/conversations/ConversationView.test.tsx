/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ post: vi.fn(), toastError: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: vi.fn() } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/lib/api', () => ({
  api: { post: mocks.post, get: vi.fn(), patch: vi.fn() },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
  apiErrorCode: (error: { code?: string }) => error?.code ?? null,
}))

import { MessageTimeline } from '@/features/conversations/components/MessageTimeline'
import { conversationKeys } from '@/features/conversations/hooks/useConversations'
import { useSendMessage } from '@/features/conversations/hooks/useSendMessage'
import { dayLabel, flattenTimeline, type TimelineCache } from '@/features/conversations/utils/timeline'
import type { ConversationEventDto, MessageDto } from '@/features/conversations/types'

const NOW = new Date()
const at = (daysAgo: number, hour = 10) => {
  const date = new Date(NOW)
  date.setDate(date.getDate() - daysAgo)
  date.setHours(hour, 0, 0, 0)
  return date.toISOString()
}

const msg = (id: string, over: Partial<MessageDto> = {}): MessageDto => ({
  kind: 'message', id, direcao: 'entrada', autor: 'cliente', autorNome: null, tipo: 'text', conteudo: { texto: `Texto ${id}` },
  status: 'recebida', erro: null, botaoRespondidoId: null, em: at(0), ...over,
})
const evt = (id: string, tipo: ConversationEventDto['tipo'], em: string, over: Partial<ConversationEventDto> = {}): ConversationEventDto => ({
  kind: 'event', id, tipo, dados: {}, userNome: 'Ana', em, ...over,
})
const buttons = [{ id: 'sim', title: 'Sim' }, { id: 'nao', title: 'Não' }]

function renderTimeline(items: Array<MessageDto | ConversationEventDto>, optOut = false) {
  return render(<MessageTimeline items={items} optOut={optOut} canRetry onRetryMessage={vi.fn()} />)
}

beforeEach(() => vi.clearAllMocks())
afterEach(() => cleanup())

describe('linha do tempo do atendimento', () => {
  it('mostra balões de entrada e saída com divisores Hoje/Ontem/dd/mm/aaaa', () => {
    const old = at(10)
    const { container } = renderTimeline([
      msg('a', { em: old }),
      msg('b', { em: at(1), direcao: 'saida', autor: 'usuario', status: 'enviada' }),
      msg('c', { em: at(0) }),
    ])
    expect(screen.getByRole('separator', { name: 'Hoje' })).toBeTruthy()
    expect(screen.getByRole('separator', { name: 'Ontem' })).toBeTruthy()
    expect(screen.getByRole('separator', { name: dayLabel(old) })).toBeTruthy()
    expect(dayLabel(old)).toMatch(/^\d{2}\/\d{2}\/\d{4}$/)
    expect(container.querySelectorAll('[data-direction="in"]')).toHaveLength(2)
    const out = container.querySelector('[data-direction="out"]')!
    expect(out.textContent).toContain('Texto b')
    expect(out.querySelector('[aria-label="Enviada"]')).toBeTruthy()
  })

  it('status vindos do canal WhatsApp: entregue (dois checks) e lida (dois checks azuis)', () => {
    const out = { direcao: 'saida' as const, autor: 'usuario' as const }
    const { container } = renderTimeline([msg('d', { ...out, status: 'entregue' }), msg('l', { ...out, status: 'lida', em: at(0, 11) })])
    expect(container.querySelector('[data-message-id="d"] [aria-label="Entregue"]')).toBeTruthy()
    const read = container.querySelector('[data-message-id="l"] [aria-label="Lida"]')!
    expect(read.getAttribute('class')).toContain('text-wa-read')
    expect(container.querySelector('[aria-label="Enviada"]')).toBeNull()
  })

  it('renderiza eventos como pílulas centralizadas, nunca como balões', () => {
    const { container } = renderTimeline([
      msg('a', { em: at(0, 9) }),
      evt('e1', 'assumida', at(0, 10)),
      evt('e2', 'opt_out', at(0, 11), { dados: { motivo: 'descadastro' } }),
    ])
    expect(screen.getByText('Ana assumiu a conversa')).toBeTruthy()
    expect(container.querySelector('[data-event="opt_out"]')).toBeTruthy()
    expect(container.querySelectorAll('[data-direction]')).toHaveLength(1)
  })

  it('botões interativos ficam ativos só na última mensagem e fora de opt-out', () => {
    const items = [
      msg('m1', { em: at(0, 8), direcao: 'saida', autor: 'usuario', status: 'enviada', tipo: 'interactive_buttons', conteudo: { texto: 'Primeira', botoes: buttons } }),
      msg('m2', { em: at(0, 9), tipo: 'button_reply', conteudo: { texto: 'Sim' }, botaoRespondidoId: 'sim' }),
      msg('m3', { em: at(0, 10), direcao: 'saida', autor: 'usuario', status: 'enviada', tipo: 'interactive_buttons', conteudo: { texto: 'Última', botoes: buttons } }),
    ]
    const { container, unmount } = renderTimeline(items)
    const states = (id: string) => [...container.querySelectorAll(`[data-message-id="${id}"] li`)].map((li) => li.getAttribute('data-state'))
    expect(states('m1')).toEqual(['escolhido', 'inativo'])
    expect(states('m3')).toEqual(['ativo', 'ativo'])
    unmount()

    const optOut = renderTimeline(items, true)
    expect([...optOut.container.querySelectorAll('[data-message-id="m3"] li')].map((li) => li.getAttribute('data-state'))).toEqual(['inativo', 'inativo'])
  })

  it('resposta de quem não é o responsável: balão "Nome · Perfil" e a pílula de resposta (GO-DEV-752)', () => {
    const { container } = renderTimeline([
      evt('e1', 'resposta_outro', at(0, 9), { userNome: 'Fernanda Alves', dados: { perfilNome: 'Gerente' } }),
      msg('g', { em: at(0, 10), direcao: 'saida', autor: 'usuario', status: 'enviada', autorNome: 'Fernanda Alves', autorPerfil: 'Gerente' }),
      msg('v', { em: at(0, 11), direcao: 'entrada' }),
      msg('j', { em: at(0, 12), direcao: 'saida', autor: 'usuario', status: 'enviada', autorNome: 'João' }),
    ])
    expect(screen.getByText('Fernanda Alves (Gerente) respondeu nesta conversa')).toBeTruthy()
    expect(container.querySelector('[data-message-id="g"]')!.textContent).toContain('Fernanda Alves· Gerente')
    expect(container.querySelector('[data-message-id="j"] [data-autor-perfil]')).toBeNull()
  })

  it('mensagem com falha mostra "!" e Reenviar', () => {
    renderTimeline([msg('f', { direcao: 'saida', autor: 'usuario', status: 'falha', erro: { code: 'X', message: 'Canal indisponível', retryable: true } })])
    expect(screen.getByRole('img', { name: 'Falha no envio' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Reenviar/ })).toBeTruthy()
    expect(screen.getByText('Canal indisponível')).toBeTruthy()
  })
})

describe('envio otimista', () => {
  function setup() {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const key = conversationKeys.timeline('acme', 'c1')
    client.setQueryData<TimelineCache>(key, { pages: [{ items: [msg('a', { em: at(1, 8) })], hasMore: false }], pageParams: [undefined] })
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useSendMessage('c1'), { wrapper })
    const items = () => flattenTimeline(client.getQueryData<TimelineCache>(key)?.pages)
    return { result, items }
  }

  it('mostra o balão "enviando" na hora e o substitui pela mensagem do servidor, sem duplicar', async () => {
    let resolve: (value: unknown) => void = () => {}
    mocks.post.mockReturnValue(new Promise((r) => (resolve = r)))
    const { result, items } = setup()

    act(() => result.current.mutate({ input: { tipo: 'text', texto: 'Olá' } }))
    await waitFor(() => expect(items()).toHaveLength(2))
    const optimistic = items()[1] as MessageDto
    expect(optimistic.id.startsWith('temp-')).toBe(true)
    expect(optimistic.status).toBe('enviando')

    const { container } = render(<MessageTimeline items={items()} optOut={false} canRetry />)
    expect(container.querySelector('[data-status="enviando"] [aria-label="Enviando"]')).toBeTruthy()
    cleanup()

    const server = msg('srv1', { direcao: 'saida', autor: 'usuario', status: 'enviada', conteudo: { texto: 'Olá' } })
    await act(async () => resolve({ data: { success: true, data: server } }))
    await waitFor(() => expect(items().map((item) => item.id)).toEqual(['a', 'srv1']))
    expect((items()[1] as MessageDto).status).toBe('enviada')
  })

  it('em falha mantém o balão com status falha e mostra toast', async () => {
    mocks.post.mockRejectedValue(new Error('Canal WhatsApp indisponível'))
    const { result, items } = setup()
    act(() => result.current.mutate({ input: { tipo: 'text', texto: 'Olá' } }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Canal WhatsApp indisponível'))
    const failed = items()[1] as MessageDto
    expect(failed.status).toBe('falha')
    expect(failed.erro?.message).toBe('Canal WhatsApp indisponível')
  })
})
