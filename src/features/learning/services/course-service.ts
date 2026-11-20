import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { LearningCategory } from "@/lib/db/models/LearningCategory"
import { LearningCourse } from "@/lib/db/models/LearningCourse"
import { LearningLesson } from "@/lib/db/models/LearningLesson"
import { LearningProgress } from "@/lib/db/models/LearningProgress"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import { MSG } from "../constants"
import type { CourseCreateInput, CourseDataInput } from "../schemas/learning.schema"
import type { CourseDetailDto, CourseListItemDto } from "../types"
import { canDeleteItem, sameIdSet } from "../utils/rules"
import { toCourseDetail, toCourseListItem, type CategoryRef, type CourseRow, type CourseStats } from "./dto"
import { audit, courseNotFound, idOf, isDuplicateKey, publishLearningEvent, removeFiles, toObjectId, type Actor } from "./shared"

type CourseDoc = CourseRow & {
    capa?: { key?: string | null; nomeArquivo?: string | null } | null
    set(path: string, value: unknown): void
    save(): Promise<unknown>
    deleteOne(): Promise<unknown>
    toObject(): CourseRow
}

export async function loadCourseDoc(slug: string): Promise<CourseDoc> {
    await dbConnect()
    const doc = (await LearningCourse.findOne({ slug: slug.toLowerCase() })) as unknown as CourseDoc | null
    if (!doc) throw courseNotFound()
    return doc
}

async function loadCategoryMap(): Promise<Map<string, CategoryRef>> {
    const rows = (await LearningCategory.find().lean()) as unknown as Array<{ _id: unknown; nome: string; ativa: boolean }>
    return new Map(rows.map((row) => [idOf(row._id), { nome: row.nome, ativa: row.ativa }]))
}

async function statsByCourse(): Promise<Map<string, CourseStats>> {
    const lessons = (await LearningLesson.find({}, { cursoId: 1, ordem: 1, status: 1, video: 1, quadroKey: 1, capa: 1 }).sort({ ordem: 1 }).lean()) as unknown as Array<{
        cursoId: unknown
        status: string
        video?: { duracaoSegundos?: number } | null
        quadroKey?: string | null
        capa?: { key?: string | null } | null
    }>
    const map = new Map<string, CourseStats>()
    for (const lesson of lessons) {
        const key = idOf(lesson.cursoId)
        const stats = map.get(key) ?? { aulasPublicadas: 0, aulasTotal: 0, duracaoSegundos: 0, firstPublishedCoverKey: null }
        stats.aulasTotal += 1
        if (lesson.status === "publicada") {
            stats.aulasPublicadas += 1
            stats.duracaoSegundos += lesson.video?.duracaoSegundos ?? 0
            stats.firstPublishedCoverKey ??= lesson.capa?.key ?? lesson.quadroKey ?? null
        }
        map.set(key, stats)
    }
    return map
}

const EMPTY_STATS: CourseStats = { aulasPublicadas: 0, aulasTotal: 0, duracaoSegundos: 0, firstPublishedCoverKey: null }

export async function listCourses(): Promise<CourseListItemDto[]> {
    await dbConnect()
    const [rows, categories, stats] = await Promise.all([
        LearningCourse.find().sort({ ordem: 1, createdAt: 1 }).lean() as unknown as Promise<CourseRow[]>,
        loadCategoryMap(),
        statsByCourse(),
    ])
    return Promise.all(rows.map((row) => toCourseListItem(row, stats.get(idOf(row._id)) ?? EMPTY_STATS, categories.get(idOf(row.categoriaId)))))
}

async function detailOf(doc: CourseDoc): Promise<CourseDetailDto> {
    const row = doc.toObject()
    const [categories, stats, other, temProgresso] = await Promise.all([
        loadCategoryMap(),
        statsByCourse(),
        LearningCourse.findOne({ boasVindas: true, _id: { $ne: row._id } }, { slug: 1, titulo: 1 }).lean() as unknown as Promise<{ _id: unknown; slug: string; titulo: string } | null>,
        LearningProgress.exists({ cursoId: doc._id }),
    ])
    const item = await toCourseListItem(row, stats.get(idOf(row._id)) ?? EMPTY_STATS, categories.get(idOf(row.categoriaId)))
    return toCourseDetail(item, other ? { id: idOf(other._id), slug: other.slug, titulo: other.titulo } : null, Boolean(temProgresso))
}

export async function getCourse(slug: string): Promise<CourseDetailDto> {
    return detailOf(await loadCourseDoc(slug))
}

async function assertActiveCategory(categoriaId: string, currentCategoriaId?: string) {
    const category = (await LearningCategory.findById(categoriaId).lean()) as { ativa: boolean } | null
    if (!category) throw new DomainError(422, "Categoria não encontrada", "CATEGORY_NOT_FOUND")
    // Curso que já usa a categoria desativada pode continuar com ela; trocar para uma desativada, não.
    if (!category.ativa && categoriaId !== currentCategoriaId) throw new DomainError(422, "Esta categoria está desativada.", "CATEGORY_INACTIVE")
}

const slugTaken = () => fieldDomainError(409, MSG.slugExists, "COURSE_SLUG_EXISTS", "slug")

const auditView = (row: CourseRow) => ({
    slug: row.slug,
    titulo: row.titulo,
    descricao: row.descricao ?? "",
    categoriaId: idOf(row.categoriaId),
    icone: row.icone ?? "",
    boasVindas: Boolean(row.boasVindas),
    status: row.status,
})

export async function createCourse(input: CourseCreateInput, actor: Actor): Promise<CourseDetailDto> {
    await dbConnect()
    await assertActiveCategory(input.categoriaId)
    if (await LearningCourse.exists({ slug: input.slug })) throw slugTaken()
    const last = (await LearningCourse.findOne().sort({ ordem: -1 }).lean()) as { ordem: number } | null
    let created: CourseDoc
    try {
        created = (await LearningCourse.create({
            slug: input.slug,
            titulo: input.titulo,
            categoriaId: toObjectId(input.categoriaId),
            status: "rascunho",
            ordem: (last?.ordem ?? -1) + 1,
            empresas: { todas: true, ids: [] },
            perfis: [],
            createdBy: actor.authId,
            updatedBy: actor.authId,
        })) as unknown as CourseDoc
    } catch (error) {
        if (isDuplicateKey(error, "slug")) throw slugTaken()
        throw error
    }
    await audit(actor, "CursoAprender", idOf(created._id), "CRIAR", undefined, auditView(created.toObject()))
    await publishLearningEvent({ tipo: "curso", cursoId: idOf(created._id) })
    return detailOf(created)
}

/**
 * Salva os Dados do curso. A marca de boas-vindas é única: quem a tinha perde antes de o novo ganhar
 * (o índice parcial único garante que nunca haja dois), e a auditoria registra o anterior e o novo.
 * Mudar o endereço (slug) não redireciona: o endereço antigo deixa de existir.
 */
export async function updateCourse(slug: string, input: CourseDataInput, actor: Actor): Promise<CourseDetailDto> {
    const doc = await loadCourseDoc(slug)
    await assertActiveCategory(input.categoriaId, idOf(doc.categoriaId))
    const antes = auditView(doc.toObject())

    if (input.slug !== doc.slug && (await LearningCourse.exists({ slug: input.slug, _id: { $ne: doc._id } }))) throw slugTaken()

    let previousWelcome: { id: string; titulo: string } | null = null
    if (input.boasVindas && !doc.boasVindas) {
        const other = (await LearningCourse.findOne({ boasVindas: true, _id: { $ne: doc._id } }, { titulo: 1 }).lean()) as { _id: Types.ObjectId; titulo: string } | null
        if (other) {
            previousWelcome = { id: idOf(other._id), titulo: other.titulo }
            await LearningCourse.updateOne({ _id: other._id }, { $set: { boasVindas: false, updatedBy: actor.authId } })
        }
    }

    doc.set("slug", input.slug)
    doc.set("titulo", input.titulo)
    doc.set("categoriaId", toObjectId(input.categoriaId))
    doc.set("descricao", input.descricao)
    doc.set("icone", input.icone)
    doc.set("boasVindas", input.boasVindas)
    doc.set("updatedBy", actor.authId)
    try {
        await doc.save()
    } catch (error) {
        // Devolve a marca ao curso anterior se a gravação falhou.
        if (previousWelcome) await LearningCourse.updateOne({ _id: toObjectId(previousWelcome.id) }, { $set: { boasVindas: true } })
        if (isDuplicateKey(error, "slug")) throw slugTaken()
        throw error
    }

    const depois = auditView(doc.toObject())
    await audit(actor, "CursoAprender", idOf(doc._id), "ATUALIZAR", antes, {
        ...depois,
        ...(previousWelcome ? { boasVindasAnterior: previousWelcome } : {}),
    })
    if (previousWelcome) await audit(actor, "CursoAprender", previousWelcome.id, "ATUALIZAR", { boasVindas: true }, { boasVindas: false, novoBoasVindas: { id: idOf(doc._id), titulo: doc.titulo } })
    await publishLearningEvent({ tipo: "curso", cursoId: idOf(doc._id) })
    return detailOf(doc)
}

/** Reordena os cursos: a lista enviada precisa ter exatamente os cursos atuais (senão 409). */
export async function reorderCourses(ids: string[], actor: Actor): Promise<{ ids: string[] }> {
    await dbConnect()
    const current = (await LearningCourse.find({}, { _id: 1 }).sort({ ordem: 1, createdAt: 1 }).lean()) as unknown as Array<{ _id: unknown }>
    const currentIds = current.map((row) => idOf(row._id))
    if (!sameIdSet(currentIds, ids)) throw new DomainError(409, MSG.listChanged, "LIST_CHANGED")
    await LearningCourse.bulkWrite(ids.map((id, index) => ({ updateOne: { filter: { _id: toObjectId(id) }, update: { $set: { ordem: index } } } })))
    await audit(actor, "CursoAprender", "ordem", "MOVER", { ids: currentIds }, { ids })
    await publishLearningEvent({ tipo: "curso-ordem" })
    return { ids }
}

export async function publishCourse(slug: string, actor: Actor): Promise<CourseDetailDto> {
    const doc = await loadCourseDoc(slug)
    if (doc.status === "arquivado") throw new DomainError(409, "Restaure o curso antes de publicar.", "COURSE_ARCHIVED")
    const published = await LearningLesson.countDocuments({ cursoId: doc._id, status: "publicada" })
    if (published === 0) throw new DomainError(422, MSG.publishNoLesson, "NO_PUBLISHED_LESSON")
    const antes = { status: doc.status }
    doc.set("status", "publicado")
    doc.set("publicadoEm", new Date())
    doc.set("arquivadoEm", null)
    doc.set("updatedBy", actor.authId)
    await doc.save()
    await audit(actor, "CursoAprender", idOf(doc._id), "PUBLICAR", antes, { status: "publicado", titulo: doc.titulo })
    await publishLearningEvent({ tipo: "curso", cursoId: idOf(doc._id) })
    return detailOf(doc)
}

export async function archiveCourse(slug: string, actor: Actor): Promise<CourseDetailDto> {
    const doc = await loadCourseDoc(slug)
    if (doc.status === "arquivado") return detailOf(doc)
    const antes = { status: doc.status }
    doc.set("status", "arquivado")
    doc.set("arquivadoEm", new Date())
    doc.set("updatedBy", actor.authId)
    await doc.save()
    await audit(actor, "CursoAprender", idOf(doc._id), "ARQUIVAR", antes, { status: "arquivado", titulo: doc.titulo })
    await publishLearningEvent({ tipo: "curso", cursoId: idOf(doc._id) })
    return detailOf(doc)
}

export async function restoreCourse(slug: string, actor: Actor): Promise<CourseDetailDto> {
    const doc = await loadCourseDoc(slug)
    if (doc.status !== "arquivado") throw new DomainError(409, "O curso não está arquivado.", "COURSE_NOT_ARCHIVED")
    doc.set("status", "rascunho")
    doc.set("arquivadoEm", null)
    doc.set("updatedBy", actor.authId)
    await doc.save()
    await audit(actor, "CursoAprender", idOf(doc._id), "RESTAURAR", { status: "arquivado" }, { status: "rascunho", titulo: doc.titulo })
    await publishLearningEvent({ tipo: "curso", cursoId: idOf(doc._id) })
    return detailOf(doc)
}

/**
 * Exclui o curso, as aulas, o progresso e os arquivos do storage. Só em rascunho ou sem ninguém com
 * progresso (409 no servidor, mesma regra da tela). Em rascunho com progresso, o progresso é apagado junto.
 */
export async function deleteCourse(slug: string, actor: Actor): Promise<{ id: string }> {
    const doc = await loadCourseDoc(slug)
    const hasProgress = Boolean(await LearningProgress.exists({ cursoId: doc._id }))
    if (!canDeleteItem(doc.status, hasProgress)) throw new DomainError(409, "Este curso já tem pessoas com progresso. Arquive em vez de excluir.", "COURSE_HAS_PROGRESS")

    const lessons = (await LearningLesson.find({ cursoId: doc._id }, { video: 1, quadroKey: 1, capa: 1 }).lean()) as unknown as Array<{
        video?: { key?: string | null } | null
        quadroKey?: string | null
        capa?: { key?: string | null } | null
    }>
    const keys = [doc.capa?.key, ...lessons.flatMap((lesson) => [lesson.video?.key, lesson.quadroKey, lesson.capa?.key])]
    const antes = { ...auditView(doc.toObject()), aulas: lessons.length }

    await LearningProgress.deleteMany({ cursoId: doc._id })
    await LearningLesson.deleteMany({ cursoId: doc._id })
    await doc.deleteOne()
    await removeFiles(keys)
    await audit(actor, "CursoAprender", idOf(doc._id), "EXCLUIR", antes)
    await publishLearningEvent({ tipo: "curso-excluido", cursoId: idOf(doc._id) })
    return { id: idOf(doc._id) }
}
