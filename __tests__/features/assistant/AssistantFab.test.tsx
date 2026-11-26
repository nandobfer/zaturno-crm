/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const mocks = vi.hoisted(() => ({ status: { available: true, enabled: true, displayName: 'Agente Titania', fabColor: 'black' as 'black' | 'primary', canConfigure: false }, push: vi.fn(), reduceMotion: true, sessions: [] as unknown[] }))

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
  return { ...base, useReducedMotion: () => mocks.reduceMotion, motion: new Proxy({}, { get: (_, tag: string) => (cache[tag] ??= passthrough(tag)) }) }
})
vi.mock('next/navigation', () => ({ usePathname: () => '/inicio', useRouter: () => ({ push: mocks.push }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))
vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(async (url: string) => {
      if (url === '/assistant/status') return { data: { data: mocks.status } }
      if (url === '/assistant/sessions') return { data: { data: mocks.sessions } }
      const detail = /^\/assistant\/sessions\/([^/]+)$/.exec(url)
      const found = detail && (mocks.sessions as { id: string }[]).find((session) => session.id === detail[1])
      if (found) return { data: { data: { session: found, messages: [] } } }
      return new Promise(() => {})
    }),
    post: vi.fn(() => new Promise(() => {})),
  },
  apiErrorCode: () => null,
  apiErrorMessage: () => 'erro',
}))

import { AssistantFab } from '@/features/assistant/components/AssistantFab'
import { AssistantUiProvider, useAssistantUi } from '@/features/assistant/components/AssistantUiProvider'
import { ASSISTANT_FAB_STORAGE_KEY } from '@/features/assistant/constants'
import { PlatformBrandProvider } from '@/features/platform-theme/components/PlatformBrandProvider'
import { DEFAULT_PLATFORM_BRAND_URLS, type PlatformBrandUrls } from '@/lib/platform-theme/assets'

/** Estado compartilhado do chat (o mesmo que o guia de primeiros passos lê para se fechar). */
function UiProbe() {
  const ui = useAssistantUi()!
  return (
    <>
      <span data-testid="ui-chat">{ui.chatOpen ? 'aberto' : 'fechado'}</span>
      <span data-testid="ui-guide-request">{ui.guideRequest ? `${ui.guideRequest.guideId}|${ui.guideRequest.rota}` : ''}</span>
    </>
  )
}

function renderFab(brand?: PlatformBrandUrls, withUi = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const fab = (
    <QueryClientProvider client={client}>
      {withUi ? (
        <AssistantUiProvider>
          <AssistantFab />
          <UiProbe />
        </AssistantUiProvider>
      ) : (
        <AssistantFab />
      )}
    </QueryClientProvider>
  )
  return render(brand ? <PlatformBrandProvider urls={brand}>{fab}</PlatformBrandProvider> : fab)
}

beforeEach(() => {
  window.localStorage.clear()
  mocks.status = { available: true, enabled: true, displayName: 'Agente Titania', fabColor: 'black', canConfigure: false }
  mocks.reduceMotion = true
  mocks.sessions = []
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
    expect(fab.style.getPropertyValue('--fab-right')).toBe('24px')
    expect(fab.style.getPropertyValue('--fab-bottom')).toBe('24px')
    // App instalado (ZC-49): o CSS nunca deixa o botão sob o notch ou a barra de gestos.
    expect(fab.className).toContain('right-[max(var(--fab-right),calc(env(safe-area-inset-right,0px)+16px))]')
    expect(fab.className).toContain('bottom-[max(var(--fab-bottom),calc(env(safe-area-inset-bottom,0px)+16px))]')
    expect(fab.getAttribute('title')).toContain('Ctrl+Shift+A')
  })

  it('mostra o Ícone transparente da plataforma (de fábrica, sem envio no Tema), não o robô genérico', async () => {
    renderFab()
    const fab = await screen.findByTestId('assistant-fab')
    const img = fab.querySelector('img')!
    expect(img.getAttribute('src')).toBe(DEFAULT_PLATFORM_BRAND_URLS.iconeTransparente)
    expect(img.getAttribute('src')).toContain('/brand/zaturno-icone-transparente.webp')
    expect(fab.querySelector('.lucide-bot')).toBeNull()
    // Decorativa: o nome acessível continua o do botão.
    expect(screen.getByTestId('assistant-mark').getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByRole('button', { name: 'Abrir o Agente Titania' })).toBe(fab)
    expect(fab.getAttribute('aria-haspopup')).toBe('dialog')
    expect(fab.getAttribute('aria-expanded')).toBe('false')
  })

  it('fundo preto (padrão configurado), sem o gradiente da cor primária', async () => {
    renderFab()
    const fab = await screen.findByTestId('assistant-fab')
    expect(fab.getAttribute('data-color')).toBe('black')
    expect(fab.classList.contains('bg-black')).toBe(true)
    expect(fab.className).not.toContain('from-primary')
    expect(screen.getByTestId('assistant-fab-disc').classList.contains('bg-black')).toBe(true)
  })

  it('com a cor primária escolhida na integração, volta ao gradiente da marca', async () => {
    mocks.status = { ...mocks.status, fabColor: 'primary' }
    renderFab()
    const fab = await screen.findByTestId('assistant-fab')
    expect(fab.getAttribute('data-color')).toBe('primary')
    expect(fab.classList.contains('from-primary')).toBe(true)
    expect(fab.classList.contains('bg-black')).toBe(false)
    expect(screen.getByTestId('assistant-fab-disc').classList.contains('from-primary')).toBe(true)
  })

  it('cabeçalho e chat vazio mostram a marca do Zaturno, não o robô; o disco do chat vazio segue a cor do FAB', async () => {
    renderFab()
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    const panel = await screen.findByTestId('assistant-panel')
    expect(panel.querySelector('.lucide-bot')).toBeNull()
    const header = panel.querySelector('header')!
    expect(header.querySelector('[data-testid="assistant-mark"]')).not.toBeNull()
    const disc = await screen.findByTestId('assistant-empty-disc')
    expect(disc.getAttribute('data-color')).toBe('black')
    expect(disc.querySelector('[data-testid="assistant-mark"] img')!.getAttribute('src')).toBe(DEFAULT_PLATFORM_BRAND_URLS.iconeTransparente)
    // Decorativa no cabeçalho: os botões mantêm os nomes acessíveis.
    expect(header.querySelector('[data-testid="assistant-mark"]')!.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeTruthy()
  })

  it('com ícone enviado em Integrações › Tema, usa a URL do Tema', async () => {
    renderFab({ ...DEFAULT_PLATFORM_BRAND_URLS, iconeTransparente: '/api/platform-theme/assets/iconeTransparente?v=7' })
    const fab = await screen.findByTestId('assistant-fab')
    expect(fab.querySelector('img')!.getAttribute('src')).toBe('/api/platform-theme/assets/iconeTransparente?v=7')
  })

  it('animação: halo em repouso com movimento normal; sem halo com movimento reduzido', async () => {
    mocks.reduceMotion = false
    renderFab()
    await screen.findByTestId('assistant-fab')
    expect(screen.getByTestId('assistant-fab-halo').getAttribute('aria-hidden')).toBe('true')
    cleanup()
    mocks.reduceMotion = true
    renderFab()
    await screen.findByTestId('assistant-fab')
    expect(screen.queryByTestId('assistant-fab-halo')).toBeNull()
    expect(screen.getByTestId('assistant-mark')).toBeTruthy()
  })

  it('mover pelo teclado salva a posição neste navegador', async () => {
    renderFab()
    const fab = await screen.findByTestId('assistant-fab')
    fireEvent.keyDown(fab, { key: 'ArrowLeft' })
    fireEvent.keyDown(fab, { key: 'ArrowUp' })
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_FAB_STORAGE_KEY) ?? 'null')).toEqual({ right: 40, bottom: 40 })
    expect(fab.style.getPropertyValue('--fab-right')).toBe('40px')
  })

  it('posição guardada é reaproveitada; inválida volta ao padrão', async () => {
    window.localStorage.setItem(ASSISTANT_FAB_STORAGE_KEY, JSON.stringify({ right: 200, bottom: 120 }))
    renderFab()
    expect((await screen.findByTestId('assistant-fab')).style.getPropertyValue('--fab-right')).toBe('200px')
    cleanup()
    window.localStorage.setItem(ASSISTANT_FAB_STORAGE_KEY, 'lixo')
    renderFab()
    expect((await screen.findByTestId('assistant-fab')).style.getPropertyValue('--fab-right')).toBe('24px')
  })

  it('clicar abre o chat com ver conversas, nova conversa, expandir e fechar; sem permissão, sem configuração', async () => {
    renderFab()
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    expect(await screen.findByTestId('assistant-panel')).toBeTruthy()
    for (const label of ['Ver conversas', 'Nova conversa', 'Expandir', 'Fechar']) expect(screen.getByRole('button', { name: label })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Configurar o Agente Titania' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Expandir' }))
    expect(screen.getByTestId('assistant-panel').getAttribute('data-maximized')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Recolher' }))
    expect(screen.getByRole('button', { name: 'Expandir' })).toBeTruthy()
    expect(screen.getByTestId('assistant-panel').hasAttribute('data-maximized')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await act(async () => {})
    expect(screen.queryByTestId('assistant-panel')).toBeNull()
  })

  it('com integrations.ai.edit, o botão de configuração leva à aba do assistente', async () => {
    mocks.status = { ...mocks.status, canConfigure: true }
    renderFab()
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    fireEvent.click(await screen.findByRole('button', { name: 'Configurar o Agente Titania' }))
    expect(mocks.push).toHaveBeenCalledWith('/administracao/integracoes/ai/assistente/geral')
  })

  it('"Ver conversas" abre a lista (vazia com a ação de nova conversa)', async () => {
    renderFab()
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    fireEvent.click(await screen.findByRole('button', { name: 'Ver conversas' }))
    expect(await screen.findByText('Nenhuma conversa ainda')).toBeTruthy()
  })
})

const guideSession = {
  id: 's-guia',
  title: 'Conhecendo o dashboard',
  summary: '',
  titleSource: 'manual',
  status: 'idle',
  archived: false,
  messageCount: 0,
  lastMessageAt: '2026-11-22T10:00:00.000Z',
  createdAt: '2026-11-22T10:00:00.000Z',
  tipo: 'guia',
  guia: { id: 'g1', rota: '/{empresa}/dashboard' },
}

describe('FAB, guia de primeiros passos e abas (ZC-24)', () => {
  it('o clique no botão e o atalho abrem o chat pelo estado compartilhado (o guia aberto se fecha com ele)', async () => {
    renderFab(undefined, true)
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    expect(screen.getByTestId('ui-chat').textContent).toBe('aberto')
    fireEvent.keyDown(window, { key: 'a', ctrlKey: true, shiftKey: true })
    expect(screen.getByTestId('ui-chat').textContent).toBe('fechado')
    fireEvent.keyDown(window, { key: 'A', ctrlKey: true, shiftKey: true })
    expect(screen.getByTestId('ui-chat').textContent).toBe('aberto')
  })

  it('a sessão do guia aparece como aba, com ícone de guia, faixa "Mostrar o guia na tela" e estado vazio próprio', async () => {
    mocks.sessions = [guideSession]
    window.localStorage.setItem('zaturno:assistant-tabs:v1', JSON.stringify({ open: ['s-guia'], active: 's-guia' }))
    renderFab(undefined, true)
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    const panel = await screen.findByTestId('assistant-panel')
    const tab = await within(panel).findByRole('tab', { name: 'Guia: Conhecendo o dashboard' })
    expect(tab.getAttribute('aria-selected')).toBe('true')
    expect((await within(panel).findByTestId('assistant-guide-empty')).textContent).toContain('Este é o guia «Conhecendo o dashboard»')
    fireEvent.click(within(within(panel).getByTestId('assistant-guide-banner')).getByRole('button', { name: 'Mostrar o guia na tela' }))
    expect(screen.getByTestId('ui-guide-request').textContent).toBe('g1|/{empresa}/dashboard')
    expect(screen.getByTestId('ui-chat').textContent).toBe('fechado')
  })

  it('a aba da sessão que não está na lista atualizada (guia arquivado, conversa excluída) sai das abas', async () => {
    window.localStorage.setItem('zaturno:assistant-tabs:v1', JSON.stringify({ open: ['s-guia'], active: 's-guia' }))
    renderFab(undefined, true)
    fireEvent.click(await screen.findByTestId('assistant-fab'))
    await screen.findByTestId('assistant-panel')
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('zaturno:assistant-tabs:v1')!)).toEqual({ open: [], active: null }))
  })
})
