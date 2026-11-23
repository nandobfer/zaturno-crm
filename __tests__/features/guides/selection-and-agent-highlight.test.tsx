/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ search: '', path: '/acme/dashboard' }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ usePathname: () => mocks.path, useSearchParams: () => new URLSearchParams(mocks.search) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }))
vi.mock('@/features/assistant/components/AssistantMark', () => ({ AssistantMark: () => null }))
vi.mock('@/features/assistant/hooks/useAssistantSessions', () => ({ useAssistantStatus: () => ({ data: { displayName: 'Agente Titania', available: true } }) }))

import { GuideSelectionMode } from '@/features/guides/components/selection/GuideSelectionMode'
import { AgentHighlight } from '@/features/guides/components/host/AgentHighlight'
import { AssistantUiProvider, useAssistantUi } from '@/features/assistant/components/AssistantUiProvider'
import { GUIDE_SELECTION_STORAGE_PREFIX } from '@/features/guides/constants'
import { listenSelectionResult, storeSelectionRequest } from '@/features/guides/utils/selection-bridge'

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 10, left: 20, width: 120, height: 32, right: 140, bottom: 42, x: 20, y: 10, toJSON: () => ({}) } as DOMRect)
  Element.prototype.scrollIntoView = vi.fn()
  window.close = vi.fn()
  window.localStorage.clear()
  mocks.path = '/acme/dashboard'
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('modo de seleção do editor (ZC-24)', () => {
  it('clique num elemento identificado vira escolha (sem disparar a ação dele), na ordem; Concluir devolve ao editor', async () => {
    storeSelectionRequest('n1', { rota: '/{empresa}/dashboard', passo: 'Filtros', alvos: [] })
    mocks.search = 'guia-selecao=n1'
    const received = vi.fn()
    const stop = listenSelectionResult('n1', received)
    const action = vi.fn()
    render(
      <>
        <button data-guide="dashboard.filtros" onClick={action}>Filtros</button>
        <div data-guide="dashboard.abas" onClick={action}>Abas</div>
        <button data-guide="empresa.aba.tema" onClick={action}>De outra tela</button>
        <GuideSelectionMode />
      </>,
    )
    const toolbar = await screen.findByRole('region', { name: 'Modo de seleção do guia' })
    fireEvent.click(screen.getByText('Abas'))
    fireEvent.click(screen.getByText('Filtros'))
    fireEvent.click(screen.getByText('De outra tela'))
    expect(action).not.toHaveBeenCalled()
    const chosen = within(within(toolbar).getByRole('list', { name: 'Elementos escolhidos' }))
    expect(chosen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['1Dashboard › barra de abas', '2Dashboard › filtros'])
    fireEvent.click(within(toolbar).getByRole('button', { name: /Concluir/ }))
    await waitFor(() => expect(received).toHaveBeenCalledWith(['dashboard.abas', 'dashboard.filtros']))
    stop()
    expect(window.close).toHaveBeenCalled()
  })

  it('sem o pedido do editor (URL sem nonce válido), não liga nada', () => {
    mocks.search = 'guia-selecao=inexistente'
    const action = vi.fn()
    render(
      <>
        <button data-guide="dashboard.filtros" onClick={action}>Filtros</button>
        <GuideSelectionMode />
      </>,
    )
    fireEvent.click(screen.getByText('Filtros'))
    expect(action).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('region', { name: 'Modo de seleção do guia' })).toBeNull()
    expect(window.localStorage.getItem(`${GUIDE_SELECTION_STORAGE_PREFIX}inexistente:resultado`)).toBeNull()
  })
})

function Trigger() {
  const ui = useAssistantUi()!
  return (
    <>
      <button onClick={() => ui.showAgentHighlight({ kind: 'highlight', alvos: ['dashboard.filtros'], legenda: 'É aqui que você filtra' })}>mostrar</button>
      <button onClick={() => ui.setChatOpen(true)}>abrir chat</button>
      <button onClick={() => ui.setChatOpen(false)}>fechar chat</button>
    </>
  )
}

function mountAgent() {
  return render(
    <AssistantUiProvider>
      <button data-guide="dashboard.filtros">Filtros</button>
      <div data-testid="assistant-panel" data-assistant-surface="">
        <textarea aria-label="Mensagem" />
      </div>
      <Trigger />
      <AgentHighlight />
    </AssistantUiProvider>,
  )
}

describe('realce do agente na tela (ZC-24)', () => {
  it('mostra a legenda com "Entendi"; some com "Entendi" e não expira sozinho', async () => {
    mountAgent()
    fireEvent.click(screen.getByText('mostrar'))
    const caption = await screen.findByTestId('agent-highlight-caption')
    expect(caption.textContent).toContain('É aqui que você filtra')
    expect(await screen.findByTestId('highlight-ring')).toBeTruthy()
    fireEvent.click(within(caption).getByRole('button', { name: 'Entendi' }))
    await waitFor(() => expect(screen.queryByTestId('agent-highlight-caption')).toBeNull())
  })

  it('some ao interagir com a tela e ao fechar o chat', async () => {
    mountAgent()
    fireEvent.click(screen.getByText('mostrar'))
    await screen.findByTestId('agent-highlight-caption')
    fireEvent.pointerDown(screen.getByText('Filtros'))
    await waitFor(() => expect(screen.queryByTestId('agent-highlight-caption')).toBeNull())
    fireEvent.click(screen.getByText('abrir chat'))
    fireEvent.click(screen.getByText('mostrar'))
    await screen.findByTestId('agent-highlight-caption')
    // Pelo próprio provider (sem clique na tela): fechar o chat desfaz o realce.
    const close = screen.getByText('fechar chat')
    close.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await waitFor(() => expect(screen.queryByTestId('agent-highlight-caption')).toBeNull())
  })

  it('regressão: Tab (para chegar ao "Entendi") e outras teclas de navegação não desfazem o realce', async () => {
    mountAgent()
    fireEvent.click(screen.getByText('mostrar'))
    await screen.findByTestId('agent-highlight-caption')
    fireEvent.keyDown(screen.getByText('Filtros'), { key: 'Tab' })
    fireEvent.keyDown(screen.getByText('Filtros'), { key: 'Shift' })
    fireEvent.keyDown(screen.getByText('Filtros'), { key: 'ArrowDown' })
    expect(screen.getByTestId('agent-highlight-caption')).toBeTruthy()
    fireEvent.keyDown(screen.getByText('Filtros'), { key: 'a' })
    await waitFor(() => expect(screen.queryByTestId('agent-highlight-caption')).toBeNull())
  })

  it('regressão: digitar ou clicar dentro do chat do assistente não desfaz o realce', async () => {
    mountAgent()
    fireEvent.click(screen.getByText('mostrar'))
    await screen.findByTestId('agent-highlight-caption')
    const composer = screen.getByLabelText('Mensagem')
    fireEvent.pointerDown(composer)
    fireEvent.keyDown(composer, { key: 'o' })
    fireEvent.keyDown(composer, { key: 'Enter' })
    expect(screen.getByTestId('agent-highlight-caption')).toBeTruthy()
  })

  it('some ao trocar de rota', async () => {
    const view = mountAgent()
    fireEvent.click(screen.getByText('mostrar'))
    await screen.findByTestId('agent-highlight-caption')
    mocks.path = '/acme/empresa'
    view.rerender(
      <AssistantUiProvider>
        <button data-guide="dashboard.filtros">Filtros</button>
        <Trigger />
        <AgentHighlight />
      </AssistantUiProvider>,
    )
    await waitFor(() => expect(screen.queryByTestId('agent-highlight-caption')).toBeNull())
  })
})
