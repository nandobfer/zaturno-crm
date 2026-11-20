import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { LearningLesson } from "@/lib/db/models/LearningLesson"
import { LearningProgress } from "@/lib/db/models/LearningProgress"
import { DomainError } from "@/lib/auth/company-route"
import { LEARNED_ITEMS, MSG } from "../constants"
import type { LessonContentInput } from "../schemas/learning.schema"
import type { LessonDto } from "../types"
import { sanitizeScreens } from "../utils/crm-screens"
import { firstChapterError, pendingForContent } from "../utils/mappers"
import { canDeleteItem, sameIdSet } from "../utils/rules"
import { toLessonDto, type LessonRow } from "./dto"
import { loadCourseDoc } from "./course-service"
import { assertObjectId, audit, idOf, lessonNotFound, publishLearningEvent, removeFiles, toObjectId, type Actor } from "./shared"

export type LessonDoc = LessonRow & {
    set(path: string, value: unknown): void
    save(): Promise<unknown>
    deleteOne(): Promise<unknown>
    toObject(): LessonRow
}

export async function loadLessonDoc(id: string): Promise<LessonDoc> {
    assertObjectId(id, "ID de aula inválido")
    await dbConnect()
    const doc = (await LearningLesson.findById(id)) as unknown as LessonDoc | null
    if (!doc) throw lessonNotFound()
    return doc
}

const lessonAudit = (row: LessonRow) => ({
    titulo: row.titulo ?? "",
    descricao: row.descricao ?? "",
    aprendizados: row.aprendizados ?? [],
    telas: row.telas ?? [],
    capitulos: row.capitulos ?? [],
    status: row.status,
    video: row.video?.nomeArquivo ?? null,
})

/** Normaliza o conteúdo (3 itens, telas conhecidas, capítulos em ordem de tempo) e valida as regras do servidor. */
function normalizeContent(content: LessonContentInput, durationSeconds: number | null) {
    const chapterError = firstChapterError(content.capitulos, durationSeconds)
    if (chapterError) throw new DomainError(422, chapterError, "INVALID_CHAPTERS")
    const aprendizados = Array.from({ length: LEARNED_ITEMS }, (_, index) => content.aprendizados[index] ?? { titulo: "", detalhe: "" })
    return {
        titulo: content.titulo,
        descricao: content.descricao,
        aprendizados,
        telas: sanitizeScreens(content.telas),
        capitulos: [...content.capitulos].sort((a, b) => a.inicioSegundos - b.inicioSegundos),
    }
}

function applyContent(doc: LessonDoc, content: ReturnType<typeof normalizeContent>, actor: Actor) {
    doc.set("titulo", content.titulo)
    doc.set("descricao", content.descricao)
    doc.set("aprendizados", content.aprendizados)
    doc.set("telas", content.telas)
    doc.set("capitulos", content.capitulos)
    doc.set("updatedBy", actor.authId)
}

export async function listLessons(slug: string): Promise<LessonDto[]> {
    const course = await loadCourseDoc(slug)
    const rows = (await LearningLesson.find({ cursoId: course._id }).sort({ ordem: 1, createdAt: 1 }).lean()) as unknown as LessonRow[]
    const counts = (await LearningProgress.aggregate<{ _id: Types.ObjectId; total: number }>([
        { $match: { cursoId: course._id } },
        { $group: { _id: "$aulaId", total: { $sum: 1 } } },
    ])) as Array<{ _id: Types.ObjectId; total: number }>
    const byLesson = new Map(counts.map((row) => [idOf(row._id), row.total]))
    return Promise.all(rows.map((row) => toLessonDto(row, byLesson.get(idOf(row._id)) ?? 0)))
}

export async function getLesson(id: string): Promise<LessonDto> {
    return toLessonDto((await loadLessonDoc(id)).toObject())
}

async function nextOrder(cursoId: Types.ObjectId): Promise<number> {
    const last = (await LearningLesson.findOne({ cursoId }).sort({ ordem: -1 }).lean()) as { ordem: number } | null
    return (last?.ordem ?? -1) + 1
}

/** "Nova aula" → Salvar: só aqui (ou no primeiro envio de vídeo) a aula passa a existir. */
export async function createLesson(slug: string, content: LessonContentInput, actor: Actor): Promise<LessonDto> {
    const course = await loadCourseDoc(slug)
    const normalized = normalizeContent(content, null)
    const created = (await LearningLesson.create({
        cursoId: course._id,
        ordem: await nextOrder(course._id),
        ...normalized,
        status: "rascunho",
        createdBy: actor.authId,
        updatedBy: actor.authId,
    })) as unknown as LessonDoc
    await audit(actor, "AulaAprender", idOf(created._id), "CRIAR", undefined, { cursoId: idOf(course._id), ...lessonAudit(created.toObject()) })
    await publishLearningEvent({ tipo: "aula", cursoId: idOf(course._id), aulaId: idOf(created._id) })
    return toLessonDto(created.toObject())
}

export async function updateLesson(id: string, content: LessonContentInput, actor: Actor): Promise<LessonDto> {
    const doc = await loadLessonDoc(id)
    const antes = lessonAudit(doc.toObject())
    applyContent(doc, normalizeContent(content, doc.video?.duracaoSegundos ?? null), actor)
    await doc.save()
    await audit(actor, "AulaAprender", id, "ATUALIZAR", antes, lessonAudit(doc.toObject()))
    await publishLearningEvent({ tipo: "aula", cursoId: idOf(doc.cursoId), aulaId: id })
    return toLessonDto(doc.toObject())
}

/** Reordena as aulas do curso: a lista precisa ter exatamente as aulas atuais (senão 409). */
export async function reorderLessons(slug: string, ids: string[], actor: Actor): Promise<{ ids: string[] }> {
    const course = await loadCourseDoc(slug)
    const current = (await LearningLesson.find({ cursoId: course._id }, { _id: 1 }).sort({ ordem: 1, createdAt: 1 }).lean()) as unknown as Array<{ _id: unknown }>
    const currentIds = current.map((row) => idOf(row._id))
    if (!sameIdSet(currentIds, ids)) throw new DomainError(409, MSG.listChanged, "LIST_CHANGED")
    await LearningLesson.bulkWrite(ids.map((id, index) => ({ updateOne: { filter: { _id: toObjectId(id) }, update: { $set: { ordem: index } } } })))
    await audit(actor, "AulaAprender", idOf(course._id), "MOVER", { ids: currentIds }, { ids, cursoId: idOf(course._id) })
    await publishLearningEvent({ tipo: "aula-ordem", cursoId: idOf(course._id) })
    return { ids }
}

/** Publica a aula; com `content`, salva antes. Falta de algo devolve 422 com a lista de pendências. */
export async function publishLesson(id: string, content: LessonContentInput | undefined, actor: Actor): Promise<LessonDto> {
    const doc = await loadLessonDoc(id)
    const antes = lessonAudit(doc.toObject())
    if (content) applyContent(doc, normalizeContent(content, doc.video?.duracaoSegundos ?? null), actor)
    const pending = pendingForContent(
        { titulo: doc.titulo, descricao: doc.descricao, aprendizados: doc.aprendizados ?? [] },
        Boolean(doc.video?.key),
    )
    if (pending.length > 0) throw new DomainError(422, "Para publicar, falta: " + pending.map((item) => item.message).join(" "), "LESSON_INCOMPLETE", pending)
    doc.set("status", "publicada")
    await doc.save()
    await audit(actor, "AulaAprender", id, "PUBLICAR", antes, lessonAudit(doc.toObject()))
    await publishLearningEvent({ tipo: "aula", cursoId: idOf(doc.cursoId), aulaId: id })
    return toLessonDto(doc.toObject())
}

async function changeStatus(id: string, to: "rascunho" | "arquivada", acao: "ATUALIZAR" | "ARQUIVAR" | "RESTAURAR", actor: Actor, onlyFrom?: string): Promise<LessonDto> {
    const doc = await loadLessonDoc(id)
    if (onlyFrom && doc.status !== onlyFrom) throw new DomainError(409, "A aula não está nesse estado.", "LESSON_STATE")
    const antes = { status: doc.status }
    doc.set("status", to)
    doc.set("updatedBy", actor.authId)
    await doc.save()
    await audit(actor, "AulaAprender", id, acao, antes, { status: to, titulo: doc.titulo })
    await publishLearningEvent({ tipo: "aula", cursoId: idOf(doc.cursoId), aulaId: id })
    return toLessonDto(doc.toObject())
}

export const unpublishLesson = (id: string, actor: Actor) => changeStatus(id, "rascunho", "ATUALIZAR", actor, "publicada")
export const archiveLesson = (id: string, actor: Actor) => changeStatus(id, "arquivada", "ARQUIVAR", actor)
export const restoreLesson = (id: string, actor: Actor) => changeStatus(id, "rascunho", "RESTAURAR", actor, "arquivada")

/** Quantas pessoas já têm progresso nesta aula (confirma a troca do vídeo). */
export async function lessonViewers(id: string): Promise<{ count: number }> {
    const doc = await loadLessonDoc(id)
    return { count: await LearningProgress.countDocuments({ aulaId: doc._id }) }
}

export async function deleteLesson(id: string, actor: Actor): Promise<{ id: string }> {
    const doc = await loadLessonDoc(id)
    const hasProgress = Boolean(await LearningProgress.exists({ aulaId: doc._id }))
    if (!canDeleteItem(doc.status, hasProgress)) throw new DomainError(409, "Esta aula já tem pessoas com progresso. Arquive em vez de excluir.", "LESSON_HAS_PROGRESS")
    const row = doc.toObject()
    const keys = [row.video?.key, row.quadroKey, row.capa?.key]
    await LearningProgress.deleteMany({ aulaId: doc._id })
    await doc.deleteOne()
    await removeFiles(keys)
    await audit(actor, "AulaAprender", id, "EXCLUIR", { cursoId: idOf(row.cursoId), ...lessonAudit(row) })
    await publishLearningEvent({ tipo: "aula-excluida", cursoId: idOf(row.cursoId), aulaId: id })
    return { id }
}
