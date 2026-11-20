/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { StudentCourseDto } from '@/features/learning/student-types'
import { httpError, makeCatalog, makeStudentCourse, makeStudentLesson, progressOf, respond } from '../../helpers/learning-student-fixtures'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next/navigation', () => ({ usePathname: () => '/aprender/cursos', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})

import { StudentCoursesPage } from '@/features/learning/components/student/StudentCoursesPage'
import { StudentCoursePage } from '@/features/learning/components/student/StudentCoursePage'

const vendas = makeStudentCourse(
  { id: 'c-vendas', slug: 'vendas', titulo: 'Vendas no dia a dia', descricao: 'Atender o cliente no WhatsApp.', categoriaId: 'cat-vendas', categoriaNome: 'Vendas' },
  [makeStudentLesson({ id: 'v1', cursoId: 'c-vendas', cursoSlug: 'vendas', cursoTitulo: 'Vendas no dia a dia', titulo: 'Como enviar uma cotação e uma proposta' })],
)
const campanhas = makeStudentCourse(
  { id: 'c-camp', slug: 'campanhas', titulo: 'Campanhas de WhatsApp', descricao: 'Da oferta ao disparo.', categoriaId: 'cat-mkt', categoriaNome: 'Marketing', icone: 'megaphone', ordem: 1 },
  [
    makeStudentLesson({ id: 'k1', cursoId: 'c-camp', cursoSlug: 'campanhas', cursoTitulo: 'Campanhas de WhatsApp', titulo: 'Como criar uma oferta' }),
    makeStudentLesson({ id: 'k2', cursoId: 'c-camp', cursoSlug: 'campanhas', cursoTitulo: 'Campanhas de WhatsApp', titulo: 'Como aprovar o envio' }),
  ],
)
const produtos = makeStudentCourse(
  { id: 'c-prod', slug: 'produtos', titulo: 'Catálogo de produtos', descricao: 'Cadastrar produtos.', categoriaId: 'cat-cad', categoriaNome: 'Cadastros', icone: 'package', ordem: 2 },
  [makeStudentLesson({ id: 'p1', cursoId: 'c-prod', cursoSlug: 'produtos', cursoTitulo: 'Catálogo de produtos', titulo: 'Produtos e preços por planilha' })],
)
const CATALOG = makeCatalog(
  [vendas, campanhas, produtos],
  [
    { id: 'cat-vendas', nome: 'Vendas' },
    { id: 'cat-mkt', nome: 'Marketing' },
    { id: 'cat-cad', nome: 'Cadastros' },
  ],
)

const wrap = (node: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{node}</QueryClientProvider>
)

function renderCourses(search = '') {
  window.history.replaceState(null, '', `/aprender/cursos${search}`)
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/learning/me/catalog') return respond(CATALOG)
    throw new Error(`GET inesperado: ${url}`)
  })
  return render(wrap(<StudentCoursesPage />))
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('tela Cursos', () => {
  it('título, descrição, busca com o exemplo no campo e os cursos liberados', async () => {
    renderCourses()
    expect(await screen.findByRole('heading', { level: 1, name: 'Cursos' })).toBeTruthy()
    expect(screen.getByText('Todos os cursos do Zaturno. Busque por uma tela, uma tarefa ou uma palavra.')).toBeTruthy()
    const search = screen.getByRole('searchbox', { name: 'Buscar cursos e aulas' })
    expect(search.getAttribute('placeholder')).toBe('Buscar: campanha, proposta, planilha...')
    expect(screen.getAllByRole('link', { name: /Vendas no dia a dia|Campanhas de WhatsApp|Catálogo de produtos/ })).toHaveLength(3)
    expect(screen.queryByText('Aulas encontradas')).toBeNull()
  })

  it('o filtro Categoria tem "Todos" e as categorias com curso liberado; escolher uma filtra e grava no endereço', async () => {
    renderCourses()
    await screen.findByRole('heading', { level: 1, name: 'Cursos' })
    const group = screen.getByRole('radiogroup', { name: 'Categoria' })
    expect(within(group).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Todos', 'Vendas', 'Marketing', 'Cadastros'])
    fireEvent.click(within(group).getByRole('radio', { name: 'Marketing' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: /Vendas no dia a dia/ })).toBeNull())
    expect(screen.getByRole('link', { name: /Campanhas de WhatsApp/ })).toBeTruthy()
    expect(window.location.search).toBe('?categoria=cat-mkt')
    fireEvent.click(within(group).getByRole('radio', { name: 'Todos' }))
    await waitFor(() => expect(screen.getByRole('link', { name: /Vendas no dia a dia/ })).toBeTruthy())
    expect(window.location.search).toBe('')
  })

  it('a busca tolera erro de digitação, mostra "Aulas encontradas" e os cursos delas, e fica no endereço', async () => {
    renderCourses()
    await screen.findByRole('heading', { level: 1, name: 'Cursos' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar cursos e aulas' }), { target: { value: 'propsota' } })
    const found = await screen.findByRole('region', { name: 'Aulas encontradas' })
    expect(within(found).getByRole('link', { name: /Como enviar uma cotação e uma proposta/ }).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/v1')
    expect(screen.getByRole('link', { name: /^Vendas no dia a dia/ })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Catálogo de produtos/ })).toBeNull()
    expect(window.location.search).toBe('?q=propsota')
  })

  it('abre já com a busca e a categoria do endereço (link compartilhável)', async () => {
    renderCourses('?q=planilha&categoria=cat-cad')
    const found = await screen.findByRole('region', { name: 'Aulas encontradas' })
    expect(within(found).getByText('Produtos e preços por planilha')).toBeTruthy()
    expect((screen.getByRole('searchbox', { name: 'Buscar cursos e aulas' }) as HTMLInputElement).value).toBe('planilha')
    expect(screen.queryByRole('link', { name: /Campanhas de WhatsApp/ })).toBeNull()
  })

  it('categoria do endereço que não existe volta para "Todos"', async () => {
    renderCourses('?categoria=categoria-que-nao-existe')
    await screen.findByRole('heading', { level: 1, name: 'Cursos' })
    expect(screen.getAllByRole('link', { name: /Vendas no dia a dia|Campanhas de WhatsApp|Catálogo de produtos/ })).toHaveLength(3)
    expect(screen.getByRole('radio', { name: 'Todos' }).getAttribute('aria-checked')).toBe('true')
  })

  it('sem resultado: "Nenhum curso encontrado" e "Tente outra palavra ou volte para Todos."', async () => {
    renderCourses()
    await screen.findByRole('heading', { level: 1, name: 'Cursos' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar cursos e aulas' }), { target: { value: 'xyzxyzxyz' } })
    expect(await screen.findByText('Nenhum curso encontrado')).toBeTruthy()
    expect(screen.getByText('Tente outra palavra ou volte para Todos.')).toBeTruthy()
  })

  it('sem curso liberado mostra o estado vazio do perfil, sem busca', async () => {
    mocks.get.mockResolvedValue(respond(makeCatalog([], [])))
    render(wrap(<StudentCoursesPage />))
    expect(await screen.findByText('Nenhum curso disponível para o seu perfil')).toBeTruthy()
    expect(screen.queryByRole('searchbox')).toBeNull()
  })

  it('erro ao carregar oferece "Tentar novamente"', async () => {
    mocks.get.mockRejectedValue(httpError(500))
    render(wrap(<StudentCoursesPage />))
    expect(await screen.findByText('Não foi possível carregar os cursos')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy()
  })
})

describe('tela Curso', () => {
  const lessons = (a: object, b: object) => [
    makeStudentLesson({ id: 'l1', cursoSlug: 'vendas', ordem: 1, titulo: 'Primeira aula', duracaoSegundos: 100, ...a }),
    makeStudentLesson({ id: 'l2', cursoSlug: 'vendas', ordem: 2, titulo: 'Segunda aula', duracaoSegundos: 100, ...b }),
  ]
  function renderCourse(aulas: ReturnType<typeof lessons>, extra: Partial<StudentCourseDto> = {}) {
    const course = makeStudentCourse({ slug: 'vendas', titulo: 'Vendas no dia a dia', categoriaNome: 'Vendas', descricao: 'Atender o cliente.', ...extra }, aulas)
    mocks.get.mockImplementation(async (url: string) => {
      if (url === '/learning/me/courses/vendas') return respond(course)
      throw httpError(404)
    })
    return render(wrap(<StudentCoursePage slug="vendas" />))
  }

  it('categoria, título, descrição, quantidade de aulas e duração, progresso e as aulas em ordem com a situação', async () => {
    renderCourse(lessons({ progresso: progressOf({ concluida: true, maisAdianteSegundos: 100 }) }, { progresso: progressOf({ posicaoSegundos: 20, maisAdianteSegundos: 20 }) }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Vendas no dia a dia' })).toBeTruthy()
    expect(screen.getByText('Atender o cliente.')).toBeTruthy()
    expect(screen.getByText('Vendas · 2 aulas · 3 min')).toBeTruthy()
    expect(screen.getByText('1 de 2 aulas concluídas')).toBeTruthy()
    const list = screen.getByRole('list', { name: 'Aulas do curso' })
    const items = within(list).getAllByRole('link')
    expect(items.map((item) => item.getAttribute('href'))).toEqual(['/aprender/cursos/vendas/aulas/l1', '/aprender/cursos/vendas/aulas/l2'])
    expect(within(items[0]!).getByText('Concluída')).toBeTruthy()
    expect(within(items[1]!).getByText('Em andamento')).toBeTruthy()
  })

  it('a categoria sai de perto do título e vai para a linha "categoria · aulas · duração"', async () => {
    renderCourse(lessons({}, {}), { categoriaNome: 'Marketing' })
    const title = await screen.findByRole('heading', { level: 1, name: 'Vendas no dia a dia' })
    expect(screen.getByText('Marketing · 2 aulas · 3 min')).toBeTruthy()
    expect(title.parentElement!.textContent).not.toContain('Marketing')
  })

  it('curso sem categoria ou sem duração: a linha sai sem a parte ausente e sem separador sobrando', async () => {
    renderCourse(lessons({ duracaoSegundos: 0 }, { duracaoSegundos: 0 }), { categoriaNome: '' })
    expect(await screen.findByText('2 aulas')).toBeTruthy()
  })

  it('cada aula mostra a descrição abaixo do título (até 2 linhas) e não repete a duração; aula sem descrição mostra só o título', async () => {
    renderCourse(lessons({ descricao: 'Aprenda a criar a primeira oferta.' }, { descricao: '' }))
    const list = await screen.findByRole('list', { name: 'Aulas do curso' })
    const [first, second] = within(list).getAllByRole('link')
    const description = within(first!).getByText('Aprenda a criar a primeira oferta.')
    expect(description.classList.contains('line-clamp-2')).toBe(true)
    expect(first!.textContent).toContain('1. Primeira aula')
    expect(within(first!).queryByText('1 min')).toBeNull()
    expect(within(first!).getByText('01:40')).toBeTruthy() // duração só no selo da capa
    expect(within(second!).getAllByText(/./).filter((node) => node.tagName === 'P').map((node) => node.textContent)).toEqual(['2. Segunda aula'])
  })

  it('botão "Começar o curso" quando nada foi iniciado (abre a primeira)', async () => {
    renderCourse(lessons({}, {}))
    expect((await screen.findByRole('link', { name: 'Começar o curso' })).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/l1')
  })

  it('botão "Continuar" abre a primeira aula não concluída', async () => {
    renderCourse(lessons({ progresso: progressOf({ concluida: true }) }, { progresso: progressOf({ maisAdianteSegundos: 10 }) }))
    expect((await screen.findByRole('link', { name: 'Continuar' })).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/l2')
  })

  it('botão "Rever o curso" quando todas estão concluídas (abre a primeira) e a barra chega a 100%', async () => {
    renderCourse(lessons({ progresso: progressOf({ concluida: true }) }, { progresso: progressOf({ concluida: true }) }))
    expect((await screen.findByRole('link', { name: 'Rever o curso' })).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/l1')
    expect(screen.getByRole('progressbar', { name: 'Progresso em Vendas no dia a dia' }).getAttribute('aria-valuenow')).toBe('100')
  })

  it('curso inexistente ou não liberado: a mesma página "não encontrado", sem dizer que o curso existe', async () => {
    mocks.get.mockRejectedValue(httpError(404, 'Conteúdo não encontrado'))
    render(wrap(<StudentCoursePage slug="oculto" />))
    expect(await screen.findByText('Conteúdo não encontrado')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver cursos' }).getAttribute('href')).toBe('/aprender/cursos')
    expect(screen.queryByText('Primeira aula')).toBeNull()
  })
})
