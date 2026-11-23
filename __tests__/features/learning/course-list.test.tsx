/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { tabRouter } from '../../helpers/tab-route'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CAT1, CATEGORIES, OPTIONS, makeCourse, makeCourseDetail } from '../../helpers/learning-fixtures'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  push: vi.fn(),
  courses: { current: [] as unknown[] },
}))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', async () => ({ ...(await import('../../helpers/tab-route')).nextNavigationMock(), useRouter: () => ({ push: mocks.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }) }))
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: mocks.post, put: vi.fn(), patch: vi.fn(), delete: vi.fn() }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})

import { CourseListPage } from '@/features/learning/components/CourseListPage'

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CourseListPage />
    </QueryClientProvider>,
  )
}

const respond = (data: unknown) => ({ data: { success: true, data } })

beforeEach(() => {
  vi.clearAllMocks()
  tabRouter.reset('/administracao/cursos/cursos')
  mocks.courses.current = [
    makeCourse({ id: 'c1', slug: 'vendas-basico', titulo: 'Vendas básico', status: 'publicado', boasVindas: true, perfis: ['p1'] }),
    makeCourse({ id: 'c2', slug: 'gestao', titulo: 'Gestão', status: 'rascunho', aulasPublicadas: 0, aulasTotal: 0, duracaoSegundos: 0, categoriaNome: 'Gestão', categoriaAtiva: false, empresas: { todas: false, ids: [] } }),
  ]
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/learning/courses') return respond(mocks.courses.current)
    if (url === '/learning/categories') return respond(CATEGORIES)
    if (url === '/learning/access-options') return respond(OPTIONS)
    throw new Error(`GET inesperado: ${url}`)
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Administração › Cursos — lista', () => {
  it('mostra título, descrição, abas com a quantidade e cada curso com todos os campos', async () => {
    renderPage()

    expect(await screen.findByText('Vendas básico')).toBeTruthy()
    expect(screen.getByText(/Cursos e aulas do Aprender: envie os vídeos/)).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Cursos/ }).textContent).toContain('2')
    expect(screen.getByRole('tab', { name: /Categorias/ }).textContent).toContain('2')
    for (const name of [/Cursos/, /Categorias/]) expect(screen.getByRole('tab', { name }).firstElementChild?.tagName.toLowerCase()).toBe('svg')

    const first = screen.getByText('Vendas básico').closest('a')!
    expect(within(first).getByText('Boas-vindas')).toBeTruthy()
    expect(first.textContent).toContain('2 de 3 aulas publicadas')
    expect(first.textContent).toContain('1 h 05 min')
    expect(first.textContent).toContain('Todas as empresas')
    expect(first.textContent).toContain('Todos os perfis')
    expect(first.textContent).toContain('Publicado')
    expect(first.getAttribute('href')).toBe('/administracao/cursos/vendas-basico/dados')

    const second = screen.getByText('Gestão', { selector: 'span' }).closest('a')!
    expect(second.textContent).toContain('Nenhuma aula')
    expect(second.textContent).toContain('Gestão (desativada)')
    expect(second.textContent).toContain('Nenhuma empresa')
    expect(second.textContent).toContain('Só administradores')
    expect(second.textContent).toContain('Rascunho')

    expect(screen.getByText('Arraste pela alça para mudar a ordem. É a mesma ordem do menu e do início do Aprender.')).toBeTruthy()
  })

  it('mostra "N exceções" na linha de acesso só quando o curso tem exceções por empresa', async () => {
    mocks.courses.current = [
      makeCourse({ id: 'c1', slug: 'vendas-basico', titulo: 'Vendas básico', status: 'publicado', perfis: ['p1'], excecoes: [{ empresaId: 'emp1', perfilId: 'p1' }] }),
      makeCourse({ id: 'c2', slug: 'gestao', titulo: 'Gestão', status: 'publicado', perfis: ['p1'], excecoes: [{ empresaId: 'emp1', perfilId: 'p1' }, { empresaId: 'emp2', perfilId: 'p1' }] }),
      makeCourse({ id: 'c3', slug: 'lideranca', titulo: 'Liderança', status: 'publicado', perfis: ['p1'] }),
    ]
    renderPage()

    expect((await screen.findByText('Vendas básico')).closest('a')!.textContent).toContain('1 exceção')
    expect(screen.getByText('Gestão', { selector: 'span' }).closest('a')!.textContent).toContain('2 exceções')
    expect(screen.getByText('Liderança').closest('a')!.textContent).not.toContain('exceç')
  })

  it('o aviso de ordenação vem antes do primeiro card e a alça mostra a mesma frase como dica', async () => {
    renderPage()
    const hint = 'Arraste pela alça para mudar a ordem. É a mesma ordem do menu e do início do Aprender.'
    const notice = await screen.findByText(hint)
    const firstCard = screen.getByText('Vendas básico').closest('li')!
    expect(notice.compareDocumentPosition(firstCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(notice.classList.contains('pb-2')).toBe(true)

    fireEvent.keyDown(document, { key: 'Tab' })
    await act(async () => screen.getByRole('button', { name: 'Arrastar o curso Vendas básico' }).focus())
    expect(screen.getByRole('tooltip').textContent).toBe(hint)
    fireEvent.pointerDown(document)
  })

  it('a linha de acesso (empresas e perfis) fica abaixo da linha de categoria · aulas · tempo, na mesma coluna', async () => {
    renderPage()
    const card = (await screen.findByText('Vendas básico')).closest('a')!
    const info = within(card).getByText(/2 de 3 aulas publicadas/).parentElement!
    const summary = within(card).getByText('Todas as empresas').closest('p')!
    expect(summary.parentElement).toBe(info)
    expect(within(card).getByText(/2 de 3 aulas publicadas/).compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(summary.textContent).toContain('Todos os perfis')
  })

  it('com busca ativa a alça fica desligada, a dica muda e a busca vai para o endereço; sem resultado mostra o aviso', async () => {
    renderPage()
    await screen.findByText('Vendas básico')
    const handles = () => screen.getAllByRole('button', { name: /^Arrastar o curso/ }) as HTMLButtonElement[]
    expect(handles().every((handle) => !handle.disabled)).toBe(true)

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar curso' }), { target: { value: 'gestao' } })

    await waitFor(() => expect(screen.queryByText('Vendas básico')).toBeNull())
    expect(handles().every((handle) => handle.disabled)).toBe(true)
    expect(screen.getByText('Para mudar a ordem, limpe a busca e o filtro.')).toBeTruthy()
    expect(window.location.search).toContain('busca=gestao')

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar curso' }), { target: { value: 'zzz' } })
    expect(await screen.findByText('Nenhum curso encontrado')).toBeTruthy()
    expect(screen.getByText('Tente outra palavra ou volte para Todos.')).toBeTruthy()
  })

  it('sem nenhum curso mostra o estado vazio com a ação "Novo curso"', async () => {
    mocks.courses.current = []
    renderPage()
    expect(await screen.findByText('Nenhum curso cadastrado')).toBeTruthy()
    expect(screen.getByText('Crie o primeiro curso e envie as aulas em vídeo.')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Novo curso' }).length).toBeGreaterThanOrEqual(2)
  })

  it('falha ao carregar mostra o erro com "Tentar novamente"', async () => {
    mocks.get.mockRejectedValue(new Error('x'))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Tentar novamente' })).toBeTruthy()
  })

  it('caminho-base: nenhuma aba monta antes do redirecionamento, que vai para Cursos; ?aba=categorias (antigo) vai para Categorias', async () => {
    tabRouter.reset('/administracao/cursos')
    renderPage()
    expect(tabRouter.replace).toHaveBeenCalledWith('/administracao/cursos/cursos')
    cleanup()
    tabRouter.reset('/administracao/cursos?aba=categorias&busca=x')
    renderPage()
    expect(tabRouter.replace).toHaveBeenCalledWith('/administracao/cursos/categorias?busca=x')
    expect(await screen.findByText('2 cursos')).toBeTruthy()
  })

  it('curso antigo com endereço igual a uma aba da lista continua alcançável: o link sempre leva a aba do curso', async () => {
    mocks.courses.current = [makeCourse({ id: 'c3', slug: 'categorias', titulo: 'Curso Categorias' })]
    renderPage()
    const link = (await screen.findByText('Curso Categorias')).closest('a')!
    expect(link.getAttribute('href')).toBe('/administracao/cursos/categorias/dados')
  })

  it('aba Categorias lista as categorias com a quantidade de cursos e a chave Ativa', async () => {
    renderPage()
    await screen.findByText('Vendas básico')
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Categorias/ }))

    expect(await screen.findByText('2 cursos')).toBeTruthy()
    expect(screen.getByText('1 curso')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Renomear' })).toHaveLength(2)
    expect(screen.getAllByRole('switch', { name: 'Ativa' })).toHaveLength(2)
    expect(tabRouter.path).toBe('/administracao/cursos/categorias')
  })

  it('aba Categorias: rótulo "Nome da nova categoria:", regras antes da primeira categoria e lápis no Renomear', async () => {
    renderPage()
    await screen.findByText('Vendas básico')
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Categorias/ }))

    expect(await screen.findByRole('textbox', { name: 'Nome da nova categoria:' })).toBeTruthy()
    const rules = screen.getByRole('heading', { name: 'Regras das categorias' })
    expect(rules.parentElement!.textContent).toContain('Categoria desativada some do filtro do Aprender e não pode ser escolhida em novos cursos.')
    expect(rules.parentElement!.textContent).toContain('Os cursos que já têm a categoria continuam com ela.')
    const firstCategory = (await screen.findByText('2 cursos')).closest('li')!
    expect(rules.compareDocumentPosition(firstCategory) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const rename = screen.getAllByRole('button', { name: 'Renomear' })[0]!
    expect(rename.querySelector('svg')!.getAttribute('class')).toContain('lucide-pencil')
    expect(rename.textContent).toBe('Renomear')
  })
})

describe('Lista com muitos cursos', () => {
  it('acima de 50 cursos só desenha as linhas visíveis, numa área rolável, sem perder as alças de arrastar', async () => {
    // O happy-dom não mede layout: a área rolável precisa de altura para a virtualização desenhar as linhas.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 900, height: 600, top: 0, left: 0, right: 900, bottom: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(900)
    mocks.courses.current = Array.from({ length: 120 }, (_, index) => makeCourse({ id: `c${index}`, slug: `curso-${index}`, titulo: `Curso ${index}`, ordem: index }))
    renderPage()

    expect(await screen.findByTestId('sortable-scroll')).toBeTruthy()
    const handles = screen.getAllByRole('button', { name: /^Arrastar o curso/ })
    expect(handles.length).toBeGreaterThan(0)
    expect(handles.length).toBeLessThan(120)
  })

  it('até 50 cursos desenha todos, sem área virtualizada', async () => {
    mocks.courses.current = Array.from({ length: 50 }, (_, index) => makeCourse({ id: `c${index}`, slug: `curso-${index}`, titulo: `Curso ${index}`, ordem: index }))
    renderPage()
    await screen.findByText('Curso 0')
    expect(screen.queryByTestId('sortable-scroll')).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Arrastar o curso/ })).toHaveLength(50)
  })
})

describe('Novo curso', () => {
  async function open() {
    renderPage()
    await screen.findByText('Vendas básico')
    fireEvent.click(screen.getAllByRole('button', { name: 'Novo curso' })[0]!)
    return await screen.findByRole('dialog')
  }

  it('o endereço vem preenchido pelo título e acompanha o título até a pessoa editá-lo', async () => {
    const dialog = await open()
    expect(within(dialog).getByText('O curso nasce em rascunho: só aparece no Aprender depois de publicado.')).toBeTruthy()
    const title = within(dialog).getByRole('textbox', { name: /Título/ }) as HTMLInputElement
    const slug = within(dialog).getByRole('textbox', { name: /Endereço/ }) as HTMLInputElement

    fireEvent.change(title, { target: { value: 'Gestão de Estoque' } })
    await waitFor(() => expect(slug.value).toBe('gestao-de-estoque'))

    fireEvent.change(slug, { target: { value: 'meu-endereco' } })
    fireEvent.change(title, { target: { value: 'Outro título' } })
    expect(slug.value).toBe('meu-endereco')
  })

  it('a sugestão não repete um endereço que já existe', async () => {
    const dialog = await open()
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Título/ }), { target: { value: 'Gestão' } })
    await waitFor(() => expect((within(dialog).getByRole('textbox', { name: /Endereço/ }) as HTMLInputElement).value).toBe('gestao-2'))
  })

  it('Criar curso exige título, endereço e categoria; com tudo preenchido envia o que foi escolhido', async () => {
    mocks.post.mockResolvedValue(respond(makeCourseDetail({ slug: 'novo-curso' })))
    const dialog = await open()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Criar curso' }))
    await waitFor(() => expect(within(dialog).getByText('Informe o título.')).toBeTruthy())
    expect(mocks.post).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByRole('textbox', { name: /Título/ }), { target: { value: 'Novo curso' } })
    fireEvent.click(within(dialog).getByRole('combobox', { name: /Categoria/ }))
    fireEvent.click(await screen.findByRole('option', { name: 'Vendas' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Criar curso' }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalled())
    expect(mocks.post).toHaveBeenCalledWith('/learning/courses', { titulo: 'Novo curso', slug: 'novo-curso', categoriaId: CAT1 })
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/administracao/cursos/novo-curso/aulas'))
  })

  it('só categorias ativas podem ser escolhidas', async () => {
    const dialog = await open()
    fireEvent.click(within(dialog).getByRole('combobox', { name: /Categoria/ }))
    expect(await screen.findByRole('option', { name: 'Vendas' })).toBeTruthy()
    expect(screen.queryByRole('option', { name: 'Gestão' })).toBeNull()
  })
})
