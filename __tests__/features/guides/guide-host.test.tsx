/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'
import { makeApiMock } from '../../helpers/hooks'

const mocks = vi.hoisted(() => ({ api: null as unknown as ReturnType<typeof import('../../helpers/hooks').makeApiMock>, path: '/acme/dashboard', push: vi.fn(), current: null as unknown }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ usePathname: () => mocks.path, useRouter: () => ({ push: mocks.push }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/api', () => ({ get api() { return mocks.api }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true, canAny: () => true }) }))
// Espera curta pelo elemento encurtada, para o aviso de elemento ausente sair logo.
vi.mock('@/features/guides/constants', async (importOriginal) => ({ ...(await importOriginal<object>()), GUIDE_TARGET_WAIT_MS: 30 }))
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }))
vi.mock('@/features/assistant/components/AssistantMark', () => ({ AssistantMark: () => <span data-testid="assistant-mark" /> }))
vi.mock('@/features/assistant/components/chat/AssistantChat', () => ({
  AssistantChat: (props: { sessionId: string; initialText?: string; guide?: { passo: number; tituloPasso: string } | null }) => (
    <div data-testid="guide-chat">{`${props.sessionId}|${props.initialText}|passo ${props.guide?.passo}: ${props.guide?.tituloPasso}`}</div>
  ),
}))

import { AssistantUiProvider } from '@/features/assistant/components/AssistantUiProvider'
import { GuideHost } from '@/features/guides/components/host/GuideHost'

const GUIDE = {
  id: 'g1',
  rota: '/{empresa}/dashboard',
  versao: 2,
  conteudo: {
    titulo: 'Conhecendo o dashboard',
    passos: [
      { id: 'p1', titulo: 'Oi, eu sou {{agente}}!', texto: 'Aqui ficam os filtros.', alvos: ['dashboard.filtros'], pularSemAlvo: false, acoes: [] },
      { id: 'p2', titulo: 'Time', texto: 'A aba do time.', alvos: ['dashboard.aba.time'], pularSemAlvo: true, acoes: [] },
      { id: 'p3', titulo: 'Agora, a sua empresa', texto: 'Vamos lá?', alvos: [], pularSemAlvo: false, acoes: [{ rotulo: 'Ir para o cadastro da empresa', destino: '/{empresa}/empresa', complemento: '' }] },
    ],
  },
}

/** Guia com um passo cujo elemento da tela não existe (sem "pular"); a versão separa a deduplicação por teste. */
const withMissingStep = (versao: number) => ({
  ...GUIDE,
  versao,
  conteudo: {
    ...GUIDE.conteudo,
    passos: [GUIDE.conteudo.passos[0]!, { id: 'p4', titulo: 'Gráficos', texto: 'Os gráficos.', alvos: ['dashboard.painel'], pularSemAlvo: false, acoes: [] }, GUIDE.conteudo.passos[1]!, GUIDE.conteudo.passos[2]!],
  },
})

const ok = (data: unknown) => ({ data: { success: true, data } })

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const outside = vi.fn()
  const tree = () => (
    <QueryClientProvider client={client}>
      <AssistantUiProvider>
        {mocks.path === '/acme/dashboard' && <button data-guide="dashboard.filtros">Filtros</button>}
        <button onClick={outside}>Botão da tela</button>
        <GuideHost />
      </AssistantUiProvider>
    </QueryClientProvider>
  )
  const view = render(tree())
  /** Navega (o `usePathname` simulado lê `mocks.path`) e redesenha a mesma árvore. */
  const navigate = (path: string) => {
    mocks.path = path
    view.rerender(tree())
  }
  return { outside, navigate }
}

const missingReports = () => mocks.api.post.mock.calls.filter(([url]) => String(url).endsWith('/alvos-ausentes'))

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 10, left: 20, width: 120, height: 32, right: 140, bottom: 42, x: 20, y: 10, toJSON: () => ({}) } as DOMRect)
  Element.prototype.scrollIntoView = vi.fn()
  mocks.path = '/acme/dashboard'
  mocks.push.mockReset()
  mocks.current = { guia: GUIDE, exibirAgora: true }
  mocks.api = makeApiMock()
  mocks.api.get.mockImplementation(async (url: string) => {
    if (url === '/assistant/status') return { data: { data: { displayName: 'Agente Titania', available: true } } }
    if (url === '/guides/atual') return ok(mocks.path === '/acme/dashboard' ? mocks.current : { guia: null, exibirAgora: false })
    throw new Error(`GET inesperado ${url}`)
  })
  mocks.api.post.mockImplementation(async (url: string) => (url.endsWith('/aberto') ? ok({ sessaoId: 'sess-guia' }) : ok({ registrados: 0 })))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('guia de primeiros passos na tela (ZC-24)', () => {
  it('primeira visita: abre sozinho com o nome do agente; passo marcado "pular" sem elemento sai do progresso', async () => {
    mount()
    const panel = await screen.findByTestId('guide-panel')
    expect(within(panel).getByTestId('guide-agent-name').textContent).toBe('Agente Titania')
    expect(within(panel).getByTestId('guide-step-title').textContent).toBe('Oi, eu sou Agente Titania!')
    expect(within(panel).getByTestId('guide-progress').textContent).toBe('1 de 2')
    await waitFor(() => expect(mocks.api.post).toHaveBeenCalledWith('/guides/g1/aberto', { versao: 2, slug: 'acme' }))
    fireEvent.click(within(panel).getByRole('button', { name: /Avançar/ }))
    expect(within(panel).getByTestId('guide-step-title').textContent).toBe('Agora, a sua empresa')
    expect(within(panel).getByTestId('guide-progress').textContent).toBe('2 de 2')
    expect(within(panel).getByRole('button', { name: /Concluir/ })).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: /Voltar/ }))
    expect(within(panel).getByTestId('guide-progress').textContent).toBe('1 de 2')
  })

  it('clique fora não fecha (a tela continua funcionando); Esc fecha', async () => {
    const { outside } = mount()
    await screen.findByTestId('guide-panel')
    fireEvent.pointerDown(document.body)
    fireEvent.click(screen.getByText('Botão da tela'))
    expect(outside).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('guide-panel')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('guide-panel')).toBeNull())
  })

  it('botão de ação navega para a tela da mesma empresa sem fechar o guia', async () => {
    mount()
    const panel = await screen.findByTestId('guide-panel')
    fireEvent.click(within(panel).getByRole('button', { name: /Avançar/ }))
    fireEvent.click(within(panel).getByRole('button', { name: 'Ir para o cadastro da empresa' }))
    expect(mocks.push).toHaveBeenCalledWith('/acme/empresa')
    expect(screen.getByTestId('guide-panel')).toBeTruthy()
  })

  it('a pergunta do rodapé vai para a sessão do guia, com o passo à vista, num chat dentro do painel', async () => {
    mount()
    const panel = await screen.findByTestId('guide-panel')
    const input = await within(panel).findByLabelText('Mensagem para Agente Titania')
    fireEvent.change(input, { target: { value: 'O que é o período?' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Enviar' }))
    expect(within(panel).getByTestId('guide-chat').textContent).toBe('sess-guia|O que é o período?|passo 1: Oi, eu sou Agente Titania!')
    fireEvent.click(within(panel).getByRole('button', { name: 'Voltar ao guia' }))
    expect(within(panel).getByTestId('guide-progress').textContent).toBe('1 de 2')
  })

  it('quem já viu (sem reexibir) não recebe o guia sozinho', async () => {
    mocks.current = { guia: GUIDE, exibirAgora: false }
    mount()
    await waitFor(() => expect(mocks.api.get).toHaveBeenCalledWith('/guides/atual', expect.anything()))
    expect(screen.queryByTestId('guide-panel')).toBeNull()
    expect(mocks.api.post).not.toHaveBeenCalled()
  })

  it('regressão: o status do assistente não carrega → o guia não aparece e nada é gravado como visto', async () => {
    mocks.api.get.mockImplementation(async (url: string) => {
      if (url === '/assistant/status') throw new Error('fora do ar')
      if (url === '/guides/atual') return ok(mocks.current)
      throw new Error(`GET inesperado ${url}`)
    })
    mount()
    await waitFor(() => expect(mocks.api.get).toHaveBeenCalledWith('/guides/atual', expect.anything()))
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(screen.queryByTestId('guide-panel')).toBeNull()
    expect(mocks.api.post).not.toHaveBeenCalled()
  })

  it('elemento da tela do guia ausente na própria tela: o editor é avisado', async () => {
    mocks.current = { guia: withMissingStep(7), exibirAgora: true }
    mount()
    const panel = await screen.findByTestId('guide-panel')
    fireEvent.click(within(panel).getByRole('button', { name: /Avançar/ }))
    await waitFor(() => expect(missingReports()).toEqual([['/guides/g1/alvos-ausentes', { versao: 7, alvos: ['dashboard.painel'] }]]))
  })

  it('regressão: guia aberto levado a outra tela não dá elemento como ausente e não encolhe', async () => {
    mocks.current = { guia: withMissingStep(8), exibirAgora: true }
    const { navigate } = mount()
    const panel = await screen.findByTestId('guide-panel')
    navigate('/acme/funil')
    await waitFor(() => expect(mocks.api.get).toHaveBeenCalledWith('/guides/atual', { params: { caminho: '/acme/funil', slug: 'acme' } }))
    fireEvent.click(within(panel).getByRole('button', { name: /Avançar/ }))
    expect(within(panel).getByTestId('guide-step-title').textContent).toBe('Gráficos')
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(missingReports()).toEqual([])
    // Os passos da tela do guia continuam contando como lá (o "pular" não é refeito fora dela).
    expect(within(screen.getByTestId('guide-panel')).getByTestId('guide-progress').textContent).toBe('2 de 3')
  })
})
