import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'
import { buildAuthContext } from '@/lib/auth/context'
import { AuthorizationError } from '@/lib/auth/errors'
import { IDS, makeUser, vinculo } from '../../helpers/auth'
import { category, company, course, lesson, progress, resetLearningFakes } from '../../helpers/learning-fakes'

/** Área dos alunos do Aprender: rotas `/api/learning/me/**` (login, 404 indistinto, validação e filtro por visibilidade). */

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), findActiveCompanyBySlug: vi.fn(), recordAudit: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext, findActiveCompanyBySlug: mocks.findActiveCompanyBySlug }))
vi.mock('@/lib/logger', () => ({
  logApiError: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn() }))
vi.mock('@/lib/storage/s3', () => ({ deleteFiles: vi.fn(), getFileUrl: async (key: string) => `https://signed.test/${key}` }))
vi.mock('@/lib/db/models/LearningCourse', async () => ({ LearningCourse: (await import('../../helpers/learning-fakes')).course.Model }))
vi.mock('@/lib/db/models/LearningLesson', async () => ({ LearningLesson: (await import('../../helpers/learning-fakes')).lesson.Model }))
vi.mock('@/lib/db/models/LearningProgress', async () => ({ LearningProgress: (await import('../../helpers/learning-fakes')).progress.Model }))
vi.mock('@/lib/db/models/LearningCategory', async () => ({ LearningCategory: (await import('../../helpers/learning-fakes')).category.Model }))
vi.mock('@/lib/db/models/Company', async () => ({ Company: (await import('../../helpers/learning-fakes')).company.Model }))

import { GET as catalogGET } from '@/app/api/learning/me/catalog/route'
import { GET as homeGET } from '@/app/api/learning/me/home/route'
import { GET as completedGET } from '@/app/api/learning/me/completed/route'
import { GET as courseGET } from '@/app/api/learning/me/courses/[slug]/route'
import { GET as lessonGET } from '@/app/api/learning/me/courses/[slug]/lessons/[aulaId]/route'
import { PUT as positionPUT } from '@/app/api/learning/me/progress/[aulaId]/route'
import { POST as completePOST } from '@/app/api/learning/me/progress/[aulaId]/complete/route'
import { POST as uncompletePOST } from '@/app/api/learning/me/progress/[aulaId]/uncomplete/route'
import { POST as resetPOST } from '@/app/api/learning/me/progress/reset/route'

const ROLE = 'role-vendedor'
const as = (auth: unknown) => mocks.getAuthContext.mockResolvedValue(auth)
const seller = () => buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA)]))

const req = (method: string, path: string, body?: unknown) =>
  new NextRequest(`http://localhost/api${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) })
const none = { params: Promise.resolve({}) as Promise<Record<string, never>> }
const json = async (response: Response) => (await response.json()) as { success: boolean; data?: any; error?: string; code?: string } // eslint-disable-line @typescript-eslint/no-explicit-any

function seedVisible(data: Record<string, unknown> = {}) {
  const cat = category.seed({ nome: 'Vendas', nomeNormalizado: 'vendas', ativa: true })
  const c = course.seed({ slug: 'vendas', titulo: 'Vendas', categoriaId: cat._id, status: 'publicado', ordem: 0, empresas: { todas: true, ids: [] }, perfis: [ROLE], ...data })
  const a = lesson.seed({ cursoId: c._id, ordem: 1, status: 'publicada', titulo: 'Funil', aprendizados: [], telas: ['/funil'], video: { key: 'v.mp4', duracaoSegundos: 100 }, quadroKey: 'q.jpg', capa: null, capitulos: [] })
  return { c, a, aulaId: String(a._id), slug: String(c.slug) }
}
const lessonParams = (slug: string, aulaId: string) => ({ params: Promise.resolve({ slug, aulaId }) })
const aulaParams = (aulaId: string) => ({ params: Promise.resolve({ aulaId }) })

beforeEach(() => {
  vi.clearAllMocks()
  resetLearningFakes()
  mocks.getAuthContext.mockReset()
  company.seed({ _id: new Types.ObjectId(IDS.companyA), slug: 'acme', nome: 'Acme', ativa: true })
  mocks.findActiveCompanyBySlug.mockImplementation(async (slug: string) =>
    slug === 'acme' ? { id: IDS.companyA, slug: 'acme', nome: 'Acme', cores: { primaria: '#0B57C4' }, logoKey: null, entrada: false } : null,
  )
  as(seller())
})

describe('sem login → 401', () => {
  it.each([
    ['GET /me/catalog', () => catalogGET(req('GET', '/learning/me/catalog'), none)],
    ['GET /me/home', () => homeGET(req('GET', '/learning/me/home'), none)],
    ['GET /me/completed', () => completedGET(req('GET', '/learning/me/completed'), none)],
    ['GET /me/courses/{slug}', () => courseGET(req('GET', '/learning/me/courses/x'), { params: Promise.resolve({ slug: 'x' }) })],
    ['PUT /me/progress/{aulaId}', () => positionPUT(req('PUT', '/learning/me/progress/x', { posicaoSegundos: 1, maisAdianteSegundos: 1 }), aulaParams('x'))],
    ['POST /me/progress/reset', () => resetPOST(req('POST', '/learning/me/progress/reset'), none)],
  ])('%s', async (_name, call) => {
    mocks.getAuthContext.mockRejectedValue(new AuthorizationError(401))
    expect((await call()).status).toBe(401)
  })
})

describe('leitura', () => {
  it('qualquer usuário logado abre o catálogo (sem folha de permissão) e vê só os cursos liberados', async () => {
    seedVisible()
    seedVisible({ slug: 'oculto', perfis: [], ordem: 1 })
    const body = await json(await catalogGET(req('GET', '/learning/me/catalog'), none))
    expect(body.success).toBe(true)
    expect(body.data.cursos.map((c: { slug: string }) => c.slug)).toEqual(['vendas'])
    expect(body.data.categorias).toHaveLength(1)
  })

  it('usuário sem nenhum curso liberado recebe a lista vazia (estado vazio da tela), não um erro', async () => {
    seedVisible({ perfis: [] })
    const catalog = await json(await catalogGET(req('GET', '/learning/me/catalog'), none))
    expect(catalog.data).toEqual({ cursos: [], categorias: [] })
    const home = await json(await homeGET(req('GET', '/learning/me/home'), none))
    expect(home.data).toMatchObject({ semCursos: true, continuar: null, comeceAqui: null })
  })

  it('curso e aula: 404 igual para inexistente, não liberado e aula de outro curso', async () => {
    const { aulaId } = seedVisible()
    const hidden = seedVisible({ slug: 'oculto', perfis: [] })
    const responses = await Promise.all([
      courseGET(req('GET', '/learning/me/courses/nao-existe'), { params: Promise.resolve({ slug: 'nao-existe' }) }),
      courseGET(req('GET', '/learning/me/courses/oculto'), { params: Promise.resolve({ slug: 'oculto' }) }),
      lessonGET(req('GET', '/x'), lessonParams('oculto', hidden.aulaId)),
      lessonGET(req('GET', '/x'), lessonParams('vendas', hidden.aulaId)),
      lessonGET(req('GET', '/x'), lessonParams('nao-existe', aulaId)),
    ])
    const bodies = await Promise.all(responses.map(json))
    for (const [index, response] of responses.entries()) {
      expect(response.status).toBe(404)
      expect(bodies[index]).toEqual(bodies[0])
    }
  })

  it('a aula do curso liberado traz a URL assinada do vídeo', async () => {
    const { aulaId } = seedVisible()
    const body = await json(await lessonGET(req('GET', '/x'), lessonParams('vendas', aulaId)))
    expect(body.data.videoUrl).toBe('https://signed.test/v.mp4')
    expect(body.data.aula.id).toBe(aulaId)
  })

  it('o início valida a consulta (Zod) e ignora a empresa sem acesso sem revelar nada', async () => {
    seedVisible()
    const long = 'x'.repeat(200)
    expect((await homeGET(req('GET', `/learning/me/home?empresa=${long}`), none)).status).toBe(400)
    const unknown = await json(await homeGET(req('GET', '/learning/me/home?empresa=nao-existe&tela=/funil'), none))
    expect(unknown.data.ajuda).toBeNull()
    const known = await json(await homeGET(req('GET', '/learning/me/home?empresa=acme&tela=/funil'), none))
    expect(known.data.ajuda).toMatchObject({ telaLabel: 'Funil', empresa: { slug: 'acme' } })
    expect(known.data.ajuda.aulas).toHaveLength(1)
  })
})

describe('gravação', () => {
  it('valida a posição (Zod): negativa, texto e ausente dão 400 e nada é gravado', async () => {
    const { aulaId } = seedVisible()
    for (const body of [{ posicaoSegundos: -1, maisAdianteSegundos: 1 }, { posicaoSegundos: 'a', maisAdianteSegundos: 1 }, { posicaoSegundos: 1 }, {}]) {
      expect((await positionPUT(req('PUT', `/learning/me/progress/${aulaId}`, body), aulaParams(aulaId))).status).toBe(400)
    }
    expect(progress.rows.size).toBe(0)
  })

  it('grava a posição da pessoa logada e conclui aos 90%', async () => {
    const { aulaId } = seedVisible()
    const half = await json(await positionPUT(req('PUT', '/x', { posicaoSegundos: 30, maisAdianteSegundos: 30 }), aulaParams(aulaId)))
    expect(half.data).toMatchObject({ posicaoSegundos: 30, concluida: false })
    const done = await json(await positionPUT(req('PUT', '/x', { posicaoSegundos: 91, maisAdianteSegundos: 91 }), aulaParams(aulaId)))
    expect(done.data.concluida).toBe(true)
    expect([...progress.rows.values()].map((row) => row.userId)).toEqual([IDS.user])
  })

  it('marcar e desmarcar a conclusão', async () => {
    const { aulaId } = seedVisible()
    const marked = await json(await completePOST(req('POST', '/x'), aulaParams(aulaId)))
    expect(marked.data.concluida).toBe(true)
    const unmarked = await json(await uncompletePOST(req('POST', '/x'), aulaParams(aulaId)))
    expect(unmarked.data.concluida).toBe(false)
  })

  it('aula não liberada: 404 em todas as gravações, sem criar progresso', async () => {
    const { aulaId } = seedVisible({ perfis: [] })
    const calls = [
      positionPUT(req('PUT', '/x', { posicaoSegundos: 1, maisAdianteSegundos: 1 }), aulaParams(aulaId)),
      completePOST(req('POST', '/x'), aulaParams(aulaId)),
      uncompletePOST(req('POST', '/x'), aulaParams(aulaId)),
    ]
    for (const response of await Promise.all(calls)) expect(response.status).toBe(404)
    expect(progress.rows.size).toBe(0)
  })

  it('recomeçar apaga só o progresso dos cursos liberados e informa a quantidade', async () => {
    const shown = seedVisible()
    const hidden = seedVisible({ slug: 'oculto', perfis: [], ordem: 1 })
    for (const item of [shown, hidden]) progress.seed({ userId: IDS.user, cursoId: item.c._id, aulaId: item.a._id, posicaoSegundos: 5, maisAdianteSegundos: 5, concluida: false })
    const body = await json(await resetPOST(req('POST', '/learning/me/progress/reset'), none))
    expect(body.data).toEqual({ aulasApagadas: 1 })
    expect([...progress.rows.values()].map((row) => String(row.aulaId))).toEqual([hidden.aulaId])
  })

  it('o Administrador também grava o próprio progresso', async () => {
    const { aulaId } = seedVisible({ perfis: [] })
    as(buildAuthContext(makeUser(['admin'])))
    const response = await positionPUT(req('PUT', '/x', { posicaoSegundos: 10, maisAdianteSegundos: 10 }), aulaParams(aulaId))
    expect(response.status).toBe(200)
  })
})
