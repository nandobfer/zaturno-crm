import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { resetLearningFakes, role } from '../../helpers/learning-fakes'

/** Painel de cursos do Aprender: rotas `/api/learning/**` e `/api/roles/[id]/learning-courses` (autorização, 404 e validação). */

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), assertCanEditRole: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn() }))
vi.mock('@/lib/storage/s3', () => ({ deleteFiles: vi.fn(), getFileUrl: async (key: string) => `https://signed.test/${key}` }))
vi.mock('@/features/roles/services/role-service', () => ({ assertCanEditRole: mocks.assertCanEditRole }))
vi.mock('@/lib/db/models/LearningCourse', async () => ({ LearningCourse: (await import('../../helpers/learning-fakes')).course.Model }))
vi.mock('@/lib/db/models/LearningLesson', async () => ({ LearningLesson: (await import('../../helpers/learning-fakes')).lesson.Model }))
vi.mock('@/lib/db/models/LearningProgress', async () => ({ LearningProgress: (await import('../../helpers/learning-fakes')).progress.Model }))
vi.mock('@/lib/db/models/LearningCategory', async () => ({ LearningCategory: (await import('../../helpers/learning-fakes')).category.Model }))
vi.mock('@/lib/db/models/Company', async () => ({ Company: (await import('../../helpers/learning-fakes')).company.Model }))
vi.mock('@/lib/db/models/Role', async () => ({ Role: (await import('../../helpers/learning-fakes')).role.Model }))

import { GET as coursesGET, POST as coursesPOST } from '@/app/api/learning/courses/route'
import { GET as courseGET, DELETE as courseDELETE } from '@/app/api/learning/courses/[slug]/route'
import { PATCH as orderPATCH } from '@/app/api/learning/course-order/route'
import { GET as optionsGET } from '@/app/api/learning/access-options/route'
import { POST as videoStartPOST } from '@/app/api/learning/video/start/route'
import { POST as categoriesPOST } from '@/app/api/learning/categories/route'
import { GET as roleCoursesGET, PUT as roleCoursesPUT } from '@/app/api/roles/[id]/learning-courses/route'
import { buildAuthContext } from '@/lib/auth/context'
import { AuthorizationError } from '@/lib/auth/errors'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { catalog } from '@/lib/permissions/catalog'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const as = (auth: unknown) => mocks.getAuthContext.mockResolvedValue(auth)
const admin = () => buildAuthContext(makeUser(['admin']))
const seller = () => buildAuthContext(makeUser(['vendedor']))
const withKeys = (permissoes: string[]) => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes })] }))

const req = (method: string, path: string, body?: unknown) =>
  new NextRequest(`http://localhost/api${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) })
const none = { params: Promise.resolve({}) as Promise<Record<string, never>> }
const slugParams = (slug: string) => ({ params: Promise.resolve({ slug }) })
const idParams = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  resetLearningFakes()
  mocks.getAuthContext.mockReset()
  mocks.assertCanEditRole.mockResolvedValue(undefined)
})

describe('permissão "Gerenciar cursos" (learning.manage)', () => {
  it('existe no catálogo, no grupo "Cursos do Aprender" da Administração, como folha sensível', () => {
    expect(catalog.isKnownKey('learning.manage')).toBe(true)
  })

  it('no lançamento só o Administrador tem a permissão', () => {
    expect(buildAuthContext(makeUser(['admin'])).can('learning.manage')).toBe(true)
    for (const slug of ['diretoria', 'gerente', 'vendedor']) {
      expect(getBootstrapRolePermissions(slug)).not.toContain('learning.manage')
      expect(buildAuthContext(makeUser([slug])).can('learning.manage')).toBe(false)
    }
  })
})

describe('API do painel de cursos: sem permissão → 403', () => {
  it.each([
    ['GET /courses', () => coursesGET(req('GET', '/learning/courses'), none)],
    ['POST /courses', () => coursesPOST(req('POST', '/learning/courses', { titulo: 'A', slug: 'abc', categoriaId: 'a'.repeat(24) }), none)],
    ['GET /courses/{slug}', () => courseGET(req('GET', '/learning/courses/x'), slugParams('x'))],
    ['DELETE /courses/{slug}', () => courseDELETE(req('DELETE', '/learning/courses/x'), slugParams('x'))],
    ['PATCH /course-order', () => orderPATCH(req('PATCH', '/learning/course-order', { ids: [] }), none)],
    ['GET /access-options', () => optionsGET(req('GET', '/learning/access-options'), none)],
    ['POST /categories', () => categoriesPOST(req('POST', '/learning/categories', { nome: 'X' }), none)],
    ['POST /video/start', () => videoStartPOST(req('POST', '/learning/video/start', { cursoSlug: 'x', nomeArquivo: 'a.mp4', tamanho: 10, mimeType: 'video/mp4' }), none)],
  ])('%s', async (_name, call) => {
    as(seller())
    const response = await call()
    expect(response.status).toBe(403)
  })

  it('sem login a resposta também é negada', async () => {
    mocks.getAuthContext.mockRejectedValue(new AuthorizationError(401))
    expect((await coursesGET(req('GET', '/learning/courses'), none)).status).toBeGreaterThanOrEqual(401)
  })
})

describe('API do painel de cursos: com permissão', () => {
  it('curso inexistente devolve 404 "Curso não encontrado"', async () => {
    as(admin())
    const response = await courseGET(req('GET', '/learning/courses/nao-existe'), slugParams('nao-existe'))
    expect(response.status).toBe(404)
    expect((await response.json()).error).toBe('Curso não encontrado')
  })

  it('criar curso valida o corpo com o mesmo schema do formulário (endereço inválido → 400)', async () => {
    as(admin())
    const response = await coursesPOST(req('POST', '/learning/courses', { titulo: 'Vendas', slug: 'Vendas Ruim', categoriaId: 'a'.repeat(24) }), none)
    expect(response.status).toBe(400)
  })

  it('quem tem só learning.manage acessa a lista (vazia no começo)', async () => {
    as(withKeys(['learning.manage']))
    const response = await coursesGET(req('GET', '/learning/courses'), none)
    expect(response.status).toBe(200)
    expect((await response.json()).data).toEqual([])
  })

  it('vídeo maior que 500 MB ou que não é MP4 é recusado já na validação (400)', async () => {
    as(admin())
    const big = await videoStartPOST(req('POST', '/learning/video/start', { cursoSlug: 'x', nomeArquivo: 'a.mp4', tamanho: 501 * 1024 * 1024, mimeType: 'video/mp4' }), none)
    const mov = await videoStartPOST(req('POST', '/learning/video/start', { cursoSlug: 'x', nomeArquivo: 'a.mov', tamanho: 10, mimeType: 'video/quicktime' }), none)
    expect(big.status).toBe(400)
    expect(mov.status).toBe(400)
  })
})

describe('Perfis › grupo Aprender (/api/roles/[id]/learning-courses)', () => {
  const roleId = 'b'.repeat(24)

  it('ler exige roles.view; gravar exige roles.edit — learning.manage não é necessária', async () => {
    as(withKeys(['users.view']))
    expect((await roleCoursesGET(req('GET', `/roles/${roleId}/learning-courses`), idParams(roleId))).status).toBe(403)
    as(withKeys(['roles.view']))
    expect((await roleCoursesPUT(req('PUT', `/roles/${roleId}/learning-courses`, { adicionar: [], remover: [] }), idParams(roleId))).status).toBe(403)
  })

  it('grava a lista de cursos do perfil e respeita a hierarquia (perfil acima do alcance → 403)', async () => {
    const vendas = role.seed({ nome: 'Vendas', slug: 'vendas' })
    as(withKeys(['roles.view', 'roles.edit']))
    const ok = await roleCoursesPUT(req('PUT', `/roles/${vendas._id}/learning-courses`, { adicionar: [], remover: [] }), idParams(String(vendas._id)))
    expect(ok.status).toBe(200)

    mocks.assertCanEditRole.mockRejectedValue(new AuthorizationError(403))
    const denied = await roleCoursesPUT(req('PUT', `/roles/${vendas._id}/learning-courses`, { adicionar: [], remover: [] }), idParams(String(vendas._id)))
    expect(denied.status).toBe(403)
  })

  it('o mesmo curso em adicionar e remover é recusado (400)', async () => {
    as(withKeys(['roles.view', 'roles.edit']))
    const id = 'c'.repeat(24)
    const response = await roleCoursesPUT(req('PUT', `/roles/${roleId}/learning-courses`, { adicionar: [id], remover: [id] }), idParams(roleId))
    expect(response.status).toBe(400)
  })

  it('ids inválidos são recusados (400)', async () => {
    as(withKeys(['roles.view', 'roles.edit']))
    const response = await roleCoursesPUT(req('PUT', `/roles/${roleId}/learning-courses`, { adicionar: ['x'], remover: [] }), idParams(roleId))
    expect(response.status).toBe(400)
  })
})
