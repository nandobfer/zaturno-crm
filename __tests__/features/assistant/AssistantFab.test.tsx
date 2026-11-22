/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const mocks = vi.hoisted(() => ({ status: { available: true, enabled: true, displayName: 'Agente Titania', canConfigure: false }, push: vi.fn() }))

vi.mock('framer-motion', async () => {
  const { framerMotionMock } = await import('../../helpers/framer-motion')
  const base = framerMotionMock()
  const strip = new Set(['dragMomentum', 'dragElastic', 'dragTransition', 'onDragEnd', 'whileHover', 'whileTap'])
  const cache: Record<string, React.FC<Record<string, unknown>>> = {}
  const passthrough = (tag: string) =>
    function Motion({ children, style, ...props }: Record<string, unknown> & { children?: React.ReactNode; style?: Record<string, unknown> }) {
      const Inner = (base.motion as Record<string, React.FC<Record<string, unknown>>>)[tag]!
      const domStyle = style ? Object.fromEntries(Object.entries(style).filter(([, value]) => typeof value !== 'object')) : undefined
      return <Inner {...Object.fromEntries(Object.entries(props).filter(([key]) => !strip.has(key)))} style={domStyle}>{children}</Inner>
    }
  return { ...base, motion: new Proxy({}, { get: (_, tag: string) => (cache[tag] ??= passthrough(tag)) }) }
})
vi.mock('next/navigation', () => ({ usePathname: () => '/inicio', useRouter: () => ({ push: mocks.push }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))
vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(async (url: string) => {
      if (url === '/assistant/status') return { data: { data: mocks.status } }
      if (url === '/assistant/sessions') return { data: { data: [] } }
      return new Promise(() => {})
    }),
    post: vi.fn(() => new Promise(() => {})),
  },
  apiErrorCode: () => null,
  apiErrorMessage: () => 'erro',
}))

import { AssistantFab } from '@/features/assistant/components/AssistantFab'
import { ASSISTANT_FAB_STORAGE_KEY } from '@/features/assistant/constants'

function renderFab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AssistantFab />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
  mocks.status = { available: true, enabled: true, displayName: 'Agente Titania', canConfigure: false }
})
afterEach(cleanup)

describe('FAB do Agente Assistente', () => {
  it('desligado e sem quem configure: não aparece', async () => {
    mocks.status = { ...mocks.status, available: false, enabled: false }
    renderFab()
    await act(async () => {})
    expect(screen.queryByTestId('assistant-fab')).toBeNull()
  })

  it('nasce no canto inferior direito, com nome acessível e o atalho', async () => {
    renderFab()
    const fab = await screen.findByTestId('assistant-fab')
    expect(fab.getAttribute('aria-label')).toBe('Abrir o Agente Titania')
    expect(fab.style.right).toBe('24px')
    expect(fab.style.bottom).toBe('24px')
    expect(fab.getAttribute('title')).toContain('Ctrl+Shift+A')
  })

  it('mover pelo teclado salva a posição neste navegador', async () => {
    renderFab()
    const fab = await screen.findByTestId('assistant-fab')
    fireEvent.keyDown(fab, { key: 'ArrowLeft' })
    fireEvent.keyDown(fab, { key: 'ArrowUp' })
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_FAB_STORAGE_KEY) ?? 'null')).toEqual({ right: 40, bottom: 40 })
    expect(fab.style.right).toBe('40px')
  })

  it('posição guardada é reaproveitada; inválida volta ao padrão', async () => {
    window.localStorage.setItem(ASSISTANT_FAB_STORAGE_KEY, JSON.stringify({ right: 200, bottom: 120 }))
    renderFab()
    expect((await screen.findByTestId('assistant-fab')).style.right).toBe('200px')
    cleanup()
    window.localStorage.setItem(ASSISTANT_FAB_STORAGE_KEY, 'lixo')
    renderFab()
    expect((await screen.findByTestId('assistant-fab')).style.right).toBe('24px')
  })

  it('clicar abre o chat com ver conversas, nova conversa, expandir e fechar; sem permissão, sem configuração', async () => {
    renderFab()
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    expect(await screen.findByTestId('assistant-panel')).toBeTruthy()
    for (const label of ['Ver conversas', 'Nova conversa', 'Expandir', 'Fechar']) expect(screen.getByRole('button', { name: label })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Configurar o Agente Titania' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Expandir' }))
    expect(screen.getByRole('button', { name: 'Recolher' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await act(async () => {})
    expect(screen.queryByTestId('assistant-panel')).toBeNull()
  })

  it('com integrations.ai.edit, o botão de configuração leva à aba do assistente', async () => {
    mocks.status = { ...mocks.status, canConfigure: true }
    renderFab()
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    fireEvent.click(await screen.findByRole('button', { name: 'Configurar o Agente Titania' }))
    expect(mocks.push).toHaveBeenCalledWith('/administracao/integracoes/ai?aba=assistente')
  })

  it('"Ver conversas" abre a lista (vazia com a ação de nova conversa)', async () => {
    renderFab()
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    fireEvent.click(await screen.findByRole('button', { name: 'Ver conversas' }))
    expect(await screen.findByText('Nenhuma conversa ainda')).toBeTruthy()
  })
})
