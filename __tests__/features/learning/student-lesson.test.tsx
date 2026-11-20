/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast } from 'sonner'
import { httpError, makeLessonDetail, makeStudentCourse, makeStudentLesson, progressOf, respond } from '../../helpers/learning-student-fixtures'
import { studentKeys } from '@/features/learning/hooks/learning-keys'
import { makeCatalog } from '../../helpers/learning-student-fixtures'
import type { StudentCatalogDto, StudentLessonDetailDto, StudentLessonDto } from '@/features/learning/student-types'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ usePathname: () => '/aprender/cursos/vendas/aulas/l1', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: mocks.post, put: mocks.put, patch: vi.fn(), delete: vi.fn() }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})

import { StudentLessonPage } from '@/features/learning/components/student/StudentLessonPage'

const SLUG = 'vendas'
const lesson = (id: string, ordem: number, extra: Partial<StudentLessonDto> = {}) =>
  makeStudentLesson({ id, ordem, titulo: `Aula ${ordem}`, cursoSlug: SLUG, descricao: `Descrição da aula ${ordem}`, duracaoSegundos: 100, ...extra })

let detail: StudentLessonDetailDto
let fetchMock: ReturnType<typeof vi.fn>

function build(aulas: StudentLessonDto[], current: string, extra: Partial<StudentLessonDetailDto> = {}) {
  const course = makeStudentCourse({ slug: SLUG, titulo: 'Vendas no dia a dia' }, aulas)
  detail = makeLessonDetail(course, current, extra)
}

function renderLesson(aulaId = 'l1', existing?: QueryClient) {
  mocks.get.mockImplementation(async (url: string) => {
    if (url === `/learning/me/courses/${SLUG}/lessons/${aulaId}`) return respond(detail)
    throw httpError(404)
  })
  const client = existing ?? new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const view = render(
    <QueryClientProvider client={client}>
      <StudentLessonPage slug={SLUG} aulaId={aulaId} />
    </QueryClientProvider>,
  )
  return { ...view, client }
}

/** O `<video>` do happy-dom não tem tempo próprio: o teste controla `currentTime` como o navegador faria. */
function mediaTime(video: HTMLVideoElement, initial = 0) {
  let time = initial
  Object.defineProperty(video, 'currentTime', { configurable: true, get: () => time, set: (value: number) => void (time = value) })
  Object.defineProperty(video, 'play', { configurable: true, value: vi.fn(() => Promise.resolve()) })
  return { set: (value: number) => (time = value), get: () => time }
}

/** Captura o intervalo criado por `play` (o relógio real não corre no teste) e devolve como disparar um "tick" de 10 s. */
function playCapturingInterval(video: HTMLVideoElement) {
  let tick: () => void = () => undefined
  const set = vi.spyOn(globalThis, 'setInterval').mockImplementation(((callback: () => void) => {
    tick = callback
    return 99
  }) as never)
  const clear = vi.spyOn(globalThis, 'clearInterval')
  fireEvent.play(video)
  set.mockRestore()
  return { tick: () => tick(), cleared: () => clear.mock.calls.some(([id]) => id === 99) }
}

const getVideo = async () => (await screen.findByLabelText(/Vídeo da aula/)) as HTMLVideoElement
const putCalls = () => mocks.put.mock.calls.map(([url, body]) => ({ url, body }))

beforeEach(() => {
  vi.clearAllMocks()
  fetchMock = vi.fn(() => Promise.resolve(new Response('{}')))
  vi.stubGlobal('fetch', fetchMock)
  mocks.put.mockImplementation(async (_url: string, body: { posicaoSegundos: number; maisAdianteSegundos: number }) => respond(progressOf(body)))
  mocks.post.mockImplementation(async (url: string) => respond(progressOf({ concluida: url.endsWith('/complete'), concluidaEm: url.endsWith('/complete') ? '2026-11-05T10:00:00.000Z' : null })))
  build([lesson('l1', 1), lesson('l2', 2)], 'l1')
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('tela Aula', () => {
  it('player com controles, título, descrição, "O que você vai aprender" e as aulas do curso com a atual marcada', async () => {
    renderLesson()
    const video = await getVideo()
    expect(video.getAttribute('src')).toBe('https://signed.test/v.mp4')
    expect(video.hasAttribute('controls')).toBe(true)
    expect(screen.getByRole('heading', { level: 1, name: 'Aula 1' })).toBeTruthy()
    expect(screen.getByText('Descrição da aula 1')).toBeTruthy()
    const learn = screen.getByRole('region', { name: 'O que você vai aprender' })
    expect(within(learn).getByText('Mover um cartão')).toBeTruthy()
    const list = screen.getByRole('list', { name: 'Aulas do curso' })
    const links = within(list).getAllByRole('link')
    expect(links[0]!.getAttribute('aria-current')).toBe('true')
    expect(links[1]!.getAttribute('aria-current')).toBeNull()
    // o menu da aula continua compacto: sem descrição, com a duração abaixo do título
    expect(within(list).queryByText('Descrição da aula 1')).toBeNull()
    expect(within(links[0]!).getByText('1 min')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Capítulos' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Próxima aula' }).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/l2')
  })

  it('na última aula o link é "Ver outros cursos"', async () => {
    build([lesson('l1', 1), lesson('l2', 2)], 'l2')
    renderLesson('l2')
    await getVideo()
    expect(screen.getByRole('link', { name: 'Ver outros cursos' }).getAttribute('href')).toBe('/aprender/cursos')
    expect(screen.queryByRole('link', { name: 'Próxima aula' })).toBeNull()
  })

  it('aula inexistente, de outro curso ou de curso não liberado: a mesma página "não encontrado"', async () => {
    mocks.get.mockRejectedValue(httpError(404, 'Conteúdo não encontrado'))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <StudentLessonPage slug="oculto" aulaId="x" />
      </QueryClientProvider>,
    )
    expect(await screen.findByText('Conteúdo não encontrado')).toBeTruthy()
    expect(screen.queryByLabelText(/Vídeo da aula/)).toBeNull()
  })

  it('aula sem arquivo de vídeo: "Vídeo indisponível" com a orientação', async () => {
    build([lesson('l1', 1)], 'l1', { videoUrl: null })
    renderLesson()
    expect(await screen.findByText('Vídeo indisponível')).toBeTruthy()
    expect(screen.getByText('O arquivo desta aula não foi encontrado. Fale com o administrador do Zaturno.')).toBeTruthy()
    expect(screen.queryByLabelText(/Vídeo da aula/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Marcar como concluída' })).toBeTruthy()
  })
})

describe('retomada do vídeo', () => {
  it('retoma de onde parou (depois dos 5 s) e oferece "Assistir do início", que volta ao começo e some', async () => {
    build([lesson('l1', 1, { progresso: progressOf({ posicaoSegundos: 42, maisAdianteSegundos: 60 }) })], 'l1')
    renderLesson()
    const video = await getVideo()
    const time = mediaTime(video)
    fireEvent.loadedMetadata(video)
    expect(time.get()).toBe(42)
    expect(screen.getByText(/Retomando de onde você parou \(00:42\)/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Assistir do início' }))
    expect(time.get()).toBe(0)
    expect(screen.queryByRole('button', { name: 'Assistir do início' })).toBeNull()
  })

  it.each([
    ['nos primeiros 5 segundos', progressOf({ posicaoSegundos: 4, maisAdianteSegundos: 4 })],
    ['nos últimos 10 segundos', progressOf({ posicaoSegundos: 95, maisAdianteSegundos: 95 })],
    ['em aula concluída', progressOf({ posicaoSegundos: 50, maisAdianteSegundos: 100, concluida: true })],
  ])('não retoma %s: começa do início, sem a opção', async (_name, progresso) => {
    build([lesson('l1', 1, { progresso })], 'l1')
    renderLesson()
    const video = await getVideo()
    const time = mediaTime(video)
    fireEvent.loadedMetadata(video)
    expect(time.get()).toBe(0)
    expect(screen.queryByRole('button', { name: 'Assistir do início' })).toBeNull()
  })
})

describe('capítulos', () => {
  const chapters = [
    { titulo: 'Abertura', inicioSegundos: 0 },
    { titulo: 'Funil', inicioSegundos: 30 },
    { titulo: 'Encerramento', inicioSegundos: 80 },
  ]

  it('clicar leva o vídeo ao momento e toca; o capítulo atual fica marcado enquanto o vídeo avança', async () => {
    build([lesson('l1', 1)], 'l1', { capitulos: chapters })
    renderLesson()
    const video = await getVideo()
    const time = mediaTime(video)
    const region = screen.getByRole('region', { name: 'Capítulos' })
    const buttons = within(region).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['00:00Abertura', '00:30Funil', '01:20Encerramento'])

    fireEvent.click(buttons[1]!)
    expect(time.get()).toBe(30)
    expect((video.play as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1)
    fireEvent.timeUpdate(video)
    expect(buttons[1]!.getAttribute('aria-current')).toBe('true')
    time.set(85)
    fireEvent.timeUpdate(video)
    await waitFor(() => expect(buttons[2]!.getAttribute('aria-current')).toBe('true'))
    expect(buttons[1]!.getAttribute('aria-current')).toBeNull()
  })
})

describe('gravação do progresso', () => {
  it('grava a cada 10 segundos tocando, ao pausar e ao terminar; só o ponto mais adiante cresce', async () => {
    renderLesson()
    const video = await getVideo()
    const time = mediaTime(video)

    time.set(3)
    const clock = playCapturingInterval(video)
    time.set(13)
    act(() => clock.tick())
    await waitFor(() => expect(putCalls()).toHaveLength(1))
    expect(putCalls()[0]).toEqual({ url: '/learning/me/progress/l1', body: { posicaoSegundos: 13, maisAdianteSegundos: 13 } })

    time.set(20)
    fireEvent.pause(video)
    await waitFor(() => expect(putCalls()).toHaveLength(2))
    expect(putCalls()[1]!.body).toEqual({ posicaoSegundos: 20, maisAdianteSegundos: 20 })

    time.set(5) // voltou o vídeo
    fireEvent.pause(video)
    await waitFor(() => expect(putCalls()).toHaveLength(3))
    expect(putCalls()[2]!.body).toEqual({ posicaoSegundos: 5, maisAdianteSegundos: 20 })

    fireEvent.ended(video)
    await Promise.resolve()
    expect(putCalls()).toHaveLength(3) // mesma posição já gravada: sem gravação repetida
  })

  it('o intervalo para ao pausar: o relógio deixa de gravar', async () => {
    renderLesson()
    const video = await getVideo()
    const time = mediaTime(video)
    time.set(12)
    const clock = playCapturingInterval(video)
    fireEvent.pause(video)
    await waitFor(() => expect(putCalls()).toHaveLength(1))
    expect(clock.cleared()).toBe(true)
  })

  it('abrir a aula e sair sem tocar não grava nada', async () => {
    build([lesson('l1', 1, { progresso: progressOf({ posicaoSegundos: 42, maisAdianteSegundos: 60 }) })], 'l1')
    const view = renderLesson()
    await getVideo()
    view.unmount()
    expect(mocks.put).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ao sair da página manda a última posição (fetch keepalive) com a posição conhecida', async () => {
    const view = renderLesson()
    const video = await getVideo()
    const time = mediaTime(video)
    time.set(33)
    fireEvent.play(video)
    fireEvent.timeUpdate(video)
    view.unmount()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/learning/me/progress/l1')
    expect(init).toMatchObject({ method: 'PUT', keepalive: true })
    expect(JSON.parse(String(init.body))).toEqual({ posicaoSegundos: 33, maisAdianteSegundos: 33 })
  })

  it('quando o servidor conclui a aula sozinha (90%) aparece o aviso com a próxima aula e o botão vira "Desmarcar conclusão"', async () => {
    mocks.put.mockImplementation(async (_url: string, body: object) => respond(progressOf({ ...body, concluida: true, concluidaEm: '2026-11-05T10:00:00.000Z' })))
    renderLesson()
    const video = await getVideo()
    const time = mediaTime(video)
    time.set(95)
    fireEvent.play(video)
    fireEvent.pause(video)
    const notice = await screen.findByRole('status')
    expect(notice.textContent).toContain('Aula concluída! Próxima aula: Aula 2')
    expect(within(notice).getByRole('link', { name: 'Próxima aula' }).getAttribute('href')).toBe('/aprender/cursos/vendas/aulas/l2')
    expect(screen.getByRole('button', { name: 'Desmarcar conclusão' })).toBeTruthy()
  })

  it('reabrir a aula depois de assistir retoma de onde parou, mesmo com o cache da consulta (sem esperar o servidor)', async () => {
    const first = renderLesson()
    first.client.setQueryData(studentKeys.catalog(), makeCatalog([detail.curso]))
    const video = await getVideo()
    const time = mediaTime(video)
    time.set(42)
    fireEvent.play(video)
    fireEvent.timeUpdate(video)
    first.unmount()

    // O cache guardou a posição e as consultas ficaram velhas (refazem ao voltar), inclusive o catálogo do menu e dos cartões.
    const catalog = first.client.getQueryData<StudentCatalogDto>(studentKeys.catalog())!
    expect(catalog.cursos[0]!.aulas[0]!.progresso).toMatchObject({ posicaoSegundos: 42, maisAdianteSegundos: 42, concluida: false })
    expect(first.client.getQueryState(studentKeys.catalog())?.isInvalidated).toBe(true)

    // O servidor ainda devolve o progresso antigo (a gravação ao sair pode não ter chegado): o player usa o cache.
    renderLesson('l1', first.client)
    const again = await getVideo()
    const retime = mediaTime(again)
    fireEvent.loadedMetadata(again)
    expect(retime.get()).toBe(42)
    expect(screen.getByRole('button', { name: 'Assistir do início' })).toBeTruthy()
  })

  it('quem nunca tocou o vídeo não altera o cache ao sair', async () => {
    const first = renderLesson()
    first.client.setQueryData(studentKeys.catalog(), makeCatalog([detail.curso]))
    await getVideo()
    first.unmount()
    expect(first.client.getQueryData<StudentCatalogDto>(studentKeys.catalog())!.cursos[0]!.aulas[0]!.progresso).toBeNull()
    expect(first.client.getQueryState(studentKeys.catalog())?.isInvalidated).toBe(false)
  })

  it('aula que já estava concluída não mostra o aviso ao gravar a posição de novo', async () => {
    build([lesson('l1', 1, { progresso: progressOf({ concluida: true, maisAdianteSegundos: 100, posicaoSegundos: 100 }) })], 'l1')
    mocks.put.mockImplementation(async (_url: string, body: object) => respond(progressOf({ ...body, concluida: true })))
    renderLesson()
    const video = await getVideo()
    const time = mediaTime(video)
    time.set(10)
    fireEvent.play(video)
    fireEvent.pause(video)
    await waitFor(() => expect(mocks.put).toHaveBeenCalled())
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('"Marcar como concluída" / "Desmarcar conclusão"', () => {
  it('é otimista: o botão muda na hora e o aviso aparece; desmarcar tira o aviso', async () => {
    let release: (value: unknown) => void = () => undefined
    mocks.post.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
    renderLesson()
    await getVideo()
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como concluída' }))
    expect(await screen.findByRole('button', { name: /Desmarcar conclusão/ })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Aula concluída! Próxima aula: Aula 2')
    await act(async () => release(respond(progressOf({ concluida: true, concluidaEm: '2026-11-05T10:00:00.000Z' }))))
    expect(mocks.post).toHaveBeenCalledWith('/learning/me/progress/l1/complete')

    // Enquanto grava o botão fica ocupado e ignora novos cliques; depois volta a responder.
    await waitFor(() => expect(screen.getByRole('button', { name: /Desmarcar conclusão/ }).getAttribute('aria-busy')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: /Desmarcar conclusão/ }))
    expect(await screen.findByRole('button', { name: /Marcar como concluída/ })).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect(mocks.post).toHaveBeenLastCalledWith('/learning/me/progress/l1/uncomplete')
  })

  it('na última aula do curso o aviso diz "Aula concluída! Você terminou este curso."', async () => {
    build([lesson('l1', 1, { progresso: progressOf({ concluida: true }) }), lesson('l2', 2)], 'l2')
    renderLesson('l2')
    await getVideo()
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como concluída' }))
    const notice = await screen.findByRole('status')
    expect(notice.textContent).toContain('Aula concluída! Você terminou este curso.')
    expect(within(notice).getByRole('link', { name: 'Ver outros cursos' })).toBeTruthy()
  })

  it('se o servidor recusar, volta ao que estava (sem aviso) e mostra o toast de erro', async () => {
    mocks.post.mockRejectedValueOnce(httpError(500))
    renderLesson()
    await getVideo()
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como concluída' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível atualizar a aula. Tente novamente.'))
    expect(await screen.findByRole('button', { name: 'Marcar como concluída' })).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Desmarcar conclusão' })).toBeNull()
  })

  it('a conclusão aparece também na lista de aulas do curso (Concluída)', async () => {
    renderLesson()
    await getVideo()
    const list = screen.getByRole('list', { name: 'Aulas do curso' })
    expect(within(within(list).getAllByRole('link')[0]!).getByText('Não iniciada')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como concluída' }))
    await waitFor(() => expect(within(within(list).getAllByRole('link')[0]!).getByText('Concluída')).toBeTruthy())
  })
})

describe('URL assinada expirada', () => {
  it('no erro de carregamento pede uma URL nova e volta à posição em que estava', async () => {
    renderLesson()
    const video = await getVideo()
    const time = mediaTime(video)
    time.set(47)
    mocks.get.mockImplementation(async () => respond({ ...detail, videoUrl: 'https://signed.test/v.mp4?renovada' }))
    fireEvent.error(video)
    await waitFor(() => expect(video.getAttribute('src')).toBe('https://signed.test/v.mp4?renovada'))
    time.set(0) // o navegador recarrega do início
    fireEvent.loadedMetadata(video)
    expect(time.get()).toBe(47)
    expect(screen.queryByText('Vídeo indisponível')).toBeNull()
  })

  it('dois erros seguidos (arquivo realmente ausente) mostram "Vídeo indisponível"', async () => {
    renderLesson()
    const video = await getVideo()
    mocks.get.mockImplementation(async () => respond({ ...detail, videoUrl: 'https://signed.test/v.mp4?outra' }))
    fireEvent.error(video)
    await waitFor(() => expect(video.getAttribute('src')).toBe('https://signed.test/v.mp4?outra'))
    fireEvent.error(video)
    expect(await screen.findByText('Vídeo indisponível')).toBeTruthy()
  })

  it('renovação sem URL (aula sem arquivo agora) mostra "Vídeo indisponível"', async () => {
    renderLesson()
    const video = await getVideo()
    mocks.get.mockImplementation(async () => respond({ ...detail, videoUrl: null }))
    fireEvent.error(video)
    expect(await screen.findByText('Vídeo indisponível')).toBeTruthy()
  })

  it('curso retirado durante a aula: a renovação dá 404 e a tela vira "não encontrado"', async () => {
    renderLesson()
    const video = await getVideo()
    mocks.get.mockRejectedValue(httpError(404))
    fireEvent.error(video)
    expect(await screen.findByText('Conteúdo não encontrado')).toBeTruthy()
  })
})
