/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

type Handlers = Record<string, (payload: Record<string, unknown>) => void>
type ToastOptions = { action?: { label: string; onClick: () => void } }
const mocks = vi.hoisted(() => ({ push: vi.fn(), handlers: [] as Handlers[], toasts: [] as ToastOptions[] }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { _id: 'u1', empresas: [{ id: 'co1', slug: 'acme' }] } }) }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: (handlers: Handlers) => void mocks.handlers.push(handlers) }))
vi.mock('sonner', () => {
  const toast = Object.assign(vi.fn(), { info: vi.fn((_text: string, options: ToastOptions) => void mocks.toasts.push(options)) })
  return { toast }
})

import { useConversationAssignmentNotifications } from '@/features/conversations/hooks/useConversationAssignmentNotifications'
import { INBOX_CONVERSATION_ENTRY, useInboxHistory } from '@/features/conversations/hooks/useInboxHistory'
import { useAgentHandoffNotifications } from '@/features/sales-agent/hooks/useAgentHandoffNotifications'
import { AGENT_HANDOFF_EVENT, AGENT_QUOTE_EVENT } from '@/features/sales-agent/constants'
import { CONVERSATION_ASSIGNED_EVENT } from '@/features/conversations/types'

/** O Atendimento montado (lista no celular), com o hook real do voltar. */
function Inbox() {
  useInboxHistory({ activeId: null, select: vi.fn(), close: vi.fn() })
  return null
}
function Notifications() {
  useConversationAssignmentNotifications()
  useAgentHandoffNotifications()
  return null
}

const conversa = () => new URLSearchParams(window.location.search).get('conversa')
/** Dispara o evento do canal pessoal em todos os hooks que o ouvem e toca na ação do aviso. */
function openFromToast(event: string, payload: Record<string, unknown>) {
  mocks.toasts.length = 0
  act(() => {
    for (const handlers of mocks.handlers) handlers[event]?.(payload)
  })
  expect(mocks.toasts).toHaveLength(1)
  act(() => mocks.toasts[0]!.action!.onClick())
}

beforeEach(() => {
  mocks.push.mockReset()
  mocks.handlers.length = 0
  // Celular: abaixo do ponto de quebra do Atendimento (lista OU conversa).
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList,
  )
  window.history.replaceState(null, '', '/acme/atendimento?filtro=nao_lidas')
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Inbox />
      <Notifications />
    </QueryClientProvider>,
  )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const expectMarkedOpen = (push: ReturnType<typeof vi.spyOn>, id: string) => {
  expect(mocks.push).not.toHaveBeenCalled()
  expect(push).toHaveBeenCalledTimes(1)
  expect(window.history.state).toMatchObject({ [INBOX_CONVERSATION_ENTRY]: true })
  expect(conversa()).toBe(id)
}

describe('avisos que abrem a conversa com o Atendimento aberto no celular (ZC-59)', () => {
  it('"Abrir" do aviso de atribuição abre pela entrada marcada, sem router.push', () => {
    const push = vi.spyOn(window.history, 'pushState')
    openFromToast(CONVERSATION_ASSIGNED_EVENT, { companyId: 'co1', conversationId: 'v1', acao: 'atribuida', paraUserId: 'u1', porUserId: 'u2', porNome: 'Bruno', contatoNome: 'Ana' })
    expectMarkedOpen(push, 'v1')
  })

  it('"Abrir conversa" do aviso de passagem do agente abre pela entrada marcada, sem router.push', () => {
    const push = vi.spyOn(window.history, 'pushState')
    openFromToast(AGENT_HANDOFF_EVENT, { companyId: 'co1', conversationId: 'v2', contatoNome: 'Ana' })
    expectMarkedOpen(push, 'v2')
  })

  it('"Abrir conversa" do aviso de cotação enviada pelo agente abre pela entrada marcada, sem router.push', () => {
    const push = vi.spyOn(window.history, 'pushState')
    openFromToast(AGENT_QUOTE_EVENT, { companyId: 'co1', conversationId: 'v3', contatoNome: 'Ana', codigo: 'COT-1' })
    expectMarkedOpen(push, 'v3')
  })
})
