/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { httpError, makeCatalog, makeHome, makeStudentCourse, makeStudentLesson, progressOf, respond } from '../../helpers/learning-student-fixtures'
import type { StudentHomeDto, StudentLessonRefDto } from '@/features/learning/student-types'

const mocks = vi.hoisted(() => ({ get: vi.fn(), search: { current: '' } }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mocks.search.current),
  usePathname: () => '/aprender',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})

import { StudentHomePage } from '@/features/learning/components/student/StudentHomePage'

const REF: StudentLessonRefDto = { aulaId: 'a1', cursoSlug: 'vendas', cursoTitulo: 'Vendas no dia a dia', titulo: 'Como mover seus negócios no funil', capaUrl: null, duracaoSegundos: 66, percentAssistido: 60 }
const COURSE = makeStudentCourse()

function setup(home: StudentHomeDto, catalog = makeCatalog([COURSE])) {
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/learning/me/catalog') return respond(catalog)
    if (url === '/learning/me/home') return respond(home)
    throw new Error(`GET inesperado: ${url}`)
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <StudentHomePage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search.current = ''
})
afterEach(cleanup)

describe('Início do Aprender', () => {
  it('título, descrição, números e os cartões dos cursos com o link "Ver todos e buscar"', async () => {
    setup(makeHome({ numeros: { aulasConcluidas: 3, cursosConcluidos: 1, minutosAssistidos: 14, aulasTotal: 10, cursosTotal: 4, minutosTotal: 30 } }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Aprender' })).toBeTruthy()
    expect(screen.getByText('Cursos curtos em vídeo, gravados no próprio Zaturno, para usar cada tela no seu ritmo.')).toBeTruthy()
    const stats = await screen.findByText('Aulas concluídas')
    expect(stats.parentElement!.textContent).toContain('3')
    expect(screen.getByText('Cursos concluídos').parentElement!.textContent).toContain('1')
    expect(screen.getByText('Minutos assistidos').parentElement!.textContent).toContain('14')
    expect(stats.parentElement!.textContent).toBe('Aulas concluídas3de 10 aulas')
    expect(screen.getByText('Cursos concluídos').parentElement!.textContent).toBe('Cursos concluídos1de 4 cursos')
    expect(screen.getByText('Minutos assistidos').parentElement!.textContent).toBe('Minutos assistidos14de 30 min')
    const card = screen.getByRole('link', { name: /Vendas no dia a dia/ })
    expect(card.getAttribute('href')).toBe('/aprender/cursos/vendas')
    expect(within(card).getByText('Não iniciada')).toBeTruthy()
    expect(within(card).getByText(/^1 aula/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver todos e buscar' }).getAttribute('href')).toBe('/aprender/cursos')
  })

  it('KPIs com 1 no total usam o singular e zero não ganha zero à esquerda', async () => {
    setup(makeHome({ numeros: { aulasConcluidas: 0, cursosConcluidos: 0, minutosAssistidos: 0, aulasTotal: 1, cursosTotal: 1, minutosTotal: 0 } }))
    const stats = await screen.findByText('Aulas concluídas')
    expect(stats.parentElement!.textContent).toBe('Aulas concluídas0de 1 aula')
    expect(screen.getByText('Cursos concluídos').parentElement!.textContent).toBe('Cursos concluídos0de 1 curso')
    expect(screen.getByText('Minutos assistidos').parentElement!.textContent).toBe('Minutos assistidos0de 0 min')
  })

  it('"Continue de onde parou" leva à aula, com "Continuar"; sem ajuda de tela nem "Comece por aqui"', async () => {
    setup(makeHome({ continuar: REF }))
    expect(await screen.findByText('Continue de onde parou')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Continuar' }).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/a1')
    expect(screen.queryByText('Comece por aqui')).toBeNull()
    expect(screen.queryByText(/Ajuda para a tela/)).toBeNull()
  })

  it('destaque: rótulo, título, "curso · duração", "Quanto você já assistiu" com o percentual e a barra; título e botão abrem a aula', async () => {
    setup(makeHome({ continuar: REF }))
    const label = await screen.findByText('Continue de onde parou')
    const region = screen.getByRole('region', { name: 'Continue de onde parou' })
    expect(region.contains(label)).toBe(true)
    expect(within(region).getByRole('heading', { level: 2, name: 'Como mover seus negócios no funil' })).toBeTruthy()
    expect(within(region).getByRole('link', { name: 'Como mover seus negócios no funil' }).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/a1')
    expect(within(region).getByText('Vendas no dia a dia · 01:06')).toBeTruthy()
    expect(within(region).getByText('Quanto você já assistiu')).toBeTruthy()
    expect(within(region).getByText('60% assistido')).toBeTruthy()
    const bar = within(region).getByRole('progressbar', { name: 'Progresso em Como mover seus negócios no funil' })
    expect(bar.getAttribute('aria-valuenow')).toBe('60')
    expect(within(region).getByRole('link', { name: 'Continuar' }).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/a1')
    // a capa é um atalho para o mouse; teclado e leitor de tela usam o título e o botão
    const cover = region.querySelector('a[aria-hidden="true"]')!
    expect(cover.getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/a1')
    expect(cover.getAttribute('tabindex')).toBe('-1')
  })

  it('destaque sem duração conhecida mostra só o curso e 0% assistido; sem capa fica o espaço reservado da capa', async () => {
    setup(makeHome({ continuar: { ...REF, duracaoSegundos: 0, percentAssistido: 0 } }))
    const region = await screen.findByRole('region', { name: 'Continue de onde parou' })
    expect(within(region).getByText('Vendas no dia a dia')).toBeTruthy()
    expect(within(region).queryByText(/·/)).toBeNull()
    expect(within(region).getByText('0% assistido')).toBeTruthy()
    expect(region.querySelector('.aspect-video svg')).not.toBeNull()
  })

  it('destaque com capa mostra a imagem da aula', async () => {
    setup(makeHome({ continuar: { ...REF, capaUrl: 'https://signed.test/capa.jpg' } }))
    const region = await screen.findByRole('region', { name: 'Continue de onde parou' })
    expect(region.querySelector('img')!.getAttribute('src')).toBe('https://signed.test/capa.jpg')
  })

  it('quem ainda não começou vê "Comece por aqui" com "Começar a aprender"', async () => {
    setup(makeHome({ comeceAqui: REF }))
    expect(await screen.findByText('Comece por aqui')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Começar a aprender' }).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/a1')
    expect(screen.queryByText('Continue de onde parou')).toBeNull()
  })

  it('"Comece por aqui" usa o mesmo layout, sem "Quanto você já assistiu", percentual nem barra', async () => {
    setup(makeHome({ comeceAqui: { ...REF, percentAssistido: 0 } }))
    const region = await screen.findByRole('region', { name: 'Comece por aqui' })
    expect(within(region).getByRole('heading', { level: 2, name: 'Como mover seus negócios no funil' })).toBeTruthy()
    expect(within(region).getByText('Vendas no dia a dia · 01:06')).toBeTruthy()
    expect(within(region).queryByText('Quanto você já assistiu')).toBeNull()
    expect(within(region).queryByText(/% assistido/)).toBeNull()
    expect(within(region).queryByRole('progressbar')).toBeNull()
  })

  it('com tudo concluído nenhum dos dois blocos aparece', async () => {
    const done = makeStudentCourse({}, [makeStudentLesson({ progresso: progressOf({ concluida: true, maisAdianteSegundos: 100 }) })])
    setup(makeHome({ numeros: { aulasConcluidas: 1, cursosConcluidos: 1, minutosAssistidos: 1, aulasTotal: 1, cursosTotal: 1, minutosTotal: 1 } }), makeCatalog([done]))
    await screen.findByText('Aulas concluídas')
    expect(screen.queryByText('Continue de onde parou')).toBeNull()
    expect(screen.queryByText('Comece por aqui')).toBeNull()
    expect(within(screen.getByRole('link', { name: /Vendas no dia a dia/ })).getByText('Concluído')).toBeTruthy()
  })

  it('sem nenhum curso liberado o Aprender abre com o estado vazio', async () => {
    setup(makeHome({ semCursos: true }), makeCatalog([], []))
    expect(await screen.findByText('Nenhum curso disponível para o seu perfil')).toBeTruthy()
    expect(screen.getByText('Fale com o administrador do Zaturno para liberar os cursos.')).toBeTruthy()
    expect(screen.queryByText('Aulas concluídas')).toBeNull()
  })

  it('falha ao carregar mostra o erro com "Tentar novamente", que refaz a consulta', async () => {
    mocks.get.mockRejectedValue(httpError(500))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <StudentHomePage />
      </QueryClientProvider>,
    )
    expect(await screen.findByText('Não foi possível carregar o Aprender')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy()
  })
})

describe('Ajuda para a tela de origem', () => {
  const HELP_BASE = { empresa: { slug: 'acme', nome: 'Acme Sementes' } }

  it('pede ao servidor a empresa e a tela derivada do caminho (detalhe do funil conta como Funil)', async () => {
    mocks.search.current = 'empresa=acme&voltar=%2Facme%2Ffunil%2F6720a1b2c3d4e5f607182930%3Fetapa%3D2'
    setup(makeHome({ ajuda: { ...HELP_BASE, telaLabel: 'Funil', aulas: [REF] } }))
    await screen.findByText('Ajuda para a tela Funil')
    expect(mocks.get).toHaveBeenCalledWith('/learning/me/home', { params: { empresa: 'acme', tela: '/funil' } })
  })

  it('com aulas: título, descrição, as aulas e "Voltar para o <empresa>" para a tela exata de origem (com a query string)', async () => {
    mocks.search.current = 'empresa=acme&voltar=%2Facme%2Ffunil%3Fetapa%3D2'
    setup(makeHome({ ajuda: { ...HELP_BASE, telaLabel: 'Funil', aulas: [REF] } }))
    expect(await screen.findByText('Ajuda para a tela Funil')).toBeTruthy()
    expect(screen.getByText('Aulas que ensinam esta tela.')).toBeTruthy()
    const block = screen.getByRole('region', { name: 'Ajuda para a tela Funil' })
    expect(within(block).getByRole('link', { name: /Como mover seus negócios no funil/ }).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/a1')
    expect(within(block).getByRole('link', { name: 'Voltar para o Acme Sementes' }).getAttribute('href')).toBe('/acme/funil?etapa=2')
  })

  it('sem aula para a tela: "Ainda não há aula para esta tela. Veja os cursos abaixo."', async () => {
    mocks.search.current = 'empresa=acme&voltar=%2Facme%2Fclientes'
    setup(makeHome({ ajuda: { ...HELP_BASE, telaLabel: 'Clientes', aulas: [] } }))
    expect(await screen.findByText('Ainda não há aula para esta tela. Veja os cursos abaixo.')).toBeTruthy()
    expect(screen.queryByText('Aulas que ensinam esta tela.')).toBeNull()
    expect(screen.getByRole('link', { name: /Vendas no dia a dia/ })).toBeTruthy()
  })

  it('tela sem nome conhecido: "Ajuda para a tela em que você estava"', async () => {
    mocks.search.current = 'empresa=acme&voltar=%2Facme%2Fnao-existe'
    setup(makeHome({ ajuda: { ...HELP_BASE, telaLabel: null, aulas: [] } }))
    expect(await screen.findByText('Ajuda para a tela em que você estava')).toBeTruthy()
    expect(mocks.get).toHaveBeenCalledWith('/learning/me/home', { params: { empresa: 'acme' } })
  })

  it.each([
    ['de outra empresa', 'empresa=acme&voltar=%2Foutra%2Ffunil'],
    ['externo', 'empresa=acme&voltar=https%3A%2F%2Fevil.com%2Facme'],
    ['sem barra dupla segura', 'empresa=acme&voltar=%2F%2Fevil.com%2Facme%2Ffunil'],
    ['ausente', 'empresa=acme'],
  ])('"voltar" %s é ignorado: o botão volta para a home da empresa', async (_name, search) => {
    mocks.search.current = search
    setup(makeHome({ ajuda: { ...HELP_BASE, telaLabel: null, aulas: [] } }))
    const back = await screen.findByRole('link', { name: 'Voltar para o Acme Sementes' })
    expect(back.getAttribute('href')).toBe('/acme')
    expect(mocks.get).toHaveBeenCalledWith('/learning/me/home', { params: { empresa: 'acme' } })
  })

  it('empresa ignorada pelo servidor (sem acesso/inexistente): o bloco não aparece', async () => {
    mocks.search.current = 'empresa=outra&voltar=%2Foutra%2Ffunil'
    setup(makeHome({ ajuda: null }))
    await screen.findByText('Aulas concluídas')
    expect(screen.queryByText(/Ajuda para a tela/)).toBeNull()
    expect(screen.queryByRole('link', { name: /Voltar para o/ })).toBeNull()
  })

  it('sem origem no endereço não pergunta por empresa nem tela', async () => {
    setup(makeHome())
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/learning/me/home', { params: {} }))
  })
})
