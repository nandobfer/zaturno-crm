/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { makeCatalog, makeStudentCourse, makeStudentLesson, respond } from '../../helpers/learning-student-fixtures'

const mocks = vi.hoisted(() => ({ pathname: '/aprender', push: vi.fn(), get: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ push: mocks.push }), useSearchParams: () => new URLSearchParams() }))
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
vi.mock('@/features/auth/session-client', () => ({ signOut: vi.fn(), useSessionStatus: () => 'authenticated' }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))
vi.mock('@/lib/pusher/RealtimeStatusBanner', () => ({ RealtimeStatusBanner: () => null }))
// Guias de primeiros passos e realce do agente (ZC-24): fora do escopo da moldura.
vi.mock('@/features/guides/components/host/GuideHost', () => ({ GuideHost: () => null }))
vi.mock('@/features/guides/components/host/AgentHighlight', () => ({ AgentHighlight: () => null }))
vi.mock('@/features/guides/components/selection/GuideSelectionMode', () => ({ GuideSelectionMode: () => null }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ data: { nome: 'Ana Souza', email: 'ana@acme.com', fotoUrl: '', cargos: [{ nome: 'Vendedora' }], empresas: [] }, isLoading: false, refetch: vi.fn() }),
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ isLoading: false, canAny: () => false }) }))
vi.mock('@/features/view-as/hooks/useViewAsShell', () => ({
  useViewAsShell: () => ({ canSimulate: false, menu: {}, currentSlug: null, needsBranch: false, chooseBranch: vi.fn() }),
}))

import { LearningShell } from '@/features/learning/components/student/LearningShell'
import { HelpButton } from '@/features/layout/components/topbar/HelpButton'
import { requiresForPath } from '@/features/layout/utils/route-permissions'
import { allowedHomeHref } from '@/features/layout/components/RouteGuard'

const vendas = makeStudentCourse({ id: 'c1', slug: 'vendas', titulo: 'Vendas no dia a dia', icone: 'handshake' }, [makeStudentLesson({ id: 'a1' })])
const campanhas = makeStudentCourse({ id: 'c2', slug: 'campanhas', titulo: 'Campanhas de WhatsApp', icone: 'icone-que-nao-existe', ordem: 1 }, [makeStudentLesson({ id: 'b1' })])

const wrap = (node: React.ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>

beforeEach(() => {
  vi.clearAllMocks()
  mocks.pathname = '/aprender'
  window.history.replaceState(null, '', '/')
})
afterEach(cleanup)

describe('botão "Ajuda e treinamentos"', () => {
  it('dentro do CRM leva ao Início do Aprender com a empresa e o caminho completo de origem, query string incluída', () => {
    mocks.pathname = '/acme/funil/6720a1b2c3d4e5f607182930'
    window.history.replaceState(null, '', '/acme/funil/6720a1b2c3d4e5f607182930?etapa=2&q=ana%20maria')
    render(<HelpButton />)
    const link = screen.getByRole('link', { name: 'Ajuda e treinamentos' })
    expect(link.getAttribute('href')).toBe('/aprender?empresa=acme&voltar=%2Facme%2Ffunil%2F6720a1b2c3d4e5f607182930')
    expect(link.getAttribute('aria-current')).toBeNull()
    fireEvent.click(link)
    expect(mocks.push).toHaveBeenCalledWith('/aprender?empresa=acme&voltar=%2Facme%2Ffunil%2F6720a1b2c3d4e5f607182930%3Fetapa%3D2%26q%3Dana%2520maria')
  })

  it('clique com Ctrl/Cmd mantém o comportamento do navegador (nova aba)', () => {
    mocks.pathname = '/acme/funil'
    render(<HelpButton />)
    fireEvent.click(screen.getByRole('link', { name: 'Ajuda e treinamentos' }), { ctrlKey: true })
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it.each([
    ['Administração', '/administracao/perfis'],
    ['hub', '/inicio'],
  ])('fora de uma empresa (%s) leva ao Início sem origem', (_name, pathname) => {
    mocks.pathname = pathname
    render(<HelpButton />)
    const link = screen.getByRole('link', { name: 'Ajuda e treinamentos' })
    expect(link.getAttribute('href')).toBe('/aprender')
    fireEvent.click(link)
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('dentro do Aprender fica marcado como ativo', () => {
    mocks.pathname = '/aprender/cursos/vendas'
    render(<HelpButton />)
    const link = screen.getByRole('link', { name: 'Ajuda e treinamentos' })
    expect(link.getAttribute('aria-current')).toBe('page')
    expect(link.getAttribute('data-active')).toBe('true')
  })
})

describe('moldura do Aprender', () => {
  function renderShell() {
    mocks.get.mockResolvedValue(respond(makeCatalog([vendas, campanhas])))
    return render(wrap(<LearningShell><h1>Conteúdo</h1></LearningShell>))
  }

  it('menu: Início, Cursos e Meu aprendizado e, abaixo, um atalho por curso liberado na ordem do painel', async () => {
    renderShell()
    const nav = screen.getByTestId('app-sidebar')
    expect(await within(nav).findByRole('link', { name: 'Vendas no dia a dia' })).toBeTruthy()
    const links = within(nav).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual(['Início', 'Cursos', 'Meu aprendizado', 'Vendas no dia a dia', 'Campanhas de WhatsApp'])
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/aprender', '/aprender/cursos', '/aprender/meu-aprendizado', '/aprender/cursos/vendas', '/aprender/cursos/campanhas'])
    // "Cursos" aparece duas vezes: o item fixo e o título do grupo com os atalhos dos cursos.
    expect(within(nav).getAllByText('Cursos')).toHaveLength(2)
  })

  it('sem curso liberado só os três itens fixos', async () => {
    mocks.get.mockResolvedValue(respond(makeCatalog([], [])))
    render(wrap(<LearningShell><h1>Conteúdo</h1></LearningShell>))
    const nav = screen.getByTestId('app-sidebar')
    await screen.findByText('Conteúdo')
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(['Início', 'Cursos', 'Meu aprendizado'])
  })

  it('o curso aberto fica ativo no menu e o botão de ajuda da barra fica marcado', async () => {
    mocks.pathname = '/aprender/cursos/vendas/aulas/a1'
    renderShell()
    const nav = screen.getByTestId('app-sidebar')
    const active = await within(nav).findByRole('link', { name: 'Vendas no dia a dia' })
    expect(active.getAttribute('aria-current')).toBe('page')
    expect(within(nav).getByRole('link', { name: 'Início' }).getAttribute('aria-current')).toBeNull()
    expect(within(screen.getByTestId('app-top-bar')).getByRole('link', { name: 'Ajuda e treinamentos' }).getAttribute('aria-current')).toBe('page')
  })

  it('a barra é a da Administração: logo Zaturno que leva à página de apresentação, sem seletor de empresa; o caminho vai de Zaturno a Aprender', async () => {
    renderShell()
    const topBar = screen.getByTestId('app-top-bar')
    expect(within(topBar).getByRole('link', { name: 'Zaturno CRM: página inicial' }).getAttribute('href')).toBe('/')
    const path = await screen.findByRole('navigation', { name: 'Caminho' })
    expect(within(path).getByRole('link', { name: 'Zaturno' })).toBeTruthy()
    expect(within(path).getByRole('link', { name: 'Aprender' }).getAttribute('href')).toBe('/aprender')
  })
})

describe('permissão da área', () => {
  it('o Aprender não exige folha de permissão em nenhuma rota; a casca sem acesso volta ao Início', () => {
    for (const path of ['/aprender', '/aprender/cursos', '/aprender/cursos/vendas/aulas/a1', '/aprender/meu-aprendizado']) {
      expect(requiresForPath(path, 'learning')).toBeNull()
    }
    expect(allowedHomeHref('learning', '/aprender', () => false)).toBe('/aprender')
  })
})
