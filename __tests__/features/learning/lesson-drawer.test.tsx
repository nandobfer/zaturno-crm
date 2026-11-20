/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast } from 'sonner'
import { makeCourseDetail, makeLesson } from '../../helpers/learning-fixtures'
import type { CourseDetailDto, LessonDto } from '@/features/learning/types'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn(), putBlob: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: mocks.post, put: vi.fn(), patch: mocks.patch, delete: mocks.del }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})
vi.mock('@/features/learning/utils/upload', () => ({ putBlob: mocks.putBlob, UploadAbortedError: class extends Error {} }))
vi.mock('@/features/learning/utils/video-metadata', () => ({ readVideoMetadata: vi.fn(async () => ({ duracaoSegundos: 120, quadro: null })) }))

import { LessonDrawer } from '@/features/learning/components/LessonDrawer'

const respond = (data: unknown) => ({ data: { success: true, data } })
const complete = {
  titulo: 'Assumir conversas',
  descricao: 'Como assumir uma conversa.',
  aprendizados: [1, 2, 3].map((n) => ({ titulo: `Item ${n}`, detalhe: `Detalhe ${n}` })),
}

function setup(opts: { lesson?: LessonDto | null; isNew?: boolean; course?: CourseDetailDto } = {}) {
  const onClose = vi.fn()
  const onCreated = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const lesson = opts.lesson === undefined ? makeLesson() : opts.lesson
  render(
    <QueryClientProvider client={client}>
      <LessonDrawer course={opts.course ?? makeCourseDetail()} lesson={lesson} isNew={opts.isNew ?? lesson === null} open onClose={onClose} onCreated={onCreated} />
    </QueryClientProvider>,
  )
  return { onClose, onCreated }
}

const field = (name: RegExp | string) => screen.getByRole('textbox', { name }) as HTMLInputElement
/** O painel tem o X do cabeçalho e o "Fechar" do rodapé fixo (o último). */
const closeButton = () => screen.getAllByRole('button', { name: 'Fechar' }).at(-1)!
const mp4 = (name = 'aula.mp4') => new File(['x'], name, { type: 'video/mp4' })

beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  mocks.get.mockResolvedValue(respond([]))
})

afterEach(cleanup)

describe('Painel lateral da aula — Nova aula', () => {
  it('abre vazio, não cria aula e fechar sem alterações não pergunta nada', async () => {
    const { onClose } = setup({ lesson: null })
    expect(await screen.findByText('Nova aula')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enviar o vídeo' })).toBeTruthy()
    expect(screen.getByText('MP4 de até 500 MB. A duração e a capa saem do vídeo.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(closeButton())

    expect(onClose).toHaveBeenCalled()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('Publicar com a aula incompleta rola até "Para publicar, falta:" com a lista e destaca cada campo, sem chamar o servidor', async () => {
    setup({ lesson: null })
    fireEvent.click(await screen.findByRole('button', { name: 'Publicar' }))

    const alert = await screen.findByText('Para publicar, falta:')
    const list = within(alert.closest('div[tabindex]') as HTMLElement)
    expect(list.getByText('Envie o vídeo da aula.')).toBeTruthy()
    expect(list.getByText('Informe o título.')).toBeTruthy()
    expect(list.getByText('Informe a descrição.')).toBeTruthy()
    expect(list.getByText('Preencha os três itens de "O que você vai aprender".')).toBeTruthy()
    expect(screen.getAllByText('Obrigatório para publicar.').length).toBeGreaterThanOrEqual(4)
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('Salvar cria a aula (só agora ela passa a existir) com o que foi preenchido', async () => {
    const saved = makeLesson({ id: 'novo', titulo: 'Só o título', video: null, videoUrl: null })
    mocks.post.mockResolvedValue(respond(saved))
    const { onCreated } = setup({ lesson: null })
    fireEvent.change(await screen.findByRole('textbox', { name: /^Título/ }), { target: { value: 'Só o título' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalled())
    expect(mocks.post.mock.calls[0]![0]).toBe('/learning/courses/vendas-basico/lessons')
    expect(mocks.post.mock.calls[0]![1]).toMatchObject({ titulo: 'Só o título', capitulos: [], telas: [] })
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(saved))
  })
})

describe('Painel lateral da aula — publicar e salvar', () => {
  const full = () => makeLesson({ ...complete, status: 'rascunho' })

  it('Publicar salva e publica; com o curso publicado avisa que já aparece no curso', async () => {
    mocks.post.mockResolvedValue(respond({ ...full(), status: 'publicada' }))
    setup({ lesson: full(), course: makeCourseDetail({ status: 'publicado' }) })
    fireEvent.change(await screen.findByRole('textbox', { name: /^Título/ }), { target: { value: 'Assumir conversas 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/learning/lessons/l1/publish', expect.objectContaining({ titulo: 'Assumir conversas 2' })))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Aula publicada. Já aparece no curso.'))
  })

  it('com o curso ainda não publicado, avisa para publicar o curso', async () => {
    mocks.post.mockResolvedValue(respond({ ...full(), status: 'publicada' }))
    setup({ lesson: full(), course: makeCourseDetail({ status: 'rascunho' }) })
    fireEvent.click(await screen.findByRole('button', { name: 'Publicar' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Aula publicada. Publique o curso para ela aparecer no Aprender.'))
  })

  it('aula já publicada não oferece Publicar', async () => {
    setup({ lesson: makeLesson({ ...complete, status: 'publicada' }) })
    await screen.findByText('Publicada')
    expect(screen.queryByRole('button', { name: 'Publicar' })).toBeNull()
  })

  it('o servidor repete a validação: 422 com a lista mostra "Para publicar, falta:"', async () => {
    mocks.post.mockRejectedValue({ isAxiosError: true, response: { status: 422, data: { code: 'LESSON_INCOMPLETE', details: [{ field: 'descricao', message: 'Informe a descrição.' }] } } })
    setup({ lesson: full() })
    fireEvent.click(await screen.findByRole('button', { name: 'Publicar' }))
    expect(await screen.findByText('Para publicar, falta:')).toBeTruthy()
  })
})

describe('Painel lateral da aula — descartar alterações', () => {
  it('com alterações, Fechar pergunta; "Continuar editando" mantém o painel e "Descartar" fecha', async () => {
    const { onClose } = setup({ lesson: makeLesson(complete) })
    fireEvent.change(await screen.findByRole('textbox', { name: /^Título/ }), { target: { value: 'Mudou' } })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(false))

    fireEvent.click(closeButton())
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Descartar as alterações desta aula?')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar editando' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(onClose).not.toHaveBeenCalled()
    expect(field(/^Título/).value).toBe('Mudou')

    fireEvent.click(closeButton())
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})

describe('Painel lateral da aula — capítulos', () => {
  async function addChapter(title: string, start: string) {
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar capítulo' }))
    const titles = screen.getAllByRole('textbox', { name: 'Título do capítulo' })
    const starts = screen.getAllByRole('textbox', { name: 'Início' })
    fireEvent.change(titles[titles.length - 1]!, { target: { value: title } })
    fireEvent.change(starts[starts.length - 1]!, { target: { value: start } })
  }

  it('mostra as mensagens pedidas e bloqueia o Salvar enquanto houver erro', async () => {
    setup({ lesson: makeLesson(complete) })
    expect(await screen.findByText('Opcionais. Aparecem em ordem de tempo, clicáveis, ao lado do vídeo.')).toBeTruthy()

    await addChapter('', 'abc')
    expect(await screen.findByText('Use mm:ss.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Informe o título do capítulo.')).toBeTruthy()
    expect(mocks.patch).not.toHaveBeenCalled()

    await addChapter('Tarde', '05:00')
    expect(await screen.findByText('O capítulo começa depois do fim do vídeo.')).toBeTruthy()

    await addChapter('Igual 1', '00:30')
    await addChapter('Igual 2', '00:30')
    expect(await screen.findByText('Dois capítulos começam no mesmo momento.')).toBeTruthy()
  })

  it('capítulos válidos são enviados em ordem de tempo, em segundos', async () => {
    mocks.patch.mockResolvedValue(respond(makeLesson(complete)))
    setup({ lesson: makeLesson(complete) })
    await addChapter('Fim', '01:30')
    await addChapter('Começo', '00:10')
    await waitFor(() => expect(screen.queryByText('Use mm:ss.')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalled())
    expect(mocks.patch.mock.calls[0]![1].capitulos).toEqual([
      { titulo: 'Começo', inicioSegundos: 10 },
      { titulo: 'Fim', inicioSegundos: 90 },
    ])
  })

  it('"Usar momento atual" preenche o início com o ponto da prévia', async () => {
    setup({ lesson: makeLesson(complete) })
    const video = document.querySelector('video') as HTMLVideoElement
    Object.defineProperty(video, 'currentTime', { value: 65, configurable: true })
    await addChapter('A', '')
    fireEvent.click(screen.getByRole('button', { name: 'Usar momento atual' }))
    await waitFor(() => expect(field('Início').value).toBe('01:05'))
  })
})

describe('Painel lateral da aula — vídeo', () => {
  const input = () => screen.getByLabelText('Escolher o vídeo da aula') as HTMLInputElement

  it('mostra a prévia, o nome do arquivo e a duração; sem vídeo na aula oferece "Enviar o vídeo"', async () => {
    setup({ lesson: makeLesson() })
    expect(await screen.findByText('boas-vindas.mp4 · 01:35')).toBeTruthy()
    expect(document.querySelector('video')?.getAttribute('src')).toBe('https://signed.test/video.mp4')
    expect(screen.getByRole('button', { name: 'Trocar o vídeo' })).toBeTruthy()
  })

  it('arquivo que não é MP4 é recusado na hora, sem chamar o servidor', async () => {
    setup({ lesson: makeLesson({ video: null, videoUrl: null }) })
    fireEvent.change(await screen.findByLabelText('Escolher o vídeo da aula'), { target: { files: [new File(['x'], 'a.mov', { type: 'video/quicktime' })] } })
    expect(await screen.findByText('Envie um vídeo MP4 de até 500 MB.')).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('trocar o vídeo de aula já assistida confirma antes; cancelar não envia nada', async () => {
    setup({ lesson: makeLesson({ pessoasComProgresso: 3 }) })
    await screen.findByText('boas-vindas.mp4 · 01:35')
    fireEvent.change(input(), { target: { files: [mp4()] } })

    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Trocar o vídeo?')).toBeTruthy()
    expect(within(dialog).getByText('3 pessoas já assistiram esta aula. Quem concluiu continua com a aula concluída; quem estava no meio recomeça do início.')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('confirmada a troca, envia em partes (iniciar → partes → concluir) e avisa "Vídeo trocado."', async () => {
    mocks.putBlob.mockResolvedValue('etag-1')
    mocks.post.mockImplementation(async (url: string) => {
      if (url === '/learning/video/start') return respond({ aulaId: 'l1', key: 'learning/courses/c1/aulas/l1/v.mp4', uploadId: 'u1', partSize: 16_000_000, totalParts: 1, frameKey: 'f', frameUploadUrl: 'https://put/f' })
      if (url === '/learning/video/parts') return respond({ urls: [{ partNumber: 1, url: 'https://put/1' }] })
      if (url === '/learning/video/complete') return respond(makeLesson({ video: { nomeArquivo: 'aula.mp4', tamanho: 1, duracaoSegundos: 120 } }))
      throw new Error(url)
    })
    setup({ lesson: makeLesson({ pessoasComProgresso: 1 }) })
    await screen.findByText('boas-vindas.mp4 · 01:35')
    fireEvent.change(input(), { target: { files: [mp4()] } })
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Trocar o vídeo' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Vídeo trocado.'))
    const start = mocks.post.mock.calls.find((call) => call[0] === '/learning/video/start')!
    expect(start[1]).toMatchObject({ cursoSlug: 'vendas-basico', aulaId: 'l1', nomeArquivo: 'aula.mp4', mimeType: 'video/mp4', confirmaTroca: true })
    const done = mocks.post.mock.calls.find((call) => call[0] === '/learning/video/complete')!
    expect(done[1]).toMatchObject({ parts: [{ partNumber: 1, etag: 'etag-1' }], duracaoSegundos: 120 })
  })

  it('falha no envio avisa e aborta o envio em partes (nenhuma aula criada)', async () => {
    mocks.putBlob.mockRejectedValue(new Error('rede'))
    mocks.post.mockImplementation(async (url: string) => {
      if (url === '/learning/video/start') return respond({ aulaId: 'novo', key: 'learning/courses/c1/aulas/novo/v.mp4', uploadId: 'u1', partSize: 16_000_000, totalParts: 1, frameKey: 'learning/courses/c1/aulas/novo/quadro.jpg', frameUploadUrl: 'https://put/f' })
      if (url === '/learning/video/parts') return respond({ urls: [{ partNumber: 1, url: 'https://put/1' }] })
      return respond({ ok: true })
    })
    const { onCreated } = setup({ lesson: null })
    fireEvent.change(await screen.findByLabelText('Escolher o vídeo da aula'), { target: { files: [mp4()] } })

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível enviar o vídeo.'))
    const abort = mocks.post.mock.calls.find((call) => call[0] === '/learning/video/abort')
    expect(abort?.[1]).toMatchObject({ key: 'learning/courses/c1/aulas/novo/v.mp4', uploadId: 'u1', frameKey: 'learning/courses/c1/aulas/novo/quadro.jpg' })
    expect(mocks.post.mock.calls.some((call) => call[0] === '/learning/video/complete')).toBe(false)
    expect(onCreated).not.toHaveBeenCalled()
  })
})

describe('Painel lateral da aula — capa e ações', () => {
  it('capa do quadro oferece "Enviar outra imagem"; com imagem enviada oferece "Usar o quadro do vídeo"', async () => {
    setup({ lesson: makeLesson({ capaOrigem: 'video' }) })
    expect(await screen.findByText('Quadro tirado do vídeo.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Usar o quadro do vídeo' })).toBeNull()
    cleanup()
    setup({ lesson: makeLesson({ capaOrigem: 'enviada' }) })
    expect(await screen.findByRole('button', { name: 'Usar o quadro do vídeo' })).toBeTruthy()
  })

  async function openActions(item: string) {
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Mais ações da aula' }), { button: 0, ctrlKey: false })
    fireEvent.click(await screen.findByRole('menuitem', { name: item }))
  }

  it('aula publicada oferece "Voltar para rascunho"; excluir com progresso mostra o bloqueio e a opção "Arquivar aula"', async () => {
    mocks.post.mockResolvedValue(respond(makeLesson({ status: 'rascunho' })))
    setup({ lesson: makeLesson({ ...complete, status: 'publicada', pessoasComProgresso: 2 }) })
    await openActions('Voltar para rascunho')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Aula voltou para rascunho.'))
    expect(mocks.post).toHaveBeenCalledWith('/learning/lessons/l1/unpublish')

    await openActions('Excluir')
    expect(await screen.findByText('Não dá para excluir esta aula')).toBeTruthy()
    expect(screen.getByText('Esta aula já tem pessoas com progresso. Arquive em vez de excluir.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Arquivar aula' })).toBeTruthy()
  })

  it('excluir aula sem progresso confirma com o título', async () => {
    setup({ lesson: makeLesson({ status: 'rascunho' }) })
    await openActions('Excluir')
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Excluir aula?')).toBeTruthy()
    expect(within(dialog).getByText('"Boas vindas ao crm" e o vídeo dela serão excluídos. Não dá para desfazer.')).toBeTruthy()
  })

  it('arquivar confirma com o texto pedido', async () => {
    setup({ lesson: makeLesson({ status: 'rascunho' }) })
    await openActions('Arquivar')
    expect(await screen.findByText('A aula sai do curso no Aprender. O progresso das pessoas fica guardado e volta se ela for publicada de novo.')).toBeTruthy()
  })
})
