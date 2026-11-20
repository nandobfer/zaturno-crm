/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from 'sonner'
import { httpError, makeCatalog, makeStudentCourse, makeStudentLesson, progressOf, respond } from '../../helpers/learning-student-fixtures'
import type { CompletedLessonDto } from '@/features/learning/student-types'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ usePathname: () => '/aprender/meu-aprendizado', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: mocks.post, put: vi.fn(), patch: vi.fn(), delete: vi.fn() }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})

import { MyLearningPage } from '@/features/learning/components/student/MyLearningPage'

const done = progressOf({ concluida: true, maisAdianteSegundos: 100, concluidaEm: '2026-11-05T13:30:00.000Z' })
const course = makeStudentCourse({ slug: 'vendas', titulo: 'Vendas no dia a dia' }, [
  makeStudentLesson({ id: 'l1', cursoSlug: 'vendas', titulo: 'Primeira', progresso: done }),
  makeStudentLesson({ id: 'l2', cursoSlug: 'vendas', titulo: 'Segunda', progresso: progressOf({ maisAdianteSegundos: 40, posicaoSegundos: 40 }) }),
])
const COMPLETED: CompletedLessonDto[] = [
  { aulaId: 'l0', cursoSlug: 'vendas', cursoTitulo: 'Vendas no dia a dia', titulo: 'Mais recente', concluidaEm: '2026-11-05T13:30:00.000Z' },
  { aulaId: 'l1', cursoSlug: 'vendas', cursoTitulo: 'Vendas no dia a dia', titulo: 'Mais antiga', concluidaEm: '2026-11-01T09:05:00.000Z' },
]

function renderPage(catalog = makeCatalog([course]), completed: CompletedLessonDto[] = COMPLETED) {
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/learning/me/catalog') return respond(catalog)
    if (url === '/learning/me/completed') return respond(completed)
    throw new Error(`GET inesperado: ${url}`)
  })
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MyLearningPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.post.mockResolvedValue(respond({ aulasApagadas: 2 }))
})
afterEach(cleanup)

describe('Meu aprendizado', () => {
  it('título, descrição, progresso de cada curso liberado e as aulas concluídas da mais recente para a mais antiga, com data e hora', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Meu aprendizado' })).toBeTruthy()
    expect(screen.getByText('Seu progresso nos cursos.')).toBeTruthy()
    const progress = screen.getByRole('region', { name: 'Progresso no curso' })
    expect(within(progress).getByRole('link', { name: 'Vendas no dia a dia' }).getAttribute('href')).toBe('/aprender/cursos/vendas')
    expect(within(progress).getByText('1 de 2 aulas concluídas')).toBeTruthy()
    expect(within(progress).getByText('70%')).toBeTruthy() // aula concluída conta inteira: (100 + 40) de 200 s
    const completed = screen.getByRole('region', { name: 'Aulas concluídas' })
    const rows = within(completed).getAllByRole('listitem')
    expect(rows.map((row) => within(row).getByRole('link').textContent)).toEqual(['Mais recente', 'Mais antiga'])
    expect(rows[0]!.textContent).toContain(format(new Date('2026-11-05T13:30:00.000Z'), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }))
    expect(rows[1]!.textContent).toContain(format(new Date('2026-11-01T09:05:00.000Z'), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }))
  })

  it('sem nenhuma aula concluída: "Nenhuma aula concluída ainda"', async () => {
    renderPage(makeCatalog([makeStudentCourse({}, [makeStudentLesson()])]), [])
    expect(await screen.findByText('Nenhuma aula concluída ainda')).toBeTruthy()
  })

  it('"Aulas concluídas" fica dentro de um Card nos dois estados (preenchido e vazio)', async () => {
    renderPage()
    const filled = await screen.findByRole('region', { name: 'Aulas concluídas' })
    expect(within(filled).getByRole('heading', { level: 2, name: 'Aulas concluídas' })).toBeTruthy()
    expect(within(filled).getAllByRole('listitem')).toHaveLength(2)
    cleanup()
    renderPage(makeCatalog([makeStudentCourse({}, [makeStudentLesson()])]), [])
    const empty = await screen.findByRole('region', { name: 'Aulas concluídas' })
    expect(within(empty).getByRole('heading', { level: 2, name: 'Aulas concluídas' })).toBeTruthy()
    expect(within(empty).getByText('Nenhuma aula concluída ainda')).toBeTruthy()
    expect(within(empty).getByText('As aulas que você concluir aparecem aqui.')).toBeTruthy()
    expect(empty.querySelector('svg')).not.toBeNull() // ícone do estado vazio
  })

  it('estado vazio sem nenhum progresso: "Começar a aprender" abre a aula de "Comece por aqui" (boas-vindas primeiro)', async () => {
    const other = makeStudentCourse({ id: 'c-outro', slug: 'outro' }, [makeStudentLesson({ id: 'o1', cursoSlug: 'outro' })])
    const welcome = makeStudentCourse({ id: 'c-bv', slug: 'bem-vindo', boasVindas: true }, [makeStudentLesson({ id: 'w1', cursoSlug: 'bem-vindo' }), makeStudentLesson({ id: 'w2', cursoSlug: 'bem-vindo' })])
    renderPage(makeCatalog([other, welcome]), [])
    const empty = await screen.findByRole('region', { name: 'Aulas concluídas' })
    expect(within(empty).getByRole('link', { name: 'Começar a aprender' }).getAttribute('href')).toBe('/aprender/cursos/bem-vindo/aulas/w1')
  })

  it('cursos liberados sem aulas: o estado vazio aparece sem botão', async () => {
    renderPage(makeCatalog([makeStudentCourse({}, [])]), [])
    const empty = await screen.findByRole('region', { name: 'Aulas concluídas' })
    expect(within(empty).getByText('Nenhuma aula concluída ainda')).toBeTruthy()
    expect(within(empty).queryByRole('link')).toBeNull()
    expect(within(empty).queryByRole('button')).toBeNull()
  })

  it('estado vazio com aula em andamento e nenhuma concluída: "Continuar" abre a aula de "Continue de onde parou"', async () => {
    const going = makeStudentLesson({ id: 'l2', progresso: progressOf({ maisAdianteSegundos: 30, posicaoSegundos: 30, atualizadoEm: '2026-11-03T10:00:00.000Z' }) })
    renderPage(makeCatalog([makeStudentCourse({}, [makeStudentLesson({ id: 'l1' }), going])]), [])
    const empty = await screen.findByRole('region', { name: 'Aulas concluídas' })
    expect(within(empty).getByRole('link', { name: 'Continuar' }).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/l2')
    expect(within(empty).queryByRole('link', { name: 'Começar a aprender' })).toBeNull()
  })

  it('sem curso liberado: estado vazio do perfil e nada de "Recomeçar progresso"', async () => {
    renderPage(makeCatalog([], []), [])
    expect(await screen.findByText('Nenhum curso disponível para o seu perfil')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Recomeçar progresso' })).toBeNull()
  })

  it('erro ao carregar oferece "Tentar novamente"', async () => {
    mocks.get.mockRejectedValue(httpError(500))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MyLearningPage />
      </QueryClientProvider>,
    )
    expect(await screen.findByText('Não foi possível carregar o seu aprendizado')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy()
  })
})

describe('Recomeçar progresso', () => {
  it('pede confirmação com o texto exato; Cancelar fecha sem apagar nada', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Recomeçar progresso' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Recomeçar seu progresso?')).toBeTruthy()
    expect(within(dialog).getByText('Todas as aulas voltam para Não iniciada. Não dá para desfazer.')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('ao confirmar apaga o progresso, mostra "Progresso recomeçado." e refaz as consultas', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Recomeçar progresso' }))
    const dialog = await screen.findByRole('alertdialog')
    const before = mocks.get.mock.calls.length
    mocks.get.mockImplementation(async (url: string) =>
      respond(url === '/learning/me/catalog' ? makeCatalog([makeStudentCourse({ slug: 'vendas', titulo: 'Vendas no dia a dia' }, [makeStudentLesson({ id: 'l1', cursoSlug: 'vendas' })])]) : []),
    )
    fireEvent.click(within(dialog).getByRole('button', { name: 'Recomeçar' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Progresso recomeçado.'))
    expect(mocks.post).toHaveBeenCalledWith('/learning/me/progress/reset')
    await waitFor(() => expect(mocks.get.mock.calls.length).toBeGreaterThan(before))
    expect(await screen.findByText('Nenhuma aula concluída ainda')).toBeTruthy()
    expect(screen.getByText('0 de 1 aula concluída')).toBeTruthy()
  })

  it('se o servidor recusar, o diálogo continua aberto com o erro e não anuncia sucesso', async () => {
    mocks.post.mockRejectedValue(httpError(500))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Recomeçar progresso' }))
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Recomeçar' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível recomeçar o progresso. Tente novamente.'))
    expect(toast.success).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog')).toBeTruthy()
  })
})
