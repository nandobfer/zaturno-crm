/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CATEGORIES, OPTIONS, makeCourseDetail, makeLesson } from '../../helpers/learning-fixtures'
import { tabRouter } from '../../helpers/tab-route'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  post: vi.fn(),
  del: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  course: { current: null as unknown },
  lessons: { current: [] as unknown[] },
  options: { current: null as unknown },
}))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', async () => ({ ...(await import('../../helpers/tab-route')).nextNavigationMock(), useRouter: () => ({ push: mocks.push, replace: mocks.replace, back: vi.fn(), prefetch: vi.fn() }) }))
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: mocks.post, put: vi.fn(), patch: mocks.patch, delete: mocks.del }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})

import { CoursePage } from '@/features/learning/components/CoursePage'
import { NavigationGuardProvider } from '@/features/layout/components/NavigationGuardProvider'
import { clearRenamed } from '@/features/learning/hooks/course-renames'

const respond = (data: unknown) => ({ data: { success: true, data } })
const notFound = () => Object.assign(new Error('404'), { isAxiosError: true, response: { status: 404, data: { success: false, error: 'Curso não encontrado' } } })
const SLUG = 'vendas-basico'

const clientRef = { current: null as null | QueryClient }

function renderPage(aba = 'dados') {
  tabRouter.reset(`/administracao/cursos/${SLUG}/${aba}`)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  clientRef.current = client
  return render(
    <QueryClientProvider client={client}>
      <CoursePage slug={SLUG} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  clearRenamed()
  mocks.course.current = makeCourseDetail({ status: 'rascunho' })
  mocks.lessons.current = []
  mocks.options.current = OPTIONS
  mocks.get.mockImplementation(async (url: string) => {
    if (url === `/learning/courses/${SLUG}`) {
      if (!mocks.course.current) throw notFound()
      return respond(mocks.course.current)
    }
    if (url === `/learning/courses/${SLUG}/lessons`) return respond(mocks.lessons.current)
    if (url === '/learning/categories') return respond(CATEGORIES)
    if (url === '/learning/access-options') return respond(mocks.options.current)
    throw new Error(`GET inesperado: ${url}`)
  })
})

afterEach(cleanup)

describe('Tela do curso', () => {
  it('curso inexistente mostra "Curso não encontrado" com o caminho de volta', async () => {
    mocks.course.current = null
    renderPage()
    expect(await screen.findByText('Curso não encontrado')).toBeTruthy()
    expect(screen.getByText('O endereço está errado ou o curso foi excluído.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Voltar para os cursos' }).getAttribute('href')).toBe('/administracao/cursos')
  })

  it('cabeçalho com o título, o status e a marca de boas-vindas; abas Dados, Aulas (quantidade) e Acesso', async () => {
    mocks.course.current = makeCourseDetail({ status: 'publicado', boasVindas: true, aulasTotal: 3 })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Vendas básico' })).toBeTruthy()
    expect(screen.getAllByText('Publicado').length).toBeGreaterThan(0)
    expect(screen.getByText('Boas-vindas')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Dados' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Aulas/ }).textContent).toContain('3')
    expect(screen.getByRole('tab', { name: 'Acesso' })).toBeTruthy()
  })
})

describe('Aba Dados', () => {
  it('mostra os dados gravados, o endereço editável e a capa automática; Salvar e Descartar começam desligados', async () => {
    renderPage()
    expect(((await screen.findByRole('textbox', { name: /Título/ })) as HTMLInputElement).value).toBe('Vendas básico')
    expect((screen.getByRole('textbox', { name: /Endereço/ }) as HTMLInputElement).value).toBe(SLUG)
    expect((screen.getByRole('textbox', { name: /Descrição/ }) as HTMLTextAreaElement).value).toBe('Primeiros passos em vendas.')
    expect(screen.getByRole('radio', { name: 'Negociação' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('Usa a capa da primeira aula publicada.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enviar outra imagem' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Usar a da primeira aula' })).toBeNull()
    expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Descartar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('trocar o endereço e salvar grava o novo, não muda ao editar só o título e leva a tela ao endereço novo', async () => {
    mocks.patch.mockImplementation(async (_url: string, body: { slug: string }) => respond(makeCourseDetail({ slug: body.slug })))
    renderPage()
    const title = (await screen.findByRole('textbox', { name: /Título/ })) as HTMLInputElement
    const slug = screen.getByRole('textbox', { name: /Endereço/ }) as HTMLInputElement

    fireEvent.change(title, { target: { value: 'Vendas avançado' } })
    expect(slug.value).toBe(SLUG)

    fireEvent.change(slug, { target: { value: 'vendas-avancado' } })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(mocks.patch).toHaveBeenCalled())
    expect(mocks.patch.mock.calls[0]![0]).toBe(`/learning/courses/${SLUG}`)
    expect(mocks.patch.mock.calls[0]![1]).toMatchObject({ titulo: 'Vendas avançado', slug: 'vendas-avancado', categoriaId: CATEGORIES[0]!.id })
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/administracao/cursos/vendas-avancado/dados'))
  })

  it('trocar o endereço e salvar tira a sentinela antes de ir ao endereço novo: o voltar não volta ao antigo (ZC-59)', async () => {
    mocks.patch.mockImplementation(async (_url: string, body: { slug: string }) => respond(makeCourseDetail({ slug: body.slug })))
    const log: string[] = []
    mocks.replace.mockImplementation((href: string) => log.push(`replace ${href}`))
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
      log.push('back')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    tabRouter.reset(`/administracao/cursos/${SLUG}/dados`)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    // Como no app: a proteção de alterações se registra no `NavigationGuardProvider` da moldura.
    render(
      <QueryClientProvider client={client}>
        <NavigationGuardProvider>
          <CoursePage slug={SLUG} />
        </NavigationGuardProvider>
      </QueryClientProvider>,
    )
    fireEvent.change(await screen.findByRole('textbox', { name: /Endereço/ }), { target: { value: 'vendas-avancado' } })
    await waitFor(() => expect(tabRouter.push).toHaveBeenCalledWith(expect.stringContaining(`/administracao/cursos/${SLUG}/dados`)))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(log).toContain('replace /administracao/cursos/vendas-avancado/dados'))
    expect(log.filter((entry) => entry === 'back')).toHaveLength(1)
    expect(log.indexOf('back')).toBeLessThan(log.indexOf('replace /administracao/cursos/vendas-avancado/dados'))
    back.mockRestore()
  })

  it('depois de trocar o endereço a tela não pisca "Curso não encontrado" enquanto navega para o novo', async () => {
    mocks.patch.mockImplementation(async (_url: string, body: { slug: string }) => {
      // Daqui em diante o endereço antigo não existe mais (as consultas dele devolvem 404).
      mocks.course.current = null
      return respond(makeCourseDetail({ slug: body.slug }))
    })
    renderPage()
    fireEvent.change(await screen.findByRole('textbox', { name: /Endereço/ }), { target: { value: 'vendas-avancado' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/administracao/cursos/vendas-avancado/dados'))

    // O tempo real do próprio salvamento (e a invalidação) refaz a consulta do endereço antigo: 404.
    await clientRef.current!.invalidateQueries()
    await waitFor(() => expect(mocks.get.mock.calls.filter((call) => call[0] === `/learning/courses/${SLUG}`).length).toBeGreaterThanOrEqual(2))
    expect(screen.queryByText('Curso não encontrado')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Vendas básico' })).toBeTruthy()
  })

  it('curso excluído por outra pessoa continua mostrando "Curso não encontrado" quando a consulta devolve 404', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Vendas básico' })
    mocks.course.current = null
    await clientRef.current!.invalidateQueries()
    expect(await screen.findByText('Curso não encontrado')).toBeTruthy()
  })

  it('endereço inválido ou repetido aparece no próprio campo e nada é salvo', async () => {
    renderPage()
    const slug = (await screen.findByRole('textbox', { name: /Endereço/ })) as HTMLInputElement
    fireEvent.change(slug, { target: { value: 'Vendas Ruim' } })
    expect(await screen.findByText(/Use de 3 a 40 letras minúsculas/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it('curso de boas-vindas: avisa de qual curso a marca vai sair', async () => {
    mocks.course.current = makeCourseDetail({ outroBoasVindas: { id: 'x', slug: 'x', titulo: 'Comece aqui' } })
    renderPage()
    fireEvent.click(await screen.findByRole('switch', { name: /Curso de boas-vindas/ }))
    expect(await screen.findByText('Hoje é "Comece aqui". Ao salvar, a marca passa para este curso.')).toBeTruthy()
  })

  it('Título, Endereço e Categoria dividem a mesma linha; Ícone e Capa ficam lado a lado', async () => {
    renderPage()
    const title = await screen.findByRole('textbox', { name: /Título/ })
    const slug = screen.getByRole('textbox', { name: /Endereço/ })
    const category = screen.getByRole('combobox', { name: /Categoria/ })
    const row = title.closest('div.grid')!
    expect(row.contains(slug)).toBe(true)
    expect(row.contains(category)).toBe(true)
    expect(row.className).toContain('xl:grid-cols-[')
    // Coluna do endereço com mínimo (prefixo fixo + ajuda longa): em janela estreita o campo não fica sem espaço para digitar.
    expect(row.className).toContain('minmax(14rem,1.2fr)')
    // Categoria sozinha na última coluna: não ocupa a linha inteira no desktop largo (xl) e ocupa abaixo dele.
    expect(row.className).toContain('xl:[&>*:last-child]:col-span-1')
    expect(row.className).toContain('sm:[&>*:last-child]:col-span-2')

    const pair = screen.getByRole('radiogroup', { name: /Ícone/ }).closest('div.grid.md\\:grid-cols-2')!
    expect(pair.textContent).toContain('Capa')
    expect(pair.contains(screen.getByRole('button', { name: 'Enviar outra imagem' }))).toBe(true)
  })

  it('o interruptor de boas-vindas fica à esquerda, centralizado na vertical com o título e a descrição, e continua ligando', async () => {
    renderPage()
    const toggle = await screen.findByRole('switch', { name: /Curso de boas-vindas/ })
    const line = toggle.closest('div.flex.items-center')!
    expect(line.textContent).toContain('A primeira aula deste curso aparece em "Comece por aqui" no início do Aprender. Só um curso tem a marca.')
    expect(toggle.getAttribute('aria-describedby')).toContain('course-welcome-help')
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(screen.getByText('Curso de boas-vindas', { selector: 'label.font-semibold' }))
    await waitFor(() => expect(screen.getByRole('switch', { name: /Curso de boas-vindas/ }).getAttribute('aria-checked')).toBe('true'))
  })

  it('com imagem enviada oferece "Usar a da primeira aula"', async () => {
    mocks.course.current = makeCourseDetail({ capaEnviada: true })
    renderPage()
    expect(await screen.findByRole('button', { name: 'Usar a da primeira aula' })).toBeTruthy()
  })

  it('descartar volta aos valores gravados', async () => {
    renderPage()
    const title = (await screen.findByRole('textbox', { name: /Título/ })) as HTMLInputElement
    fireEvent.change(title, { target: { value: 'Outro' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(title.value).toBe('Vendas básico'))
  })
})

describe('Ações do curso por status', () => {
  it('rascunho: Publicar sem aula publicada avisa e não publica', async () => {
    mocks.course.current = makeCourseDetail({ status: 'rascunho', aulasPublicadas: 0 })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Publicar' }))
    expect(toast.error).toHaveBeenCalledWith('Publique ao menos uma aula antes de publicar o curso.')
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('rascunho: sem empresas confirma antes ("Publicar sem empresas?") e só publica com "Publicar mesmo assim"', async () => {
    mocks.course.current = makeCourseDetail({ status: 'rascunho', empresas: { todas: false, ids: [] }, perfis: ['p1'] })
    mocks.post.mockResolvedValue(respond(makeCourseDetail({ status: 'publicado' })))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Publicar' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Publicar sem empresas?')).toBeTruthy()
    expect(within(dialog).getByText('Nenhuma empresa tem acesso a este curso. Só administradores vão vê-lo.')).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Publicar mesmo assim' }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(`/learning/courses/${SLUG}/publish`))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Curso publicado. Já aparece no Aprender para os perfis com acesso.'))
  })

  it('rascunho: sem perfis pergunta "Publicar sem perfis?"', async () => {
    mocks.course.current = makeCourseDetail({ status: 'rascunho', perfis: [] })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Publicar' }))
    expect(within(await screen.findByRole('alertdialog')).getByText('Publicar sem perfis?')).toBeTruthy()
  })

  it('publicado: "Ver no Aprender" abre o curso em outra aba', async () => {
    mocks.course.current = makeCourseDetail({ status: 'publicado' })
    renderPage()
    const link = await screen.findByRole('link', { name: 'Ver no Aprender' })
    expect(link.getAttribute('href')).toBe(`/aprender/cursos/${SLUG}`)
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('arquivado: Restaurar volta para rascunho', async () => {
    mocks.course.current = makeCourseDetail({ status: 'arquivado' })
    mocks.post.mockResolvedValue(respond(makeCourseDetail({ status: 'rascunho' })))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Restaurar' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Curso restaurado como rascunho.'))
    expect(mocks.post).toHaveBeenCalledWith(`/learning/courses/${SLUG}/restore`)
  })

  async function openMenu(item: string) {
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Mais ações do curso' }), { button: 0, ctrlKey: false })
    fireEvent.click(await screen.findByRole('menuitem', { name: item }))
  }

  it('Excluir confirma com o título; com progresso fora do rascunho mostra o bloqueio e oferece arquivar', async () => {
    mocks.course.current = makeCourseDetail({ status: 'publicado' })
    renderPage()
    await openMenu('Excluir')
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Excluir curso?')).toBeTruthy()
    expect(within(dialog).getByText('"Vendas básico" e as aulas dele serão excluídos. Não dá para desfazer.')).toBeTruthy()
    cleanup()

    mocks.course.current = makeCourseDetail({ status: 'publicado', temProgresso: true })
    renderPage()
    await openMenu('Excluir')
    expect(await screen.findByText('Não dá para excluir este curso')).toBeTruthy()
    expect(screen.getByText('Este curso já tem pessoas com progresso. Arquive em vez de excluir.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Arquivar curso' })).toBeTruthy()
  })

  it('curso arquivado com progresso: o bloqueio tem só "Entendi"', async () => {
    mocks.course.current = makeCourseDetail({ status: 'arquivado', temProgresso: true })
    renderPage()
    await openMenu('Excluir')
    expect(await screen.findByRole('button', { name: 'Entendi' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Arquivar curso' })).toBeNull()
  })

  it('Arquivar confirma com o texto pedido', async () => {
    mocks.course.current = makeCourseDetail({ status: 'publicado' })
    renderPage()
    await openMenu('Arquivar')
    expect(await screen.findByText('O curso sai do Aprender. O progresso das pessoas fica guardado e volta se o curso for publicado de novo.')).toBeTruthy()
  })
})

describe('Abas do curso', () => {
  it('cada aba tem ícone à esquerda do rótulo e o contador de Aulas é filho direto da aba (centralizada por `items-center`)', async () => {
    mocks.course.current = makeCourseDetail({ aulasTotal: 3 })
    renderPage()
    await screen.findByRole('heading', { name: 'Vendas básico' })
    for (const name of ['Dados', /Aulas/, 'Acesso']) {
      const tab = screen.getByRole('tab', { name })
      expect(tab.querySelector('svg')).toBeTruthy()
      expect(tab.firstElementChild?.tagName.toLowerCase()).toBe('svg')
    }
    const counter = within(screen.getByRole('tab', { name: /Aulas/ })).getByText('3').parentElement!
    const aulas = screen.getByRole('tab', { name: /Aulas/ })
    expect(counter.parentElement).toBe(aulas)
    expect(aulas.classList.contains('items-center')).toBe(true)
  })
})

// Cenário da grade: 4 empresas (Royal Enfield fora) × 3 perfis ativos, como na referência aprovada.
const GRID_OPTIONS = {
  companies: [
    { id: 'c1', nome: 'Órbita Pneus', ativa: true },
    { id: 'c2', nome: 'McDonalds', ativa: true },
    { id: 'c3', nome: 'Royal Enfield', ativa: true },
    { id: 'c4', nome: 'Sprint Review', ativa: true },
  ],
  roles: [
    { id: 'adm', nome: 'Administrador', cor: 'vermelho', ativo: true, isAdmin: true },
    { id: 'r1', nome: 'Diretoria', cor: 'violeta', ativo: true, isAdmin: false },
    { id: 'r2', nome: 'Gerente', cor: 'azul', ativo: true, isAdmin: false },
    { id: 'r3', nome: 'Supervisor', cor: 'verde', ativo: true, isAdmin: false },
  ],
}

// Estado de cada quadrado da linha: 'granted' (vê), 'blocked' (exceção) ou 'off' (empresa ou perfil não liberado).
const cellsOf = (company: string) => Array.from(document.querySelectorAll(`[data-company-row="${company}"] [data-cell-state]`)).map((cell) => cell.getAttribute('data-cell-state'))
const row = (name: string) => screen.getByRole('checkbox', { name }).closest('tr')!

describe('Aba Acesso', () => {
  it('mostra a pergunta, a explicação e a legenda, com o link para Perfis e a nota do Administrador', async () => {
    mocks.course.current = makeCourseDetail({ empresas: { todas: false, ids: [] }, perfis: [] })
    renderPage('acesso')

    expect(await screen.findByRole('heading', { name: 'Quem pode ver este curso' })).toBeTruthy()
    expect(screen.getByText('Clique no nome de um perfil ou de uma empresa para liberar. Cada quadrado preenchido é um grupo de pessoas que verá o curso. Clique num quadrado para tirar ou devolver o acesso só naquela empresa.')).toBeTruthy()
    expect(screen.getByText('vê o curso')).toBeTruthy()
    expect(screen.getByText('bloqueado nesta empresa')).toBeTruthy()
    expect(screen.getByText('não vê')).toBeTruthy()
    expect(screen.getByText(/O Administrador sempre vê tudo/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Perfis' }).getAttribute('href')).toBe('/administracao/perfis')
    // O Administrador não vira coluna nem tem caixa: só a legenda.
    expect(screen.queryByRole('button', { name: /Administrador/ })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Administrador' })).toBeNull()
  })

  it('avisa quando nenhuma empresa ou nenhum perfil tem acesso e marca "Empresa inativa." e "inativo"', async () => {
    mocks.course.current = makeCourseDetail({ empresas: { todas: false, ids: [] }, perfis: [] })
    renderPage('acesso')

    expect(await screen.findByText('Nenhuma empresa tem acesso a este curso. Só administradores vão vê-lo.')).toBeTruthy()
    expect(screen.getByText('Nenhum perfil tem acesso a este curso. Só administradores vão vê-lo.')).toBeTruthy()
    expect(screen.getByText('Empresa inativa.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Antigo inativo' })).toBeTruthy()
    expect(screen.getByText('Desmarcado: só as empresas marcadas abaixo.')).toBeTruthy()
  })

  it('cenário da referência: 6 de 12 combinações, colunas e quadrados nas interseções certas, o resto tracejado', async () => {
    mocks.options.current = GRID_OPTIONS
    mocks.course.current = makeCourseDetail({ empresas: { todas: false, ids: ['c1', 'c2', 'c4'] }, perfis: ['r1', 'r2'] })
    renderPage('acesso')

    const summary = (await screen.findByText(/combinações/)).closest('p')!
    expect(summary.textContent).toBe('6 de 12 combinações')
    expect(screen.getByRole('button', { name: 'Diretoria' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Gerente' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Supervisor' }).getAttribute('aria-pressed')).toBe('false')
    expect(cellsOf('c1')).toEqual(['granted', 'granted', 'off'])
    expect(cellsOf('c2')).toEqual(['granted', 'granted', 'off'])
    expect(cellsOf('c3')).toEqual(['off', 'off', 'off'])
    expect(cellsOf('c4')).toEqual(['granted', 'granted', 'off'])
    expect(screen.getByRole('checkbox', { name: 'Royal Enfield' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('checkbox', { name: 'Órbita Pneus' }).getAttribute('aria-checked')).toBe('true')
    // O quadrado é só visual: a linha explica por texto para o leitor de tela.
    expect(row('Órbita Pneus').textContent).toContain('Vê o curso com os perfis: Diretoria, Gerente.')
    expect(row('Royal Enfield').textContent).toContain('Empresa não liberada.')
  })

  it('perfil inativo marcado não preenche quadrados (não dá acesso) e a linha avisa quando nenhum perfil ativo está liberado', async () => {
    mocks.course.current = makeCourseDetail({ empresas: { todas: false, ids: ['emp1'] }, perfis: ['p2'] })
    renderPage('acesso')

    await screen.findByRole('heading', { name: 'Quem pode ver este curso' })
    expect(cellsOf('emp1')).toEqual(['off', 'off'])
    expect(row('Acme').textContent).toContain('Liberada, mas nenhum perfil ativo está liberado.')
    expect((await screen.findByText(/combinações/)).closest('p')!.textContent).toBe('0 de 4 combinações')
  })

  it('clicar no nome de um perfil grava na hora, avisa e preenche a coluna (otimista)', async () => {
    mocks.course.current = makeCourseDetail({ empresas: { todas: true, ids: [] }, perfis: [] })
    mocks.patch.mockImplementation(async () => {
      mocks.course.current = makeCourseDetail({ empresas: { todas: true, ids: [] }, perfis: ['p1'] })
      return respond(mocks.course.current)
    })
    renderPage('acesso')

    fireEvent.click(await screen.findByRole('button', { name: 'Vendedor' }))

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith(`/learning/courses/${SLUG}/access`, { tipo: 'perfil', id: 'p1', marcado: true }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Vendedor passa a ver o curso.'))
    await waitFor(() => expect(cellsOf('emp1')).toEqual(['granted', 'off']))
    expect(screen.getByRole('button', { name: 'Vendedor' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('clicar no nome de uma empresa grava `empresa` com o id e preenche a linha', async () => {
    mocks.options.current = GRID_OPTIONS
    mocks.course.current = makeCourseDetail({ empresas: { todas: false, ids: [] }, perfis: ['r1'] })
    mocks.patch.mockImplementation(async () => {
      mocks.course.current = makeCourseDetail({ empresas: { todas: false, ids: ['c3'] }, perfis: ['r1'] })
      return respond(mocks.course.current)
    })
    renderPage('acesso')

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Royal Enfield' }))

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith(`/learning/courses/${SLUG}/access`, { tipo: 'empresa', id: 'c3', marcado: true }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Royal Enfield passa a ver o curso.'))
    await waitFor(() => expect(cellsOf('c3')).toEqual(['granted', 'off', 'off']))
    expect(cellsOf('c1')).toEqual(['off', 'off', 'off'])
  })

  it('com "Todas as empresas" ligada as empresas ficam marcadas e travadas, o texto muda e desmarcar grava o modo "uma a uma"', async () => {
    mocks.patch.mockResolvedValue(respond(makeCourseDetail({ empresas: { todas: false, ids: ['emp1', 'emp2'] } })))
    renderPage('acesso')
    const acme = await screen.findByRole('checkbox', { name: 'Acme' })
    expect(acme.getAttribute('aria-checked')).toBe('true')
    expect(acme.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('Marcado: todas as empresas, inclusive as cadastradas depois.')).toBeTruthy()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Todas as empresas' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith(`/learning/courses/${SLUG}/access`, { tipo: 'todas', marcado: false }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Todas as empresas deixa de ver o curso.'))
  })

  it('"Marcar todos os perfis" marca os ativos de uma vez e avisa; com todos marcados vira "Desmarcar todos os perfis" e tira todos', async () => {
    mocks.course.current = makeCourseDetail({ empresas: { todas: true, ids: [] }, perfis: [] })
    mocks.patch.mockImplementation(async (_url: string, body: { marcado: boolean }) => {
      mocks.course.current = makeCourseDetail({ empresas: { todas: true, ids: [] }, perfis: body.marcado ? ['p1'] : [] })
      return respond(mocks.course.current)
    })
    renderPage('acesso')

    fireEvent.click(await screen.findByRole('button', { name: 'Marcar todos os perfis' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith(`/learning/courses/${SLUG}/access`, { tipo: 'perfis', marcado: true }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Todos os perfis ativos passam a ver o curso.'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vendedor' }).getAttribute('aria-pressed')).toBe('true'))

    fireEvent.click(await screen.findByRole('button', { name: 'Desmarcar todos os perfis' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith(`/learning/courses/${SLUG}/access`, { tipo: 'perfis', marcado: false }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Nenhum perfil, além do Administrador, vê o curso.'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vendedor' }).getAttribute('aria-pressed')).toBe('false'))
  })

  it('"Marcar todos os perfis" é otimista: a grade e o botão mudam antes da resposta e voltam se o servidor recusa', async () => {
    mocks.course.current = makeCourseDetail({ empresas: { todas: true, ids: [] }, perfis: [] })
    let reject: (error: Error) => void = () => {}
    mocks.patch.mockImplementation(() => new Promise((_resolve, fail) => (reject = fail)))
    renderPage('acesso')

    fireEvent.click(await screen.findByRole('button', { name: 'Marcar todos os perfis' }))

    // Sem esperar a resposta: o perfil ativo já está marcado, o inativo e o Administrador não entram.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vendedor' }).getAttribute('aria-pressed')).toBe('true'))
    expect(screen.getByRole('button', { name: 'Antigo inativo' }).getAttribute('aria-pressed')).toBe('false')
    expect(cellsOf('emp1')).toEqual(['granted', 'off'])
    expect(screen.getByRole('button', { name: 'Desmarcar todos os perfis' })).toBeTruthy()

    reject(new Error('boom'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível mudar o acesso.'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vendedor' }).getAttribute('aria-pressed')).toBe('false'))
    expect(screen.getByRole('button', { name: 'Marcar todos os perfis' })).toBeTruthy()
  })

  it('se o servidor recusa, a marcação volta ao que era (coluna e linha) e avisa o erro', async () => {
    mocks.course.current = makeCourseDetail({ perfis: [] })
    mocks.patch.mockRejectedValue(new Error('boom'))
    renderPage('acesso')
    fireEvent.click(await screen.findByRole('button', { name: 'Vendedor' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível mudar o acesso.'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vendedor' }).getAttribute('aria-pressed')).toBe('false'))
    expect(cellsOf('emp1')).toEqual(['off', 'off'])
  })

  describe('exceções por empresa (quadrado = perfil numa empresa)', () => {
    // O exemplo do pedido: curso liberado para as empresas A, B e C e para os perfis 1, 2 e 3; o perfil 3 bloqueado só na B.
    const ABC = {
      companies: [
        { id: 'a', nome: 'Empresa A', ativa: true },
        { id: 'b', nome: 'Empresa B', ativa: true },
        { id: 'c', nome: 'Empresa C', ativa: true },
      ],
      roles: [
        { id: 'adm', nome: 'Administrador', cor: 'vermelho', ativo: true, isAdmin: true },
        { id: 'r1', nome: 'Perfil 1', cor: 'violeta', ativo: true, isAdmin: false },
        { id: 'r2', nome: 'Perfil 2', cor: 'azul', ativo: true, isAdmin: false },
        { id: 'r3', nome: 'Perfil 3', cor: 'verde', ativo: true, isAdmin: false },
      ],
    }
    const released = (excecoes: Array<{ empresaId: string; perfilId: string }> = []) => makeCourseDetail({ empresas: { todas: false, ids: ['a', 'b', 'c'] }, perfis: ['r1', 'r2', 'r3'], excecoes })
    const cell = (company: string, role: string) => screen.getByRole('button', { name: `${company} · ${role}` })

    it('com o curso liberado para tudo, todos os quadrados são botões "vê"; clicar no perfil 3 da empresa B grava a exceção, bloqueia só esse quadrado e avisa', async () => {
      mocks.options.current = ABC
      mocks.course.current = released()
      mocks.patch.mockImplementation(async () => {
        mocks.course.current = released([{ empresaId: 'b', perfilId: 'r3' }])
        return respond(mocks.course.current)
      })
      renderPage('acesso')

      expect(cellsOf('b')).toEqual([])
      const target = await screen.findByRole('button', { name: 'Empresa B · Perfil 3' })
      expect(cellsOf('b')).toEqual(['granted', 'granted', 'granted'])
      expect(target.getAttribute('aria-pressed')).toBe('true')
      fireEvent.click(target)

      await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith(`/learning/courses/${SLUG}/access`, { tipo: 'combinacao', empresaId: 'b', perfilId: 'r3', marcado: false }))
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Perfil 3 deixa de ver o curso em Empresa B.'))
      expect(cellsOf('b')).toEqual(['granted', 'granted', 'blocked'])
      expect(cellsOf('a')).toEqual(['granted', 'granted', 'granted'])
      expect(cellsOf('c')).toEqual(['granted', 'granted', 'granted'])
      expect(cell('Empresa B', 'Perfil 3').getAttribute('aria-pressed')).toBe('false')
      expect(row('Empresa B').textContent).toContain('Bloqueado nesta empresa: Perfil 3.')
      // Resumo: uma exceção (o número animado do "N de M" não anda no mock de Framer Motion; ele é conferido ao abrir, no teste das exceções existentes).
      expect(screen.getByTestId('access-exceptions').textContent).toBe('1 exceção')
    })

    it('clicar no quadrado bloqueado devolve o acesso (marcado: true) e a exceção some', async () => {
      mocks.options.current = ABC
      mocks.course.current = released([{ empresaId: 'b', perfilId: 'r3' }])
      mocks.patch.mockImplementation(async () => {
        mocks.course.current = released()
        return respond(mocks.course.current)
      })
      renderPage('acesso')

      const blocked = await screen.findByRole('button', { name: 'Empresa B · Perfil 3' })
      expect(blocked.getAttribute('data-cell-state')).toBe('blocked')
      fireEvent.click(blocked)

      await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith(`/learning/courses/${SLUG}/access`, { tipo: 'combinacao', empresaId: 'b', perfilId: 'r3', marcado: true }))
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Perfil 3 passa a ver o curso em Empresa B.'))
      expect(cellsOf('b')).toEqual(['granted', 'granted', 'granted'])
      expect(screen.queryByTestId('access-exceptions')).toBeNull()
    })

    it('é otimista: o quadrado bloqueia antes da resposta e volta, com toast de erro, se o servidor recusa', async () => {
      mocks.options.current = ABC
      mocks.course.current = released()
      let reject: (error: Error) => void = () => {}
      mocks.patch.mockImplementation(() => new Promise((_resolve, fail) => (reject = fail)))
      renderPage('acesso')

      fireEvent.click(await screen.findByRole('button', { name: 'Empresa B · Perfil 3' }))
      await waitFor(() => expect(cellsOf('b')).toEqual(['granted', 'granted', 'blocked']))

      reject(new Error('boom'))
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível mudar o acesso.'))
      await waitFor(() => expect(cellsOf('b')).toEqual(['granted', 'granted', 'granted']))
    })

    it('quadrado de empresa ou perfil não liberado não é botão (só tracejado com a dica)', async () => {
      mocks.options.current = ABC
      mocks.course.current = makeCourseDetail({ empresas: { todas: false, ids: ['a'] }, perfis: ['r1'] })
      renderPage('acesso')

      await screen.findByRole('heading', { name: 'Quem pode ver este curso' })
      expect(cellsOf('a')).toEqual(['granted', 'off', 'off'])
      expect(cellsOf('b')).toEqual(['off', 'off', 'off'])
      expect(screen.getAllByRole('button', { name: /^Empresa [ABC] · / })).toHaveLength(1)
      expect(document.querySelector('[data-company-row="a"] [data-cell-state="off"]')!.getAttribute('title')).toBe('Libere a empresa e o perfil para escolher')
    })

    it('tirar o perfil ou a empresa apaga as exceções dele na tela na hora; "Desmarcar todos os perfis" apaga todas', async () => {
      mocks.options.current = ABC
      mocks.course.current = released([{ empresaId: 'b', perfilId: 'r3' }, { empresaId: 'c', perfilId: 'r2' }])
      mocks.patch.mockImplementation(() => new Promise(() => {}))
      renderPage('acesso')

      expect((await screen.findByText(/combinações/)).closest('p')!.textContent).toBe('7 de 9 combinações')
      expect(screen.getByTestId('access-exceptions').textContent).toBe('2 exceções')

      fireEvent.click(screen.getByRole('button', { name: 'Perfil 3' }))
      await waitFor(() => expect(screen.getByTestId('access-exceptions').textContent).toBe('1 exceção'))

      fireEvent.click(screen.getByRole('checkbox', { name: 'Empresa C' }))
      await waitFor(() => expect(screen.queryByTestId('access-exceptions')).toBeNull())
    })

    it('exceção de "Marcar todos os perfis" não é apagada ao marcar; ao desmarcar todos, some', async () => {
      mocks.options.current = ABC
      mocks.course.current = makeCourseDetail({ empresas: { todas: true, ids: [] }, perfis: ['r1'], excecoes: [{ empresaId: 'b', perfilId: 'r1' }] })
      mocks.patch.mockImplementation(() => new Promise(() => {}))
      renderPage('acesso')

      fireEvent.click(await screen.findByRole('button', { name: 'Marcar todos os perfis' }))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Perfil 3' }).getAttribute('aria-pressed')).toBe('true'))
      expect(screen.getByTestId('access-exceptions').textContent).toBe('1 exceção')

      fireEvent.click(screen.getByRole('button', { name: 'Desmarcar todos os perfis' }))
      await waitFor(() => expect(screen.queryByTestId('access-exceptions')).toBeNull())
    })

    it('com todas as combinações bloqueadas avisa "Nenhuma combinação liberada" e o Publicar pergunta antes', async () => {
      mocks.options.current = { companies: [ABC.companies[0]!], roles: [ABC.roles[0]!, ABC.roles[1]!] }
      mocks.course.current = makeCourseDetail({ empresas: { todas: false, ids: ['a'] }, perfis: ['r1'], excecoes: [{ empresaId: 'a', perfilId: 'r1' }] })
      mocks.patch.mockResolvedValue(respond(makeCourseDetail({ status: 'publicado' })))
      renderPage('acesso')

      expect(await screen.findByText('Nenhuma combinação liberada. Só administradores vão ver este curso.')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Publicar' }))
      const dialog = await screen.findByRole('alertdialog')
      expect(within(dialog).getByText('Publicar sem nenhuma combinação liberada?')).toBeTruthy()
    })

    it('curso liberado só para uma empresa inativa: quadrados "não vê" com a dica, aviso "Nenhuma combinação liberada" e Publicar pergunta antes', async () => {
      mocks.options.current = { companies: [{ id: 'x', nome: 'Empresa X', ativa: false }], roles: [ABC.roles[0]!, ABC.roles[1]!] }
      mocks.course.current = makeCourseDetail({ empresas: { todas: false, ids: ['x'] }, perfis: ['r1'] })
      renderPage('acesso')

      expect(await screen.findByText('Nenhuma combinação liberada. Só administradores vão ver este curso.')).toBeTruthy()
      expect(cellsOf('x')).toEqual(['off'])
      expect(document.querySelector('[data-cell-state="off"]')!.getAttribute('title')).toBe('Empresa inativa: ninguém vê o curso por ela')
      expect(row('Empresa X').textContent).toContain('a empresa está inativa')
      fireEvent.click(screen.getByRole('button', { name: 'Publicar' }))
      expect(within(await screen.findByRole('alertdialog')).getByText('Publicar sem nenhuma combinação liberada?')).toBeTruthy()
    })

    it('o aviso não aparece quando há ao menos uma combinação liberada', async () => {
      mocks.options.current = ABC
      mocks.course.current = released([{ empresaId: 'b', perfilId: 'r3' }])
      renderPage('acesso')

      await screen.findByRole('heading', { name: 'Quem pode ver este curso' })
      expect(screen.queryByText('Nenhuma combinação liberada. Só administradores vão ver este curso.')).toBeNull()
    })
  })

  it('sem perfil (além do Administrador) ou sem empresa mostra o estado vazio explicando o que cadastrar', async () => {
    mocks.options.current = { ...GRID_OPTIONS, roles: GRID_OPTIONS.roles.filter((role) => role.isAdmin) }
    renderPage('acesso')
    expect(await screen.findByText('Ainda não há o que liberar')).toBeTruthy()
    expect(screen.getByText('Cadastre um perfil (além do Administrador) para escolher quem vê o curso.')).toBeTruthy()
    cleanup()

    mocks.options.current = { ...GRID_OPTIONS, companies: [] }
    renderPage('acesso')
    expect(await screen.findByText('Cadastre uma empresa para escolher quem vê o curso.')).toBeTruthy()
  })
})

describe('Aba Aulas', () => {
  it('curso sem aulas mostra o envio direto "Vídeo da primeira aula" com o texto pedido', async () => {
    renderPage('aulas')
    expect(await screen.findByText('Vídeo da primeira aula')).toBeTruthy()
    expect(screen.getByText('Cada aula é um vídeo MP4 de até 500 MB. A duração e a capa saem do vídeo; depois você completa título, descrição e capítulos.')).toBeTruthy()
    expect(screen.getByText('Só aulas publicadas aparecem no Aprender. A ordem abaixo é a ordem do curso.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Nova aula' })).toBeTruthy()
  })

  it('lista as aulas com número, título, telas ou "Sem vídeo" e status', async () => {
    mocks.course.current = makeCourseDetail({ aulasTotal: 2 })
    mocks.lessons.current = [
      makeLesson({ id: 'l1', titulo: 'Primeira', status: 'publicada', telas: ['/funil'] }),
      makeLesson({ id: 'l2', titulo: 'Segunda', video: null, videoUrl: null, capaUrl: null, status: 'rascunho' }),
    ]
    renderPage('aulas')
    const first = (await screen.findByText('Primeira')).closest('button')!
    expect(first.textContent).toContain('Funil')
    expect(first.textContent).toContain('01:35')
    expect(first.textContent).toContain('Publicada')
    const second = screen.getByText('Segunda').closest('button')!
    expect(second.textContent).toContain('Sem vídeo')
    expect(second.textContent).toContain('Rascunho')
    expect(screen.queryByText('Vídeo da primeira aula')).toBeNull()
  })
})
