import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { buildAuthContext, type AuthContext } from '@/lib/auth/context'
import { IDS, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'
import { category, company, course, lesson, progress, resetLearningFakes } from '../../helpers/learning-fakes'

const mocks = vi.hoisted(() => ({
  recordAudit: vi.fn(),
  publishToChannels: vi.fn(),
  getFileUrl: vi.fn(),
  findActiveCompanyBySlug: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.publishToChannels }))
vi.mock('@/lib/storage/s3', () => ({ getFileUrl: mocks.getFileUrl, deleteFiles: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ findActiveCompanyBySlug: mocks.findActiveCompanyBySlug }))
vi.mock('@/lib/db/models/LearningCourse', async () => ({ LearningCourse: (await import('../../helpers/learning-fakes')).course.Model }))
vi.mock('@/lib/db/models/LearningLesson', async () => ({ LearningLesson: (await import('../../helpers/learning-fakes')).lesson.Model }))
vi.mock('@/lib/db/models/LearningProgress', async () => ({ LearningProgress: (await import('../../helpers/learning-fakes')).progress.Model }))
vi.mock('@/lib/db/models/LearningCategory', async () => ({ LearningCategory: (await import('../../helpers/learning-fakes')).category.Model }))
vi.mock('@/lib/db/models/Company', async () => ({ Company: (await import('../../helpers/learning-fakes')).company.Model }))

import { getStudentCatalog, getStudentCourse, getStudentLesson, listCompleted } from '@/features/learning/services/student-catalog'
import { getStudentHome } from '@/features/learning/services/student-home'
import { completeLesson, resetProgress, saveLessonPosition, uncompleteLesson } from '@/features/learning/services/student-progress-service'
import { publishLearningEvent } from '@/features/learning/services/shared'
import { resolveStudentViewer } from '@/features/learning/services/student-viewer'

const oid = (hex?: string) => (hex ? new Types.ObjectId(hex) : new Types.ObjectId())
const COMPANY_A = oid(IDS.companyA)
const COMPANY_B = oid(IDS.companyB)
const ROLE = 'role-vendedor'
const failure = async (promise: Promise<unknown>) => promise.then(() => null, (error: { status?: number; code?: string; message?: string }) => error)

/** Vendedor vinculado à empresa A (ou ao que for passado) com o perfil "vendedor". */
function seller(links: string[] = [IDS.companyA], overrides: Parameters<typeof makeUser>[2] = {}): AuthContext {
  return buildAuthContext(makeUser(['vendedor'], links.map((id) => vinculo(id)), overrides))
}
const admin = () => buildAuthContext(makeUser(['admin']))

const categoria = category.seed({ nome: 'Vendas', nomeNormalizado: 'vendas', ativa: true })

function seedCourse(data: Record<string, unknown> = {}) {
  return course.seed({
    slug: `curso-${course.rows.size + 1}`,
    titulo: `Curso ${course.rows.size + 1}`,
    categoriaId: categoria._id,
    status: 'publicado',
    ordem: course.rows.size,
    empresas: { todas: true, ids: [] },
    perfis: [ROLE],
    boasVindas: false,
    ...data,
  })
}
function seedLesson(cursoId: unknown, data: Record<string, unknown> = {}) {
  return lesson.seed({
    cursoId,
    ordem: lesson.rows.size,
    status: 'publicada',
    titulo: `Aula ${lesson.rows.size + 1}`,
    descricao: '',
    aprendizados: [],
    telas: [],
    video: { key: `learning/v-${lesson.rows.size}.mp4`, nomeArquivo: 'v.mp4', tamanho: 1, duracaoSegundos: 100 },
    quadroKey: `learning/q-${lesson.rows.size}.jpg`,
    capa: null,
    capitulos: [],
    ...data,
  })
}
const seedProgress = (userId: string, aula: { _id: unknown; cursoId: unknown }, data: Record<string, unknown> = {}) =>
  progress.seed({ userId, cursoId: aula.cursoId, aulaId: aula._id, posicaoSegundos: 0, maisAdianteSegundos: 0, concluida: false, concluidaEm: null, ...data })
const idOf = (row: { _id: unknown }) => String(row._id)
const auditCalls = (acao: string) => mocks.recordAudit.mock.calls.map(([input]) => input).filter((input) => input.acao === acao)

beforeEach(() => {
  vi.clearAllMocks()
  resetLearningFakes()
  category.seed({ ...categoria })
  company.seed({ _id: COMPANY_A, slug: 'acme', nome: 'Acme', ativa: true })
  company.seed({ _id: COMPANY_B, slug: 'beta', nome: 'Beta', ativa: true })
  mocks.getFileUrl.mockImplementation(async (key: string) => `https://signed.test/${key}`)
  mocks.findActiveCompanyBySlug.mockImplementation(async (slug: string) => {
    const row = [...company.rows.values()].find((item) => item.slug === slug && item.ativa)
    return row ? { id: String(row._id), slug: row.slug, nome: row.nome, cores: { primaria: '#0B57C4' }, logoKey: null, entrada: false } : null
  })
})

describe('quem vê o curso', () => {
  it('mostra o curso publicado, com aula publicada, liberado para a empresa E o perfil, e o Administrador vê todos', async () => {
    const visible = seedCourse({ slug: 'liberado' })
    seedLesson(visible._id)
    const noRole = seedCourse({ slug: 'sem-perfil', perfis: [] })
    seedLesson(noRole._id)
    const draft = seedCourse({ slug: 'rascunho', status: 'rascunho' })
    seedLesson(draft._id)
    const archived = seedCourse({ slug: 'arquivado', status: 'arquivado' })
    seedLesson(archived._id)
    const noLesson = seedCourse({ slug: 'sem-aula' })
    seedLesson(noLesson._id, { status: 'rascunho' })
    const otherCompany = seedCourse({ slug: 'outra-empresa', empresas: { todas: false, ids: [COMPANY_B] } })
    seedLesson(otherCompany._id)

    expect((await getStudentCatalog(seller())).cursos.map((c) => c.slug)).toEqual(['liberado'])
    expect((await getStudentCatalog(admin())).cursos.map((c) => c.slug).sort()).toEqual(['liberado', 'outra-empresa', 'sem-perfil'])
  })

  it('empresas e perfis somam entre si: basta uma empresa liberada e um perfil liberado', async () => {
    const c = seedCourse({ slug: 'selecionadas', empresas: { todas: false, ids: [COMPANY_B] } })
    seedLesson(c._id)
    expect((await getStudentCatalog(seller([IDS.companyA]))).cursos).toEqual([])
    expect((await getStudentCatalog(seller([IDS.companyA, IDS.companyB]))).cursos.map((x) => x.slug)).toEqual(['selecionadas'])
  })

  it('exceção: o perfil bloqueado numa empresa não vê o curso por ela (catálogo, curso e aula dão o mesmo 404), mas vê pelas outras empresas', async () => {
    const c = seedCourse({ slug: 'bloqueado', excecoes: [{ empresaId: COMPANY_A, perfilId: ROLE }] })
    const aula = seedLesson(c._id)

    // Só da empresa A: bloqueado em tudo, e é o mesmo 404 de um curso inexistente.
    expect((await getStudentCatalog(seller([IDS.companyA]))).cursos).toEqual([])
    const [semCurso, semAula, inexistente] = await Promise.all([failure(getStudentCourse(seller([IDS.companyA]), 'bloqueado')), failure(getStudentLesson(seller([IDS.companyA]), 'bloqueado', idOf(aula))), failure(getStudentCourse(seller([IDS.companyA]), 'nao-existe'))])
    for (const error of [semCurso, semAula]) expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND', message: inexistente!.message })

    // Da empresa B, ou das duas: vê pela B. O Administrador vê sempre.
    expect((await getStudentCatalog(seller([IDS.companyB]))).cursos.map((x) => x.slug)).toEqual(['bloqueado'])
    expect((await getStudentCatalog(seller([IDS.companyA, IDS.companyB]))).cursos.map((x) => x.slug)).toEqual(['bloqueado'])
    expect((await getStudentCourse(seller([IDS.companyA, IDS.companyB]), 'bloqueado')).slug).toBe('bloqueado')
    expect((await getStudentCatalog(admin())).cursos.map((x) => x.slug)).toEqual(['bloqueado'])
  })

  it('exceção de outro perfil ou de outra empresa não afeta quem não foi bloqueado', async () => {
    const c = seedCourse({ slug: 'outro-par', excecoes: [{ empresaId: COMPANY_B, perfilId: ROLE }, { empresaId: COMPANY_A, perfilId: 'role-outro' }] })
    seedLesson(c._id)
    expect((await getStudentCatalog(seller([IDS.companyA]))).cursos.map((x) => x.slug)).toEqual(['outro-par'])
    expect((await getStudentCatalog(seller([IDS.companyB]))).cursos).toEqual([])
  })

  it('empresa inativa e perfil inativo não liberam o curso; sem empresa vinculada vê o estado vazio', async () => {
    const c = seedCourse({ slug: 'qualquer', empresas: { todas: true, ids: [] } })
    seedLesson(c._id)
    company.rows.get(String(COMPANY_A))!.ativa = false
    expect((await getStudentCatalog(seller([IDS.companyA]))).cursos).toEqual([])
    company.rows.get(String(COMPANY_A))!.ativa = true
    expect((await getStudentCatalog(seller([]))).cursos).toEqual([])
    const inactiveRole = buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [makeRoleRow('vendedor', { ativo: false })] }))
    expect((await getStudentCatalog(inactiveRole)).cursos).toEqual([])
  })

  it('só as aulas publicadas aparecem, na ordem do painel, com duração, capa assinada e o progresso da pessoa', async () => {
    const c = seedCourse({ slug: 'ordem' })
    const second = seedLesson(c._id, { ordem: 2, titulo: 'B' })
    const first = seedLesson(c._id, { ordem: 1, titulo: 'A' })
    seedLesson(c._id, { ordem: 3, titulo: 'Rascunho', status: 'rascunho' })
    seedProgress(IDS.user, first, { maisAdianteSegundos: 40, posicaoSegundos: 30 })
    seedProgress('outra-pessoa', second, { concluida: true })

    const [dto] = (await getStudentCatalog(seller())).cursos
    expect(dto!.aulas.map((a) => a.titulo)).toEqual(['A', 'B'])
    expect(dto!.aulas[0]).toMatchObject({ duracaoSegundos: 100, capaUrl: expect.stringContaining('https://signed.test/learning/q-'), progresso: { posicaoSegundos: 30, maisAdianteSegundos: 40, concluida: false } })
    expect(dto!.aulas[1]!.progresso).toBeNull()
    expect(dto!.capaUrl).toBe(dto!.aulas[0]!.capaUrl)
  })

  it('o filtro de categoria só traz categorias ativas que têm curso liberado', async () => {
    const inactive = category.seed({ nome: 'Antiga', nomeNormalizado: 'antiga', ativa: false })
    const unused = category.seed({ nome: 'Sem curso', nomeNormalizado: 'sem curso', ativa: true })
    const a = seedCourse({ slug: 'a' })
    seedLesson(a._id)
    const b = seedCourse({ slug: 'b', categoriaId: inactive._id })
    seedLesson(b._id)
    const catalog = await getStudentCatalog(seller())
    expect(catalog.categorias).toEqual([{ id: idOf(categoria), nome: 'Vendas' }])
    expect(catalog.categorias.map((c) => c.id)).not.toContain(idOf(unused))
  })
})

describe('leitura enxuta das empresas (cada gravação de posição passa por aqui)', () => {
  it('o Administrador não consulta as empresas', async () => {
    const find = vi.spyOn(company.Model, 'find')
    expect(await resolveStudentViewer(admin())).toMatchObject({ isAdmin: true, companyIds: [] })
    expect(find).not.toHaveBeenCalled()
    find.mockRestore()
  })

  it('acesso por vínculo lê só as empresas vinculadas (ativas) e só o id', async () => {
    const find = vi.spyOn(company.Model, 'find')
    const viewer = await resolveStudentViewer(seller([IDS.companyA]))
    expect(viewer.companyIds).toEqual([IDS.companyA])
    expect(find).toHaveBeenCalledTimes(1)
    expect(find.mock.calls[0]![0]).toEqual({ _id: { $in: [COMPANY_A] }, ativa: true })
    find.mockRestore()
  })

  it('sem vínculo válido não consulta nada', async () => {
    const find = vi.spyOn(company.Model, 'find')
    expect((await resolveStudentViewer(seller([]))).companyIds).toEqual([])
    expect(find).not.toHaveBeenCalled()
    find.mockRestore()
  })

  it('acesso a todas as empresas lê as ativas (só o id)', async () => {
    const find = vi.spyOn(company.Model, 'find')
    const all = buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [makeRoleRow('vendedor', { escopos: [] })] }))
    expect(all.companyAccess).toBe('all')
    expect((await resolveStudentViewer(all)).companyIds.sort()).toEqual([IDS.companyA, IDS.companyB])
    expect(find.mock.calls[0]![0]).toEqual({ ativa: true })
    find.mockRestore()
  })
})

describe('"não encontrado" é sempre a mesma resposta', () => {
  it('curso inexistente, rascunho e não liberado dão o mesmo 404 (curso e aula)', async () => {
    const draft = seedCourse({ slug: 'rascunho', status: 'rascunho' })
    const draftLesson = seedLesson(draft._id)
    const hidden = seedCourse({ slug: 'oculto', perfis: [] })
    const hiddenLesson = seedLesson(hidden._id)
    const errors = await Promise.all([
      failure(getStudentCourse(seller(), 'nao-existe')),
      failure(getStudentCourse(seller(), 'rascunho')),
      failure(getStudentCourse(seller(), 'oculto')),
      failure(getStudentLesson(seller(), 'oculto', idOf(hiddenLesson))),
      failure(getStudentLesson(seller(), 'rascunho', idOf(draftLesson))),
      failure(getStudentLesson(seller(), 'nao-existe', idOf(hiddenLesson))),
    ])
    for (const error of errors) expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND', message: errors[0]!.message })
    expect(mocks.getFileUrl).not.toHaveBeenCalled()
  })

  it('aula de outro curso do endereço, aula em rascunho e id inválido dão 404; o Administrador abre qualquer curso publicado', async () => {
    const a = seedCourse({ slug: 'a' })
    const b = seedCourse({ slug: 'b' })
    const lessonA = seedLesson(a._id)
    const lessonB = seedLesson(b._id)
    const draftLesson = seedLesson(a._id, { status: 'rascunho' })
    expect(await failure(getStudentLesson(seller(), 'a', idOf(lessonB)))).toMatchObject({ status: 404 })
    expect(await failure(getStudentLesson(seller(), 'a', idOf(draftLesson)))).toMatchObject({ status: 404 })
    expect(await failure(getStudentLesson(seller(), 'a', 'não-é-id'))).toMatchObject({ status: 404 })
    expect((await getStudentLesson(admin(), 'a', idOf(lessonA))).aula.id).toBe(idOf(lessonA))
  })

  it('o endereço do curso não diferencia maiúsculas e minúsculas', async () => {
    const c = seedCourse({ slug: 'vendas' })
    seedLesson(c._id)
    expect((await getStudentCourse(seller(), 'VENDAS')).slug).toBe('vendas')
  })
})

describe('aula com vídeo', () => {
  it('assina o vídeo por cerca de 6 horas só depois de confirmar que a pessoa vê o curso e devolve os capítulos em ordem', async () => {
    const c = seedCourse({ slug: 'video' })
    const a = seedLesson(c._id, { capitulos: [{ titulo: 'Fim', inicioSegundos: 60 }, { titulo: 'Início', inicioSegundos: 0 }] })
    const detail = await getStudentLesson(seller(), 'video', idOf(a))
    expect(detail.videoUrl).toBe(`https://signed.test/${a.video.key}`)
    expect(mocks.getFileUrl).toHaveBeenCalledWith(a.video.key, { audience: 'browser', expiresIn: 21_600 })
    expect(detail.capitulos.map((x) => x.titulo)).toEqual(['Início', 'Fim'])
    expect(detail.curso.aulas).toHaveLength(1)
  })

  it('aula sem arquivo de vídeo devolve videoUrl nulo (a tela mostra "Vídeo indisponível")', async () => {
    const c = seedCourse({ slug: 'sem-video' })
    const a = seedLesson(c._id, { video: null })
    expect((await getStudentLesson(seller(), 'sem-video', idOf(a))).videoUrl).toBeNull()
  })

  it('falha ao assinar o vídeo não derruba a aula', async () => {
    const c = seedCourse({ slug: 'falha' })
    const a = seedLesson(c._id)
    mocks.getFileUrl.mockRejectedValue(new Error('s3 fora do ar'))
    const detail = await getStudentLesson(seller(), 'falha', idOf(a))
    expect(detail.videoUrl).toBeNull()
    expect(detail.aula.capaUrl).toBeNull()
  })
})

describe('gravação do progresso', () => {
  function setup(duracao = 100) {
    const c = seedCourse({ slug: 'progresso' })
    const a = seedLesson(c._id, { video: { key: 'v.mp4', nomeArquivo: 'v.mp4', tamanho: 1, duracaoSegundos: duracao } })
    return { c, a, aulaId: idOf(a) }
  }
  const stored = (aulaId: string) => [...progress.rows.values()].filter((row) => String(row.aulaId) === aulaId)

  it('cria o registro da pessoa, guarda a posição e audita o início uma única vez', async () => {
    const { aulaId } = setup()
    const first = await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 10, maisAdianteSegundos: 10 })
    expect(first).toMatchObject({ posicaoSegundos: 10, maisAdianteSegundos: 10, concluida: false })
    await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 20, maisAdianteSegundos: 20 })
    expect(stored(aulaId)).toHaveLength(1)
    expect(stored(aulaId)[0]).toMatchObject({ userId: IDS.user, posicaoSegundos: 20 })
    expect(auditCalls('INICIAR')).toHaveLength(1)
    expect(auditCalls('INICIAR')[0]).toMatchObject({ entidade: 'ProgressoAprender', entidadeId: aulaId, userId: IDS.user })
    expect(auditCalls('INICIAR')[0]).not.toHaveProperty('companyId')
  })

  it('o ponto mais adiante só aumenta: voltar o vídeo ou gravar de outra aba menor não o reduz', async () => {
    const { aulaId } = setup()
    await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 60, maisAdianteSegundos: 60 })
    const back = await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 15, maisAdianteSegundos: 15 })
    expect(back).toMatchObject({ posicaoSegundos: 15, maisAdianteSegundos: 60 })
  })

  it('limita ao fim do vídeo e ignora valores fora da duração', async () => {
    const { aulaId } = setup(100)
    const saved = await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 40, maisAdianteSegundos: 5000 })
    expect(saved.maisAdianteSegundos).toBe(100)
    expect(saved.concluida).toBe(true)
  })

  it('conclui sozinha ao chegar a 90%, audita com origem "automatica" e não repete a auditoria', async () => {
    const { aulaId } = setup(100)
    await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 89, maisAdianteSegundos: 89 })
    expect(stored(aulaId)[0]!.concluida).toBe(false)
    const done = await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 90, maisAdianteSegundos: 90 })
    expect(done.concluida).toBe(true)
    expect(done.concluidaEm).not.toBeNull()
    await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 95, maisAdianteSegundos: 95 })
    expect(auditCalls('CONCLUIR')).toHaveLength(1)
    expect(auditCalls('CONCLUIR')[0]).toMatchObject({ depois: { origem: 'automatica', concluida: true } })
  })

  it('a gravação de posição nunca desfaz a conclusão (voltar o vídeo não desmarca)', async () => {
    const { aulaId } = setup(100)
    await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 95, maisAdianteSegundos: 95 })
    const back = await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 3, maisAdianteSegundos: 3 })
    expect(back).toMatchObject({ concluida: true, posicaoSegundos: 3, maisAdianteSegundos: 95 })
  })

  it('duas abas gravando: vale o maior ponto e a conclusão é auditada uma só vez', async () => {
    const { aulaId } = setup(100)
    await Promise.all([
      saveLessonPosition(seller(), aulaId, { posicaoSegundos: 92, maisAdianteSegundos: 92 }),
      saveLessonPosition(seller(), aulaId, { posicaoSegundos: 50, maisAdianteSegundos: 50 }),
    ])
    expect(stored(aulaId)).toHaveLength(1)
    expect(stored(aulaId)[0]).toMatchObject({ maisAdianteSegundos: 92, concluida: true })
    expect(auditCalls('CONCLUIR')).toHaveLength(1)
  })

  it('duração desconhecida (zero) não conclui sozinha', async () => {
    const { aulaId } = setup(0)
    const saved = await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 500, maisAdianteSegundos: 500 })
    expect(saved.concluida).toBe(false)
    expect(auditCalls('CONCLUIR')).toHaveLength(0)
  })

  it('"Marcar como concluída" é idempotente: audita "manual" uma única vez e não conta como início', async () => {
    const { aulaId } = setup()
    const first = await completeLesson(seller(), aulaId)
    const again = await completeLesson(seller(), aulaId)
    expect(first.concluida).toBe(true)
    expect(again.concluida).toBe(true)
    expect(stored(aulaId)).toHaveLength(1)
    expect(auditCalls('CONCLUIR')).toHaveLength(1)
    expect(auditCalls('CONCLUIR')[0]).toMatchObject({ depois: { origem: 'manual' } })
    expect(auditCalls('INICIAR')).toHaveLength(0)
  })

  it('"Desmarcar conclusão" não gera auditoria e a gravação seguinte não conclui de novo', async () => {
    const { aulaId } = setup(100)
    await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 95, maisAdianteSegundos: 95 })
    mocks.recordAudit.mockClear()
    const undone = await uncompleteLesson(seller(), aulaId)
    expect(undone).toMatchObject({ concluida: false, concluidaEm: null, maisAdianteSegundos: 95 })
    const next = await saveLessonPosition(seller(), aulaId, { posicaoSegundos: 96, maisAdianteSegundos: 96 })
    expect(next.concluida).toBe(false)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('desmarcar uma aula sem registro não falha e não cria progresso', async () => {
    const { aulaId } = setup()
    expect(await uncompleteLesson(seller(), aulaId)).toMatchObject({ concluida: false, posicaoSegundos: 0 })
    expect(stored(aulaId)).toHaveLength(0)
  })

  it('aula que deixou de ser visível entre o carregamento e o envio dá 404 e não grava nada', async () => {
    const { c, aulaId } = setup()
    c.perfis = []
    course.rows.get(idOf(c))!.perfis = []
    for (const run of [
      () => saveLessonPosition(seller(), aulaId, { posicaoSegundos: 1, maisAdianteSegundos: 1 }),
      () => completeLesson(seller(), aulaId),
      () => uncompleteLesson(seller(), aulaId),
    ]) {
      expect(await failure(run())).toMatchObject({ status: 404, code: 'NOT_FOUND' })
    }
    expect(progress.rows.size).toBe(0)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('aula em rascunho e id que não existe dão 404', async () => {
    const c = seedCourse({ slug: 'x' })
    const draft = seedLesson(c._id, { status: 'rascunho' })
    expect(await failure(saveLessonPosition(seller(), idOf(draft), { posicaoSegundos: 1, maisAdianteSegundos: 1 }))).toMatchObject({ status: 404 })
    expect(await failure(saveLessonPosition(seller(), 'xyz', { posicaoSegundos: 1, maisAdianteSegundos: 1 }))).toMatchObject({ status: 404 })
  })

  it('em "Visualizar como" o progresso é sempre o da pessoa logada, mesmo vendo os cursos do perfil simulado', async () => {
    const { aulaId } = setup()
    const simulated = { ...seller(), subjectId: 'alvo-simulado' } as AuthContext
    await saveLessonPosition(simulated, aulaId, { posicaoSegundos: 7, maisAdianteSegundos: 7 })
    expect(stored(aulaId)[0]!.userId).toBe(IDS.user)
  })
})

describe('Recomeçar progresso', () => {
  it('apaga só o progresso dos cursos liberados agora e o oculto reaparece quando o curso volta', async () => {
    const shown = seedCourse({ slug: 'liberado' })
    const shownLesson = seedLesson(shown._id)
    const hidden = seedCourse({ slug: 'oculto', perfis: [] })
    const hiddenLesson = seedLesson(hidden._id)
    seedProgress(IDS.user, shownLesson, { maisAdianteSegundos: 50 })
    seedProgress(IDS.user, hiddenLesson, { maisAdianteSegundos: 80 })
    seedProgress('outra-pessoa', shownLesson, { maisAdianteSegundos: 10 })

    expect(await resetProgress(seller())).toEqual({ aulasApagadas: 1 })
    const left = [...progress.rows.values()].map((row) => `${row.userId}:${String(row.aulaId) === idOf(shownLesson) ? 'liberada' : 'oculta'}`)
    expect(left.sort()).toEqual([`${IDS.user}:oculta`, 'outra-pessoa:liberada'])
    expect(auditCalls('RECOMECAR')).toHaveLength(1)
    expect(auditCalls('RECOMECAR')[0]).toMatchObject({ entidade: 'ProgressoAprender', depois: { aulasApagadas: 1 } })

    course.rows.get(idOf(hidden))!.perfis = [ROLE]
    const [back] = (await getStudentCatalog(seller())).cursos.filter((c) => c.slug === 'oculto')
    expect(back!.aulas[0]!.progresso).toMatchObject({ maisAdianteSegundos: 80 })
  })

  it('sem nada para apagar não audita; sem cursos liberados devolve zero', async () => {
    expect(await resetProgress(seller())).toEqual({ aulasApagadas: 0 })
    const c = seedCourse({ slug: 'a' })
    seedLesson(c._id)
    expect(await resetProgress(seller())).toEqual({ aulasApagadas: 0 })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })
})

describe('aulas concluídas', () => {
  it('lista da mais recente para a mais antiga, só dos cursos liberados', async () => {
    const shown = seedCourse({ slug: 'liberado' })
    const hidden = seedCourse({ slug: 'oculto', perfis: [] })
    const a = seedLesson(shown._id, { titulo: 'Antiga' })
    const b = seedLesson(shown._id, { titulo: 'Recente' })
    const c = seedLesson(hidden._id, { titulo: 'Oculta' })
    seedProgress(IDS.user, a, { concluida: true, concluidaEm: new Date('2026-11-01T10:00:00Z') })
    seedProgress(IDS.user, b, { concluida: true, concluidaEm: new Date('2026-11-04T10:00:00Z') })
    seedProgress(IDS.user, c, { concluida: true, concluidaEm: new Date('2026-11-05T10:00:00Z') })
    expect((await listCompleted(seller())).map((item) => item.titulo)).toEqual(['Recente', 'Antiga'])
  })
})

describe('Início', () => {
  it('"Continue de onde parou" é a aula em andamento mais recente e o "Comece por aqui" fica de fora', async () => {
    const c = seedCourse({ slug: 'a' })
    const older = seedLesson(c._id, { titulo: 'Mais antiga' })
    const newer = seedLesson(c._id, { titulo: 'Mais nova' })
    seedProgress(IDS.user, older, { maisAdianteSegundos: 10, updatedAt: new Date('2026-11-01T10:00:00Z') })
    seedProgress(IDS.user, newer, { maisAdianteSegundos: 10, updatedAt: new Date('2026-11-03T10:00:00Z') })
    const home = await getStudentHome(seller(), {})
    expect(home.continuar).toMatchObject({ aulaId: idOf(newer), cursoSlug: 'a', percentAssistido: 10 }) // 10 s de 100 s
    expect(home.comeceAqui).toBeNull()
    expect(home.ajuda).toBeNull()
    expect(home.semCursos).toBe(false)
  })

  it('sem progresso mostra a primeira aula do curso de boas-vindas; sem ele (não liberado), a do primeiro curso liberado', async () => {
    const first = seedCourse({ slug: 'primeiro', ordem: 1 })
    const firstLesson = seedLesson(first._id, { ordem: 1 })
    const welcome = seedCourse({ slug: 'bem-vindo', ordem: 2, boasVindas: true })
    const welcomeLesson = seedLesson(welcome._id, { ordem: 1 })
    expect((await getStudentHome(seller(), {})).comeceAqui?.aulaId).toBe(idOf(welcomeLesson))
    welcome.perfis = []
    course.rows.get(idOf(welcome))!.perfis = []
    expect((await getStudentHome(seller(), {})).comeceAqui?.aulaId).toBe(idOf(firstLesson))
  })

  it('números e totais só consideram cursos liberados', async () => {
    const shown = seedCourse({ slug: 'a' })
    const hidden = seedCourse({ slug: 'b', perfis: [] })
    const done = seedLesson(shown._id, { video: { key: 'v', duracaoSegundos: 120 } })
    const hiddenDone = seedLesson(hidden._id, { video: { key: 'v', duracaoSegundos: 600 } })
    seedLesson(hidden._id, { video: { key: 'v', duracaoSegundos: 600 } })
    seedProgress(IDS.user, done, { concluida: true, concluidaEm: new Date() })
    seedProgress(IDS.user, hiddenDone, { concluida: true, concluidaEm: new Date() })
    expect((await getStudentHome(seller(), {})).numeros).toEqual({ aulasConcluidas: 1, cursosConcluidos: 1, minutosAssistidos: 2, aulasTotal: 1, cursosTotal: 1, minutosTotal: 2 })
  })

  it('sem nenhum curso liberado marca o estado vazio', async () => {
    expect(await getStudentHome(seller(), {})).toMatchObject({ semCursos: true, continuar: null, comeceAqui: null })
  })

  describe('ajuda para a tela de origem', () => {
    it('lista as aulas dos cursos liberados que ensinam a tela, com o rótulo do menu', async () => {
      const c = seedCourse({ slug: 'vendas' })
      const funil = seedLesson(c._id, { titulo: 'Funil', telas: ['/funil'] })
      seedLesson(c._id, { titulo: 'Campanhas', telas: ['/campanhas'] })
      const help = (await getStudentHome(seller(), { empresa: 'acme', tela: '/funil' })).ajuda
      expect(help).toMatchObject({ empresa: { slug: 'acme', nome: 'Acme' }, telaLabel: 'Funil' })
      expect(help!.aulas.map((a) => a.aulaId)).toEqual([idOf(funil)])
      expect(help!.aulas[0]).toMatchObject({ percentAssistido: 0 })
    })

    it('aulas de cursos não liberados não entram: a tela fica "sem aula"', async () => {
      const hidden = seedCourse({ slug: 'oculto', perfis: [] })
      seedLesson(hidden._id, { telas: ['/funil'] })
      const help = (await getStudentHome(seller(), { empresa: 'acme', tela: '/funil' })).ajuda
      expect(help).toMatchObject({ telaLabel: 'Funil', aulas: [] })
    })

    it('tela desconhecida mantém o bloco, sem rótulo e sem aulas', async () => {
      const c = seedCourse({ slug: 'a' })
      seedLesson(c._id, { telas: ['/funil'] })
      expect((await getStudentHome(seller(), { empresa: 'acme', tela: '/nao-existe' })).ajuda).toMatchObject({ telaLabel: null, aulas: [] })
      expect((await getStudentHome(seller(), { empresa: 'acme' })).ajuda).toMatchObject({ telaLabel: null, aulas: [] })
    })

    it('empresa inexistente, inativa ou sem acesso é ignorada em silêncio (mesma resposta, sem revelar a empresa)', async () => {
      const c = seedCourse({ slug: 'a' })
      seedLesson(c._id, { telas: ['/funil'] })
      company.rows.get(String(COMPANY_B))!.ativa = false
      const results = await Promise.all([
        getStudentHome(seller([IDS.companyA]), { empresa: 'nao-existe', tela: '/funil' }),
        getStudentHome(seller([IDS.companyA]), { empresa: 'beta', tela: '/funil' }),
        getStudentHome(seller([IDS.companyB]), { empresa: 'acme', tela: '/funil' }),
      ])
      for (const home of results) expect(home.ajuda).toBeNull()
      company.rows.get(String(COMPANY_B))!.ativa = true
      expect((await getStudentHome(seller([IDS.companyA]), { empresa: 'beta', tela: '/funil' })).ajuda).toBeNull()
    })
  })
})

describe('tempo real dos alunos', () => {
  it('avisa o canal dos alunos só com { tipo, cursoId } (sem aulaId nem progresso) e o do painel com o payload completo', async () => {
    await publishLearningEvent({ tipo: 'aula', cursoId: 'c1', aulaId: 'a1' })
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-learning'], 'learning-updated', { tipo: 'aula', cursoId: 'c1', aulaId: 'a1' })
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-learning-catalog'], 'learning-catalog-updated', { tipo: 'aula', cursoId: 'c1' })
  })

  it('evento sem curso (ordem, categoria) vai ao canal dos alunos só com o tipo', async () => {
    await publishLearningEvent({ tipo: 'curso-ordem' })
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-learning-catalog'], 'learning-catalog-updated', { tipo: 'curso-ordem' })
  })
})
