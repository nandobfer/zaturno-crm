import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { course, lesson, progress, category, company, role, resetLearningFakes } from '../../helpers/learning-fakes'

const mocks = vi.hoisted(() => ({
  recordAudit: vi.fn(),
  publishToChannels: vi.fn(),
  deleteFiles: vi.fn(),
  headFile: vi.fn(),
  completeMultipartUpload: vi.fn(),
  createMultipartUpload: vi.fn(),
  abortMultipartUpload: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.publishToChannels }))
vi.mock('@/lib/storage/s3', () => ({
  deleteFiles: mocks.deleteFiles,
  deleteFile: vi.fn(),
  getFileUrl: async (key: string) => `https://signed.test/${key}`,
  getUploadUrl: async (key: string) => `https://put.test/${key}`,
  getUploadPartUrl: async (key: string, _id: string, part: number) => `https://put.test/${key}?part=${part}`,
  headFile: mocks.headFile,
  createMultipartUpload: mocks.createMultipartUpload,
  completeMultipartUpload: mocks.completeMultipartUpload,
  abortMultipartUpload: mocks.abortMultipartUpload,
}))
vi.mock('@/lib/db/models/LearningCourse', async () => ({ LearningCourse: (await import('../../helpers/learning-fakes')).course.Model }))
vi.mock('@/lib/db/models/LearningLesson', async () => ({ LearningLesson: (await import('../../helpers/learning-fakes')).lesson.Model }))
vi.mock('@/lib/db/models/LearningProgress', async () => ({ LearningProgress: (await import('../../helpers/learning-fakes')).progress.Model }))
vi.mock('@/lib/db/models/LearningCategory', async () => ({ LearningCategory: (await import('../../helpers/learning-fakes')).category.Model }))
vi.mock('@/lib/db/models/Company', async () => ({ Company: (await import('../../helpers/learning-fakes')).company.Model }))
vi.mock('@/lib/db/models/Role', async () => ({ Role: (await import('../../helpers/learning-fakes')).role.Model }))

import { createCategory, listCategories, updateCategory } from '@/features/learning/services/category-service'
import { archiveCourse, createCourse, deleteCourse, getCourse, listCourses, publishCourse, reorderCourses, restoreCourse, updateCourse } from '@/features/learning/services/course-service'
import { getRoleCourses, removeRoleFromCourses, setCourseAccess, setRoleCourses } from '@/features/learning/services/course-access-service'
import { deleteLesson, listLessons, publishLesson, updateLesson } from '@/features/learning/services/lesson-service'
import { abortVideoUpload, completeVideoUpload, startVideoUpload } from '@/features/learning/services/media-service'

const actor = { userId: 'u1', authId: 'auth1' }
const oid = () => new Types.ObjectId()
const content = { titulo: 'T', descricao: 'D', aprendizados: [1, 2, 3].map((n) => ({ titulo: `t${n}`, detalhe: `d${n}` })), telas: [], capitulos: [] }

function seedCourse(data: Record<string, unknown> = {}) {
  return course.seed({ slug: `c-${course.rows.size}`, titulo: 'Curso', categoriaId: oid(), status: 'rascunho', ordem: course.rows.size, empresas: { todas: true, ids: [] }, perfis: [], boasVindas: false, ...data })
}
function seedLesson(cursoId: unknown, data: Record<string, unknown> = {}) {
  return lesson.seed({ cursoId, ordem: lesson.rows.size, status: 'rascunho', titulo: 'Aula', aprendizados: [], telas: [], capitulos: [], video: null, ...data })
}
const failure = async (promise: Promise<unknown>) => promise.then(() => null, (error: { status?: number; code?: string; message?: string; details?: unknown }) => error)

beforeEach(() => {
  vi.clearAllMocks()
  resetLearningFakes()
  mocks.headFile.mockImplementation(async (key: string) => ({ contentType: key.includes('quadro') ? 'image/jpeg' : 'video/mp4', contentLength: 1000 }))
  mocks.createMultipartUpload.mockResolvedValue('upload-1')
  mocks.completeMultipartUpload.mockResolvedValue(undefined)
  mocks.abortMultipartUpload.mockResolvedValue(undefined)
})

describe('categorias', () => {
  it('nome repetido (sem diferenciar maiúsculas nem acentos) devolve 409 no campo nome', async () => {
    await createCategory({ nome: 'Gestão' }, actor)
    const error = await failure(createCategory({ nome: ' gestao ' }, actor))
    expect(error).toMatchObject({ status: 409, code: 'CATEGORY_EXISTS', message: 'Já existe uma categoria com esse nome.' })
    expect(error?.details).toEqual({ fieldErrors: [{ field: 'nome', reason: 'Já existe uma categoria com esse nome.' }] })
    expect(category.rows.size).toBe(1)
  })

  it('renomear para o nome de outra categoria é recusado; renomear para o próprio nome em outra caixa é aceito', async () => {
    const a = await createCategory({ nome: 'Vendas' }, actor)
    await createCategory({ nome: 'Marketing' }, actor)
    expect(await failure(updateCategory(a.id, { nome: 'MARKETING' }, actor))).toMatchObject({ status: 409 })
    expect((await updateCategory(a.id, { nome: 'VENDAS' }, actor)).nome).toBe('VENDAS')
  })

  it('desativar mantém a categoria e informa quantos cursos a usam', async () => {
    const created = await createCategory({ nome: 'Cadastros' }, actor)
    seedCourse({ categoriaId: new Types.ObjectId(created.id) })
    seedCourse({ categoriaId: new Types.ObjectId(created.id) })
    const updated = await updateCategory(created.id, { ativa: false }, actor)
    expect(updated).toMatchObject({ ativa: false, cursosCount: 2 })
    expect((await listCategories())[0]).toMatchObject({ nome: 'Cadastros', ativa: false, cursosCount: 2 })
  })
})

describe('curso: criar e editar', () => {
  async function newCategory(ativa = true) {
    const created = await createCategory({ nome: `Cat ${category.rows.size}` }, actor)
    if (!ativa) await updateCategory(created.id, { ativa: false }, actor)
    return created.id
  }

  it('nasce em rascunho, para todas as empresas, sem perfis e no fim da ordem, com auditoria e aviso em tempo real', async () => {
    seedCourse({ ordem: 4 })
    const created = await createCourse({ titulo: 'Vendas', slug: 'vendas', categoriaId: await newCategory() }, actor)
    expect(created).toMatchObject({ slug: 'vendas', status: 'rascunho', ordem: 5, empresas: { todas: true, ids: [] }, perfis: [], boasVindas: false })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'CursoAprender', acao: 'CRIAR' }))
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-learning'], 'learning-updated', expect.objectContaining({ tipo: 'curso' }))
  })

  it('endereço repetido devolve 409 no campo slug; categoria desativada é recusada (422)', async () => {
    const categoriaId = await newCategory()
    await createCourse({ titulo: 'A', slug: 'a-curso', categoriaId }, actor)
    const duplicate = await failure(createCourse({ titulo: 'B', slug: 'a-curso', categoriaId }, actor))
    expect(duplicate).toMatchObject({ status: 409, message: 'Já existe um curso com esse endereço.' })
    expect(duplicate?.details).toEqual({ fieldErrors: [{ field: 'slug', reason: 'Já existe um curso com esse endereço.' }] })
    expect(await failure(createCourse({ titulo: 'C', slug: 'c-curso', categoriaId: await newCategory(false) }, actor))).toMatchObject({ status: 422, code: 'CATEGORY_INACTIVE' })
  })

  it('o endereço é editável: trocar grava o novo e o antigo deixa de existir (404)', async () => {
    const categoriaId = await newCategory()
    const created = await createCourse({ titulo: 'Vendas', slug: 'vendas', categoriaId }, actor)
    const data = { titulo: 'Vendas 2', slug: 'vendas-novo', categoriaId, descricao: 'Desc', icone: 'house', boasVindas: false }
    expect((await updateCourse('vendas', data, actor)).slug).toBe('vendas-novo')
    expect(await failure(getCourse('vendas'))).toMatchObject({ status: 404 })
    expect((await getCourse('vendas-novo')).id).toBe(created.id)
  })

  it('trocar para o endereço de outro curso devolve 409; manter o próprio endereço não conflita', async () => {
    const categoriaId = await newCategory()
    await createCourse({ titulo: 'A', slug: 'aaa', categoriaId }, actor)
    await createCourse({ titulo: 'B', slug: 'bbb', categoriaId }, actor)
    const data = { titulo: 'B', slug: 'aaa', categoriaId, descricao: 'D', icone: 'house', boasVindas: false }
    expect(await failure(updateCourse('bbb', data, actor))).toMatchObject({ status: 409 })
    expect((await updateCourse('bbb', { ...data, slug: 'bbb' }, actor)).slug).toBe('bbb')
  })

  it('a marca de boas-vindas é única: ao salvar, passa do curso anterior para este e a auditoria registra os dois', async () => {
    const categoriaId = await newCategory()
    await createCourse({ titulo: 'A', slug: 'aaa', categoriaId }, actor)
    await createCourse({ titulo: 'B', slug: 'bbb', categoriaId }, actor)
    const base = { categoriaId, descricao: 'D', icone: 'house' }
    await updateCourse('aaa', { ...base, titulo: 'A', slug: 'aaa', boasVindas: true }, actor)
    expect((await getCourse('bbb')).outroBoasVindas).toMatchObject({ slug: 'aaa' })
    mocks.recordAudit.mockClear()

    const saved = await updateCourse('bbb', { ...base, titulo: 'B', slug: 'bbb', boasVindas: true }, actor)

    expect(saved.boasVindas).toBe(true)
    expect((await getCourse('aaa')).boasVindas).toBe(false)
    expect([...course.rows.values()].filter((row) => row.boasVindas)).toHaveLength(1)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ depois: expect.objectContaining({ boasVindasAnterior: expect.objectContaining({ titulo: 'A' }) }) }))
  })

  it('categoria desativada continua nos cursos que já a usam, mas não pode ser escolhida em outro curso', async () => {
    const categoriaId = await newCategory()
    await createCourse({ titulo: 'A', slug: 'aaa', categoriaId }, actor)
    await updateCategory(categoriaId, { ativa: false }, actor)
    const data = { titulo: 'A2', slug: 'aaa', categoriaId, descricao: 'D', icone: 'house', boasVindas: false }
    expect((await updateCourse('aaa', data, actor)).categoriaAtiva).toBe(false)
    const other = await newCategory(false)
    expect(await failure(updateCourse('aaa', { ...data, categoriaId: other }, actor))).toMatchObject({ status: 422 })
  })
})

describe('curso: ordem, status e exclusão', () => {
  it('reordenar exige a lista completa (409 se mudou) e grava a nova ordem', async () => {
    const a = seedCourse({ slug: 'a1', ordem: 0 })
    const b = seedCourse({ slug: 'b1', ordem: 1 })
    const c = seedCourse({ slug: 'c1', ordem: 2 })
    expect(await failure(reorderCourses([String(a._id), String(b._id)], actor))).toMatchObject({ status: 409, message: 'A lista mudou. Recarregue.' })
    await reorderCourses([String(c._id), String(a._id), String(b._id)], actor)
    expect((await listCourses()).map((item) => item.slug)).toEqual(['c1', 'a1', 'b1'])
  })

  it('publicar sem aula publicada devolve 422; com aula publicada publica', async () => {
    const row = seedCourse({ slug: 'pub' })
    seedLesson(row._id, { status: 'rascunho' })
    expect(await failure(publishCourse('pub', actor))).toMatchObject({ status: 422, message: 'Publique ao menos uma aula antes de publicar o curso.' })
    seedLesson(row._id, { status: 'publicada' })
    expect(await publishCourse('pub', actor)).toMatchObject({ status: 'publicado' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'PUBLICAR' }))
  })

  it('arquivar mantém o progresso; restaurar volta para rascunho', async () => {
    const row = seedCourse({ slug: 'arq', status: 'publicado' })
    progress.seed({ userId: 'x', cursoId: row._id, aulaId: oid(), concluida: true })
    expect((await archiveCourse('arq', actor)).status).toBe('arquivado')
    expect(progress.rows.size).toBe(1)
    expect((await restoreCourse('arq', actor)).status).toBe('rascunho')
    expect(await failure(restoreCourse('arq', actor))).toMatchObject({ status: 409 })
  })

  it('excluir com progresso fora do rascunho é bloqueado (409) e não apaga nada', async () => {
    const row = seedCourse({ slug: 'bloq', status: 'publicado' })
    const aula = seedLesson(row._id, { status: 'publicada' })
    progress.seed({ userId: 'x', cursoId: row._id, aulaId: aula._id })
    expect(await failure(deleteCourse('bloq', actor))).toMatchObject({ status: 409, code: 'COURSE_HAS_PROGRESS' })
    expect(course.rows.size).toBe(1)
    expect(lesson.rows.size).toBe(1)
    expect((await getCourse('bloq')).temProgresso).toBe(true)
  })

  it('excluir sem progresso apaga o curso, as aulas e os arquivos do storage', async () => {
    const row = seedCourse({ slug: 'del', status: 'publicado', capa: { key: 'learning/courses/x/capa.png' } })
    seedLesson(row._id, { video: { key: 'learning/courses/x/v.mp4' }, quadroKey: 'learning/courses/x/q.jpg' })
    await deleteCourse('del', actor)
    expect(course.rows.size).toBe(0)
    expect(lesson.rows.size).toBe(0)
    expect(mocks.deleteFiles).toHaveBeenCalledWith(expect.arrayContaining(['learning/courses/x/capa.png', 'learning/courses/x/v.mp4', 'learning/courses/x/q.jpg']))
  })

  it('curso em rascunho com progresso (arquivado e restaurado) pode ser excluído e o progresso vai junto', async () => {
    const row = seedCourse({ slug: 'rasc', status: 'rascunho', boasVindas: true })
    progress.seed({ userId: 'x', cursoId: row._id, aulaId: oid() })
    await deleteCourse('rasc', actor)
    expect(progress.rows.size).toBe(0)
    expect([...course.rows.values()].some((item) => item.boasVindas)).toBe(false)
  })

  it('slug inexistente devolve 404', async () => {
    expect(await failure(getCourse('nao-existe'))).toMatchObject({ status: 404, message: 'Curso não encontrado' })
  })
})

describe('acesso do curso', () => {
  it('desmarcar "Todas as empresas" marca uma a uma todas as empresas atuais; marcar de novo volta ao modo "todas"', async () => {
    const e1 = company.seed({ nome: 'A' })
    const e2 = company.seed({ nome: 'B' })
    seedCourse({ slug: 'acc' })
    const off = await setCourseAccess('acc', { tipo: 'todas', marcado: false }, actor)
    expect(off.empresas).toEqual({ todas: false, ids: [String(e1._id), String(e2._id)] })
    const removed = await setCourseAccess('acc', { tipo: 'empresa', id: String(e1._id), marcado: false }, actor)
    expect(removed.empresas.ids).toEqual([String(e2._id)])
    expect((await setCourseAccess('acc', { tipo: 'todas', marcado: true }, actor)).empresas).toEqual({ todas: true, ids: [] })
  })

  it('com "Todas as empresas" ligada, escolher uma empresa é recusado (409)', async () => {
    const e1 = company.seed({ nome: 'A' })
    seedCourse({ slug: 'acc2' })
    expect(await failure(setCourseAccess('acc2', { tipo: 'empresa', id: String(e1._id), marcado: false }, actor))).toMatchObject({ status: 409 })
  })

  it('marca e desmarca perfis; o Administrador não entra na lista e empresa/perfil inexistentes dão 404', async () => {
    const vendas = role.seed({ nome: 'Vendas', slug: 'vendas' })
    const admin = role.seed({ nome: 'Administrador', slug: 'admin' })
    seedCourse({ slug: 'acc3' })
    expect((await setCourseAccess('acc3', { tipo: 'perfil', id: String(vendas._id), marcado: true }, actor)).perfis).toEqual([String(vendas._id)])
    expect((await setCourseAccess('acc3', { tipo: 'perfil', id: String(vendas._id), marcado: false }, actor)).perfis).toEqual([])
    expect(await failure(setCourseAccess('acc3', { tipo: 'perfil', id: String(admin._id), marcado: true }, actor))).toMatchObject({ status: 422, code: 'ADMIN_ALWAYS' })
    expect(await failure(setCourseAccess('acc3', { tipo: 'perfil', id: String(oid()), marcado: true }, actor))).toMatchObject({ status: 404 })
  })

  it('"Todos os perfis" marca de uma vez só os perfis ativos (sem o Administrador); desmarcar tira todos, e repetir não duplica', async () => {
    const vendas = role.seed({ nome: 'Vendas', slug: 'vendas' })
    const gestao = role.seed({ nome: 'Gestão', slug: 'gestao' })
    role.seed({ nome: 'Antigo', slug: 'antigo', ativo: false })
    role.seed({ nome: 'Administrador', slug: 'admin' })
    seedCourse({ slug: 'todos', perfis: [vendas._id] })

    const on = await setCourseAccess('todos', { tipo: 'perfis', marcado: true }, actor)
    expect([...on.perfis].sort()).toEqual([vendas, gestao].map((item) => String(item._id)).sort())
    expect((await setCourseAccess('todos', { tipo: 'perfis', marcado: true }, actor)).perfis).toHaveLength(2)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'CursoAprender', acao: 'ATUALIZAR' }))

    expect((await setCourseAccess('todos', { tipo: 'perfis', marcado: false }, actor)).perfis).toEqual([])
  })

  it('"Todos os perfis" não desfaz o que outra pessoa marcou no meio tempo: só acrescenta os ativos', async () => {
    const vendas = role.seed({ nome: 'Vendas', slug: 'vendas' })
    const antigo = role.seed({ nome: 'Antigo', slug: 'antigo', ativo: false })
    seedCourse({ slug: 'todos2', perfis: [antigo._id] })
    const saved = await setCourseAccess('todos2', { tipo: 'perfis', marcado: true }, actor)
    expect([...saved.perfis].sort()).toEqual([vendas, antigo].map((item) => String(item._id)).sort())
  })

  it('o grupo Aprender do perfil é a mesma lista `perfis` do curso (nos dois sentidos) e audita o perfil e cada curso', async () => {
    const vendas = role.seed({ nome: 'Vendas', slug: 'vendas' })
    const a = seedCourse({ slug: 'ra', perfis: [vendas._id] })
    const b = seedCourse({ slug: 'rb' })
    expect((await getRoleCourses(String(vendas._id))).cursos.map((item) => item.marcado)).toEqual([true, false])

    const result = await setRoleCourses(String(vendas._id), { adicionar: [String(b._id)], remover: [String(a._id)] }, actor)

    expect(result).toEqual({ adicionados: [String(b._id)], removidos: [String(a._id)] })
    expect((await getCourse('rb')).perfis).toEqual([String(vendas._id)])
    expect((await getCourse('ra')).perfis).toEqual([])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: String(vendas._id) }))
  })

  it('várias marcações disparadas em paralelo não se sobrescrevem (perfis e empresas)', async () => {
    const [p1, p2, p3] = [1, 2, 3].map((n) => role.seed({ nome: `Perfil ${n}`, slug: `perfil-${n}` }))
    const [e1, e2, e3] = [1, 2, 3].map((n) => company.seed({ nome: `Empresa ${n}` }))
    seedCourse({ slug: 'par', empresas: { todas: false, ids: [] } })

    await Promise.all([p1, p2, p3].map((item) => setCourseAccess('par', { tipo: 'perfil', id: String(item!._id), marcado: true }, actor)))
    await Promise.all([e1, e2, e3].map((item) => setCourseAccess('par', { tipo: 'empresa', id: String(item!._id), marcado: true }, actor)))

    const saved = await getCourse('par')
    expect([...saved.perfis].sort()).toEqual([p1, p2, p3].map((item) => String(item!._id)).sort())
    expect([...saved.empresas.ids].sort()).toEqual([e1, e2, e3].map((item) => String(item!._id)).sort())
  })

  it('o grupo do perfil só mexe nos cursos que o formulário mudou: o que outra pessoa mudou no curso fica', async () => {
    const vendas = role.seed({ nome: 'Vendas', slug: 'vendas' })
    const outro = role.seed({ nome: 'Outro', slug: 'outro' })
    const a = seedCourse({ slug: 'ga', perfis: [vendas._id, outro._id] })
    const b = seedCourse({ slug: 'gb', perfis: [] })
    // Outro administrador tirou o Vendas do curso A no meio tempo; este formulário só adiciona o curso B.
    await setCourseAccess('ga', { tipo: 'perfil', id: String(vendas._id), marcado: false }, actor)

    const result = await setRoleCourses(String(vendas._id), { adicionar: [String(b._id)], remover: [] }, actor)

    expect(result).toEqual({ adicionados: [String(b._id)], removidos: [] })
    expect((await getCourse('ga')).perfis).toEqual([String(outro._id)])
    expect((await getCourse('gb')).perfis).toEqual([String(vendas._id)])
    expect(String(a._id)).not.toBe(String(b._id))
  })

  it('o Administrador não tem opções no grupo Aprender (422) e excluir um perfil o tira de todos os cursos', async () => {
    const admin = role.seed({ nome: 'Administrador', slug: 'admin' })
    expect(await failure(setRoleCourses(String(admin._id), { adicionar: [], remover: [] }, actor))).toMatchObject({ status: 422 })
    const gestao = role.seed({ nome: 'Gestão', slug: 'gestao' })
    seedCourse({ slug: 'x1', perfis: [gestao._id] })
    seedCourse({ slug: 'x2', perfis: [gestao._id] })
    expect(await removeRoleFromCourses(String(gestao._id), actor)).toBe(2)
    expect((await listCourses()).every((item) => item.perfis.length === 0)).toBe(true)
  })
})

describe('acesso do curso: exceções (perfil bloqueado numa empresa)', () => {
  // Curso liberado para as empresas A, B e C e para os perfis 1 a 3.
  function setup(extra: Record<string, unknown> = {}) {
    const [a, b, c] = ['A', 'B', 'C'].map((nome) => company.seed({ nome }))
    const [r1, r2, r3] = [1, 2, 3].map((n) => role.seed({ nome: `Perfil ${n}`, slug: `perfil-${n}` }))
    seedCourse({ slug: 'exc', empresas: { todas: false, ids: [a!._id, b!._id, c!._id] }, perfis: [r1!._id, r2!._id, r3!._id], ...extra })
    const id = (item: { _id: unknown }) => String(item._id)
    return { a: id(a!), b: id(b!), c: id(c!), r1: id(r1!), r2: id(r2!), r3: id(r3!) }
  }
  const bloqueio = (empresaId: string, perfilId: string, marcado: boolean) => ({ tipo: 'combinacao' as const, empresaId, perfilId, marcado })

  it('bloquear o perfil 3 só na empresa B grava uma exceção; repetir não duplica; devolver o acesso a remove', async () => {
    const ids = setup()
    const blocked = await setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor)
    expect(blocked.excecoes).toEqual([{ empresaId: ids.b, perfilId: ids.r3 }])
    // As listas de empresas e perfis não mudam: a exceção é só do par.
    expect(blocked.empresas.ids).toHaveLength(3)
    expect(blocked.perfis).toHaveLength(3)
    expect((await setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor)).excecoes).toHaveLength(1)

    expect((await setCourseAccess('exc', bloqueio(ids.b, ids.r3, true), actor)).excecoes).toEqual([])
    // Devolver o que já está liberado não dá erro.
    expect((await setCourseAccess('exc', bloqueio(ids.b, ids.r3, true), actor)).excecoes).toEqual([])
  })

  it('com "Todas as empresas" ligada também dá para bloquear um perfil numa empresa', async () => {
    const ids = setup({ empresas: { todas: true, ids: [] } })
    expect((await setCourseAccess('exc', bloqueio(ids.b, ids.r1, false), actor)).excecoes).toEqual([{ empresaId: ids.b, perfilId: ids.r1 }])
  })

  it('bloquear com a empresa ou o perfil não liberado é recusado (409) e nada é gravado', async () => {
    const ids = setup({ empresas: { todas: false, ids: [] }, perfis: [] })
    expect(await failure(setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor))).toMatchObject({ status: 409, code: 'PAIR_NOT_RELEASED' })
    // Empresa liberada, perfil não.
    expect(await failure(setCourseAccess('exc', { tipo: 'empresa', id: ids.b, marcado: true }, actor))).toBeNull()
    expect(await failure(setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor))).toMatchObject({ status: 409 })
    // Perfil liberado, empresa não.
    await setCourseAccess('exc', { tipo: 'perfil', id: ids.r3, marcado: true }, actor)
    expect(await failure(setCourseAccess('exc', bloqueio(ids.a, ids.r3, false), actor))).toMatchObject({ status: 409 })
    expect((await getCourse('exc')).excecoes).toEqual([])
  })

  it('o Administrador (422) e empresa ou perfil inexistentes (404) são recusados sem gravar', async () => {
    const ids = setup()
    const admin = role.seed({ nome: 'Administrador', slug: 'admin' })
    expect(await failure(setCourseAccess('exc', bloqueio(ids.b, String(admin._id), false), actor))).toMatchObject({ status: 422, code: 'ADMIN_ALWAYS' })
    expect(await failure(setCourseAccess('exc', bloqueio(String(oid()), ids.r3, false), actor))).toMatchObject({ status: 404, code: 'COMPANY_NOT_FOUND' })
    expect(await failure(setCourseAccess('exc', bloqueio(ids.b, String(oid()), false), actor))).toMatchObject({ status: 404, code: 'ROLE_NOT_FOUND' })
    expect((await getCourse('exc')).excecoes).toEqual([])
  })

  it('tirar um perfil apaga só as exceções dele; tirar uma empresa apaga só as dela', async () => {
    const ids = setup()
    await setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor)
    await setCourseAccess('exc', bloqueio(ids.c, ids.r3, false), actor)
    await setCourseAccess('exc', bloqueio(ids.b, ids.r2, false), actor)

    const semPerfil = await setCourseAccess('exc', { tipo: 'perfil', id: ids.r3, marcado: false }, actor)
    expect(semPerfil.excecoes).toEqual([{ empresaId: ids.b, perfilId: ids.r2 }])

    await setCourseAccess('exc', bloqueio(ids.c, ids.r1, false), actor)
    const semEmpresa = await setCourseAccess('exc', { tipo: 'empresa', id: ids.b, marcado: false }, actor)
    expect(semEmpresa.excecoes).toEqual([{ empresaId: ids.c, perfilId: ids.r1 }])
  })

  it('"Desmarcar todos os perfis" apaga as exceções; "Marcar todos" e ligar ou desligar "Todas as empresas" não mexem nelas', async () => {
    const ids = setup()
    await setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor)
    const one = [{ empresaId: ids.b, perfilId: ids.r3 }]

    expect((await setCourseAccess('exc', { tipo: 'perfis', marcado: true }, actor)).excecoes).toEqual(one)
    expect((await setCourseAccess('exc', { tipo: 'todas', marcado: true }, actor)).excecoes).toEqual(one)
    expect((await setCourseAccess('exc', { tipo: 'todas', marcado: false }, actor)).excecoes).toEqual(one)
    expect((await setCourseAccess('exc', { tipo: 'perfis', marcado: false }, actor)).excecoes).toEqual([])
  })

  it('várias exceções disparadas em paralelo não se sobrescrevem', async () => {
    const ids = setup()
    await Promise.all([bloqueio(ids.a, ids.r1, false), bloqueio(ids.b, ids.r2, false), bloqueio(ids.c, ids.r3, false)].map((change) => setCourseAccess('exc', change, actor)))
    expect((await getCourse('exc')).excecoes).toHaveLength(3)
  })

  it('audita o antes e o depois com as exceções e avisa em tempo real', async () => {
    const ids = setup()
    await setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor)
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ entidade: 'CursoAprender', acao: 'ATUALIZAR', antes: expect.objectContaining({ excecoes: [] }), depois: expect.objectContaining({ excecoes: [{ empresaId: ids.b, perfilId: ids.r3 }] }) }),
    )
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-learning'], 'learning-updated', expect.objectContaining({ tipo: 'acesso' }))
  })

  it('na tela Perfis: tirar o curso do perfil apaga a exceção dele; "Exceto em" lista as empresas bloqueadas só para esse perfil', async () => {
    const ids = setup()
    await setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor)
    await setCourseAccess('exc', bloqueio(ids.c, ids.r3, false), actor)
    await setCourseAccess('exc', bloqueio(ids.a, ids.r2, false), actor)

    const dto = (await getRoleCourses(ids.r3)).cursos[0]!
    expect(dto).toMatchObject({ marcado: true })
    expect([...dto.excecoes].sort()).toEqual(['B', 'C'])
    expect((await getRoleCourses(ids.r2)).cursos[0]!.excecoes).toEqual(['A'])
    expect((await getRoleCourses(ids.r1)).cursos[0]!.excecoes).toEqual([])

    await setRoleCourses(ids.r3, { adicionar: [], remover: [String([...course.rows.values()][0]!._id)] }, actor)
    expect((await getCourse('exc')).excecoes).toEqual([{ empresaId: ids.a, perfilId: ids.r2 }])
  })

  it('a auditoria registra as exceções apagadas: "Desmarcar todos os perfis", tirar o perfil, tirar a empresa, a tela Perfis e a exclusão do perfil', async () => {
    const ids = setup()
    const auditOf = (index: number) => mocks.recordAudit.mock.calls.map(([input]) => input).filter((input) => input.entidade === 'CursoAprender' && input.acao === 'ATUALIZAR')[index]
    await setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor)
    await setCourseAccess('exc', bloqueio(ids.c, ids.r2, false), actor)
    mocks.recordAudit.mockClear()

    // Tirar o perfil 3: some a exceção (B, 3) e fica registrada, com a (C, 2) preservada.
    await setCourseAccess('exc', { tipo: 'perfil', id: ids.r3, marcado: false }, actor)
    expect(auditOf(0).antes.excecoes).toHaveLength(2)
    expect(auditOf(0).depois).toMatchObject({ excecoes: [{ empresaId: ids.c, perfilId: ids.r2 }], excecoesRemovidas: [{ empresaId: ids.b, perfilId: ids.r3 }] })

    // Tirar a empresa C.
    await setCourseAccess('exc', { tipo: 'empresa', id: ids.c, marcado: false }, actor)
    expect(auditOf(1).depois).toMatchObject({ excecoes: [], excecoesRemovidas: [{ empresaId: ids.c, perfilId: ids.r2 }] })

    // Sem exceção apagada não há o campo.
    await setCourseAccess('exc', { tipo: 'perfis', marcado: false }, actor)
    expect(auditOf(2).depois).not.toHaveProperty('excecoesRemovidas')

    // "Desmarcar todos os perfis" com exceções.
    await setCourseAccess('exc', { tipo: 'perfis', marcado: true }, actor)
    await setCourseAccess('exc', { tipo: 'empresa', id: ids.a, marcado: true }, actor)
    await setCourseAccess('exc', bloqueio(ids.a, ids.r1, false), actor)
    mocks.recordAudit.mockClear()
    await setCourseAccess('exc', { tipo: 'perfis', marcado: false }, actor)
    expect(auditOf(0).depois).toMatchObject({ excecoesRemovidas: [{ empresaId: ids.a, perfilId: ids.r1 }] })
  })

  it('a auditoria da tela Perfis e da exclusão do perfil registra as empresas em que o bloqueio foi perdido', async () => {
    const ids = setup()
    const courseId = String([...course.rows.values()][0]!._id)
    await setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor)
    mocks.recordAudit.mockClear()

    await setRoleCourses(ids.r3, { adicionar: [], remover: [courseId] }, actor)
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ entidade: 'CursoAprender', entidadeId: courseId, antes: { perfilComAcesso: true, excecoes: [ids.b] }, depois: { perfilComAcesso: false, perfilId: ids.r3, excecoesRemovidas: [ids.b] } }),
    )
    // Sem bloqueio, a auditoria continua como antes (sem os campos novos).
    await setRoleCourses(ids.r2, { adicionar: [], remover: [courseId] }, actor)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'CursoAprender', antes: { perfilComAcesso: true }, depois: { perfilComAcesso: false, perfilId: ids.r2 } }))

    seedCourse({ slug: 'exc3', empresas: { todas: true, ids: [] }, perfis: [new Types.ObjectId(ids.r1)], excecoes: [{ empresaId: new Types.ObjectId(ids.a), perfilId: new Types.ObjectId(ids.r1) }] })
    mocks.recordAudit.mockClear()
    await removeRoleFromCourses(ids.r1, actor)
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ entidade: 'CursoAprender', antes: { perfilComAcesso: true, perfilId: ids.r1, excecoes: [ids.a] }, depois: { perfilComAcesso: false, motivo: 'Perfil excluído', excecoesRemovidas: [ids.a] } }),
    )
  })

  it('excluir um perfil apaga as exceções dele em todos os cursos', async () => {
    const ids = setup()
    seedCourse({ slug: 'exc2', empresas: { todas: true, ids: [] }, perfis: [new Types.ObjectId(ids.r3)], excecoes: [{ empresaId: new Types.ObjectId(ids.a), perfilId: new Types.ObjectId(ids.r3) }] })
    await setCourseAccess('exc', bloqueio(ids.b, ids.r3, false), actor)
    await setCourseAccess('exc', bloqueio(ids.c, ids.r1, false), actor)

    expect(await removeRoleFromCourses(ids.r3, actor)).toBe(2)
    expect((await getCourse('exc')).excecoes).toEqual([{ empresaId: ids.c, perfilId: ids.r1 }])
    expect((await getCourse('exc2')).excecoes).toEqual([])
  })
})

describe('aulas', () => {
  it('publicar com algo faltando devolve 422 com a lista de pendências', async () => {
    const row = seedCourse()
    const aula = seedLesson(row._id, { video: null })
    const error = await failure(publishLesson(String(aula._id), undefined, actor))
    expect(error).toMatchObject({ status: 422, code: 'LESSON_INCOMPLETE' })
    expect((error?.details as Array<{ field: string }>).map((item) => item.field)).toEqual(['video', 'descricao', 'aprendizados'])
  })

  it('publicar salva antes o conteúdo da tela e publica quando está completo', async () => {
    const row = seedCourse()
    const aula = seedLesson(row._id, { video: { key: 'learning/courses/x/v.mp4', duracaoSegundos: 120 } })
    const published = await publishLesson(String(aula._id), { ...content, capitulos: [{ titulo: 'B', inicioSegundos: 60 }, { titulo: 'A', inicioSegundos: 10 }] }, actor)
    expect(published.status).toBe('publicada')
    expect(published.capitulos.map((item) => item.titulo)).toEqual(['A', 'B'])
  })

  it('capítulo depois do fim do vídeo bloqueia salvar e publicar (422)', async () => {
    const row = seedCourse()
    const aula = seedLesson(row._id, { video: { key: 'k', duracaoSegundos: 60 } })
    const late = { ...content, capitulos: [{ titulo: 'Tarde', inicioSegundos: 90 }] }
    expect(await failure(updateLesson(String(aula._id), late, actor))).toMatchObject({ status: 422, message: 'O capítulo começa depois do fim do vídeo.' })
    expect(await failure(publishLesson(String(aula._id), late, actor))).toMatchObject({ status: 422 })
  })

  it('excluir aula com progresso fora do rascunho é bloqueado; em rascunho ou sem progresso apaga a aula, o progresso e os arquivos', async () => {
    const row = seedCourse()
    const watched = seedLesson(row._id, { status: 'publicada' })
    progress.seed({ userId: 'x', cursoId: row._id, aulaId: watched._id })
    expect(await failure(deleteLesson(String(watched._id), actor))).toMatchObject({ status: 409, code: 'LESSON_HAS_PROGRESS' })

    const draft = seedLesson(row._id, { status: 'rascunho', video: { key: 'learning/courses/x/d.mp4' } })
    progress.seed({ userId: 'y', cursoId: row._id, aulaId: draft._id })
    await deleteLesson(String(draft._id), actor)
    expect(lesson.rows.has(String(draft._id))).toBe(false)
    expect(mocks.deleteFiles).toHaveBeenCalledWith(['learning/courses/x/d.mp4'])
    expect((await listLessons('c-0')).find((item) => item.id === String(watched._id))?.pessoasComProgresso).toBe(1)
  })
})

describe('envio do vídeo', () => {
  const lessonId = () => String(oid())

  it('aula nova nasce só no fim do envio, em rascunho, com o título do arquivo, o quadro como capa e a duração do vídeo', async () => {
    const row = seedCourse({ slug: 'vid' })
    const started = await startVideoUpload({ cursoSlug: 'vid', nomeArquivo: 'boas-vindas_ao-crm.mp4', tamanho: 40 * 1024 * 1024, mimeType: 'video/mp4' })
    expect(lesson.rows.size).toBe(0)
    expect(started).toMatchObject({ uploadId: 'upload-1', totalParts: 3 })

    const saved = await completeVideoUpload(
      { cursoSlug: 'vid', aulaId: started.aulaId, key: started.key, uploadId: 'upload-1', parts: [{ partNumber: 1, etag: 'e1' }], nomeArquivo: 'boas-vindas_ao-crm.mp4', duracaoSegundos: 95, quadroKey: started.frameKey },
      actor,
    )

    expect(saved).toMatchObject({ titulo: 'Boas vindas ao crm', status: 'rascunho', cursoId: String(row._id), capaOrigem: 'video' })
    expect(saved.video).toMatchObject({ duracaoSegundos: 95, nomeArquivo: 'boas-vindas_ao-crm.mp4' })
    expect(lesson.rows.size).toBe(1)
  })

  it('arquivo que o storage recusa (tipo ou tamanho) é apagado e nenhuma aula é criada', async () => {
    seedCourse({ slug: 'vid2' })
    const started = await startVideoUpload({ cursoSlug: 'vid2', nomeArquivo: 'a.mp4', tamanho: 1000, mimeType: 'video/mp4' })
    mocks.headFile.mockImplementation(async () => ({ contentType: 'video/quicktime', contentLength: 1000 }))
    const error = await failure(completeVideoUpload({ cursoSlug: 'vid2', aulaId: started.aulaId, key: started.key, uploadId: 'upload-1', parts: [{ partNumber: 1, etag: 'e' }], nomeArquivo: 'a.mp4', duracaoSegundos: 10 }, actor))
    expect(error).toMatchObject({ status: 422, message: 'Envie um vídeo MP4 de até 500 MB.' })
    expect(lesson.rows.size).toBe(0)
    expect(mocks.deleteFiles).toHaveBeenCalledWith([started.key])
  })

  it('cancelar o envio apaga também o quadro já enviado (nada órfão no storage)', async () => {
    seedCourse({ slug: 'cancel' })
    const started = await startVideoUpload({ cursoSlug: 'cancel', nomeArquivo: 'a.mp4', tamanho: 1000, mimeType: 'video/mp4' })
    await abortVideoUpload({ key: started.key, uploadId: 'upload-1', frameKey: started.frameKey })
    expect(mocks.abortMultipartUpload).toHaveBeenCalledWith(started.key, 'upload-1')
    expect(mocks.deleteFiles).toHaveBeenCalledWith([started.frameKey])
    expect(await failure(abortVideoUpload({ key: 'fora/x.mp4', uploadId: 'u' }))).toMatchObject({ status: 400 })
  })

  it('o abort só apaga quadro da própria aula e não referenciado: vídeo, capa ou quadro de outra aula/gravado são recusados (400) e nada é apagado', async () => {
    const row = seedCourse({ slug: 'seguro' })
    const mine = `learning/courses/${row._id}/aulas/a1/`
    const other = `learning/courses/${row._id}/aulas/a2/`
    const saved = seedLesson(row._id, { video: { key: `${other}video-x.mp4` }, quadroKey: `${other}quadro-1.jpg`, capa: { key: `${other}capa-1.png`, origem: 'enviada' } })
    expect(saved).toBeTruthy()
    const key = `${mine}video-novo.mp4`

    for (const frameKey of [`${other}video-x.mp4`, `${other}capa-1.png`, `${other}quadro-1.jpg`, `${mine}video-novo.mp4`, `learning/courses/${row._id}/capa.png`, `${mine}../a2/quadro-1.jpg`]) {
      expect(await failure(abortVideoUpload({ key, uploadId: 'u', frameKey }))).toMatchObject({ status: 400, code: 'INVALID_KEY' })
    }
    expect(mocks.deleteFiles).not.toHaveBeenCalled()
    expect(mocks.abortMultipartUpload).not.toHaveBeenCalled()

    await abortVideoUpload({ key, uploadId: 'u', frameKey: `${mine}quadro-99.jpg` })
    expect(mocks.deleteFiles).toHaveBeenCalledWith([`${mine}quadro-99.jpg`])
  })

  it('vídeo recusado no complete também apaga o quadro enviado junto', async () => {
    seedCourse({ slug: 'orfao' })
    const started = await startVideoUpload({ cursoSlug: 'orfao', nomeArquivo: 'a.mp4', tamanho: 1000, mimeType: 'video/mp4' })
    mocks.headFile.mockImplementation(async () => ({ contentType: 'video/quicktime', contentLength: 1000 }))
    await failure(completeVideoUpload({ cursoSlug: 'orfao', aulaId: started.aulaId, key: started.key, uploadId: 'upload-1', parts: [{ partNumber: 1, etag: 'e' }], nomeArquivo: 'a.mp4', duracaoSegundos: 10, quadroKey: started.frameKey }, actor))
    expect(mocks.deleteFiles).toHaveBeenCalledWith([started.key])
    expect(mocks.deleteFiles).toHaveBeenCalledWith([started.frameKey])
  })

  it('chave de outro curso ou aula é recusada', async () => {
    seedCourse({ slug: 'vid3' })
    const error = await failure(completeVideoUpload({ cursoSlug: 'vid3', aulaId: lessonId(), key: 'learning/courses/outro/aulas/x/video.mp4', uploadId: 'u', parts: [{ partNumber: 1, etag: 'e' }], nomeArquivo: 'a.mp4', duracaoSegundos: 10 }, actor))
    expect(error).toMatchObject({ status: 400, code: 'INVALID_KEY' })
  })

  it('trocar o vídeo de aula já assistida exige confirmação; ao concluir, quem estava no meio recomeça e quem concluiu continua concluído; o arquivo antigo é apagado', async () => {
    const row = seedCourse({ slug: 'troca' })
    const aula = seedLesson(row._id, { video: { key: `learning/courses/${row._id}/aulas/old/video-antigo.mp4`, nomeArquivo: 'antigo.mp4', duracaoSegundos: 100 } })
    progress.seed({ userId: 'meio', cursoId: row._id, aulaId: aula._id, posicaoSegundos: 50, maisAdianteSegundos: 70, concluida: false })
    progress.seed({ userId: 'fim', cursoId: row._id, aulaId: aula._id, posicaoSegundos: 99, maisAdianteSegundos: 100, concluida: true })
    const body = { cursoSlug: 'troca', aulaId: String(aula._id), nomeArquivo: 'novo.mp4', tamanho: 1000, mimeType: 'video/mp4' as const }

    const blocked = await failure(startVideoUpload(body))
    expect(blocked).toMatchObject({ status: 409, code: 'VIDEO_REPLACE_NEEDS_CONFIRM' })
    expect(mocks.createMultipartUpload).not.toHaveBeenCalled()

    const started = await startVideoUpload({ ...body, confirmaTroca: true })
    const saved = await completeVideoUpload({ cursoSlug: 'troca', aulaId: String(aula._id), key: started.key, uploadId: 'upload-1', parts: [{ partNumber: 1, etag: 'e' }], nomeArquivo: 'novo.mp4', duracaoSegundos: 200 }, actor)

    expect(saved.video?.nomeArquivo).toBe('novo.mp4')
    const byUser = Object.fromEntries([...progress.rows.values()].map((item) => [item.userId, item]))
    expect(byUser.meio).toMatchObject({ posicaoSegundos: 0, maisAdianteSegundos: 0, concluida: false })
    expect(byUser.fim).toMatchObject({ posicaoSegundos: 99, concluida: true })
    expect(mocks.deleteFiles).toHaveBeenCalledWith([`learning/courses/${row._id}/aulas/old/video-antigo.mp4`])
  })
})
