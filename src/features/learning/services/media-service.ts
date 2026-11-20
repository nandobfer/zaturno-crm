import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { LearningLesson } from "@/lib/db/models/LearningLesson"
import { LearningProgress } from "@/lib/db/models/LearningProgress"
import { DomainError } from "@/lib/auth/company-route"
import { abortMultipartUpload, completeMultipartUpload, createMultipartUpload, getUploadPartUrl, getUploadUrl, headFile } from "@/lib/storage/s3"
import { isLearningCourseKey, learningCourseCoverKey, learningCoursePrefix, learningLessonCoverKey, learningLessonFrameKey, learningLessonVideoKey } from "@/lib/storage/keys"
import { COVER_MIMES, MAX_COVER_BYTES, MAX_VIDEO_BYTES, MSG, VIDEO_MIME, VIDEO_PART_BYTES } from "../constants"
import type { z } from "zod"
import type { coverConfirmSchema, coverPresignSchema, videoCompleteSchema, videoPartsSchema, videoStartSchema } from "../schemas/learning.schema"
import type { CourseDetailDto, LessonDto, VideoStartDto } from "../types"
import { lessonTitleFromFileName } from "../utils/lesson-title-from-file"
import { getCourse, loadCourseDoc } from "./course-service"
import { loadLessonDoc } from "./lesson-service"
import { toLessonDto } from "./dto"
import { audit, idOf, publishLearningEvent, removeFiles, toObjectId, type Actor } from "./shared"

type VideoStart = z.infer<typeof videoStartSchema>
type VideoParts = z.infer<typeof videoPartsSchema>
type VideoComplete = z.infer<typeof videoCompleteSchema>
type CoverPresign = z.infer<typeof coverPresignSchema>
type CoverConfirm = z.infer<typeof coverConfirmSchema>

const LEARNING_PREFIX = "learning/courses/"
const isLearningKey = (key: string) => key.startsWith(LEARNING_PREFIX) && !key.includes("..")
const invalidKey = () => new DomainError(400, "Arquivo inválido", "INVALID_KEY")
const extensionOf = (mime: string) => (mime === "image/png" ? "png" : "jpg")

/** Confere no storage o arquivo enviado (tamanho e tipo). Fora do esperado: apaga e recusa (422). */
async function assertStored(key: string, allowedTypes: readonly string[], maxBytes: number, message: string) {
    let head: Awaited<ReturnType<typeof headFile>>
    try {
        head = await headFile(key)
    } catch {
        throw new DomainError(422, message, "FILE_NOT_FOUND")
    }
    const size = head.contentLength ?? 0
    const type = (head.contentType ?? "").toLowerCase()
    if (size <= 0 || size > maxBytes || !allowedTypes.includes(type)) {
        await removeFiles([key])
        throw new DomainError(422, message, "FILE_INVALID")
    }
}

// ---------- Vídeo (multipart) ----------

/**
 * Inicia o envio do vídeo. Aula nova: gera o id (a aula só passa a existir no `complete`). Troca de vídeo de
 * aula já assistida exige `confirmaTroca` (o servidor repete a regra da confirmação).
 */
export async function startVideoUpload(input: VideoStart): Promise<VideoStartDto> {
    const course = await loadCourseDoc(input.cursoSlug)
    let lessonId = new Types.ObjectId()
    if (input.aulaId) {
        const lesson = await loadLessonDoc(input.aulaId).catch(() => null)
        if (lesson && idOf(lesson.cursoId) !== idOf(course._id)) throw new DomainError(404, "Aula não encontrada", "LESSON_NOT_FOUND")
        lessonId = toObjectId(input.aulaId)
        if (lesson) {
            const viewers = await LearningProgress.countDocuments({ aulaId: lessonId })
            if (viewers > 0 && lesson.video?.key && !input.confirmaTroca) {
                throw new DomainError(409, `${viewers} ${viewers === 1 ? "pessoa já assistiu" : "pessoas já assistiram"} esta aula. Confirme a troca do vídeo.`, "VIDEO_REPLACE_NEEDS_CONFIRM", { viewers })
            }
        }
    }
    const key = learningLessonVideoKey(idOf(course._id), idOf(lessonId), input.nomeArquivo)
    const frameKey = learningLessonFrameKey(idOf(course._id), idOf(lessonId))
    const uploadId = await createMultipartUpload(key, VIDEO_MIME)
    return {
        aulaId: idOf(lessonId),
        key,
        uploadId,
        partSize: VIDEO_PART_BYTES,
        totalParts: Math.ceil(input.tamanho / VIDEO_PART_BYTES),
        frameKey,
        frameUploadUrl: await getUploadUrl(frameKey, "image/jpeg", 900),
    }
}

export async function presignVideoParts(input: VideoParts): Promise<{ urls: Array<{ partNumber: number; url: string }> }> {
    if (!isLearningKey(input.key)) throw invalidKey()
    const urls = await Promise.all(input.partNumbers.map(async (partNumber) => ({ partNumber, url: await getUploadPartUrl(input.key, input.uploadId, partNumber) })))
    return { urls }
}

/** Prefixo da aula (`learning/courses/{curso}/aulas/{aula}/`) de uma chave de vídeo; `null` se a chave não tem esse formato. */
const lessonPrefixOf = (key: string): string | null => /^learning\/courses\/[^/]+\/aulas\/[^/]+\//.exec(key)?.[0] ?? null

/**
 * Cancela/encerra o envio em partes e apaga o quadro que subiu antes. O quadro só é apagado se estiver na MESMA
 * aula do vídeo (mesmo prefixo), for um arquivo de quadro (`quadro-*.jpg`) e nenhuma aula o referenciar: um
 * `frameKey` apontando para o vídeo, a capa ou o quadro de uma aula já gravada é recusado (400) e nada é apagado.
 */
export async function abortVideoUpload(input: { key: string; uploadId: string; frameKey?: string }): Promise<{ ok: true }> {
    if (!isLearningKey(input.key)) throw invalidKey()
    let frameToDelete: string | null = null
    if (input.frameKey) {
        const prefix = lessonPrefixOf(input.key)
        const frame = input.frameKey
        const fileName = prefix && frame.startsWith(prefix) ? frame.slice(prefix.length) : ""
        if (!prefix || !isLearningKey(frame) || !/^quadro-[^/]+\.jpg$/.test(fileName)) throw invalidKey()
        await dbConnect()
        if (await LearningLesson.exists({ $or: [{ quadroKey: frame }, { "capa.key": frame }, { "video.key": frame }] })) throw invalidKey()
        frameToDelete = frame
    }
    await abortMultipartUpload(input.key, input.uploadId).catch(() => undefined)
    // O quadro sobe antes das partes: cancelar ou falhar não pode deixá-lo órfão no storage.
    if (frameToDelete) await removeFiles([frameToDelete])
    return { ok: true }
}

/**
 * Conclui o envio: junta as partes, confere tipo e tamanho, e grava o vídeo. Aula nova nasce em Rascunho com
 * o título sugerido pelo nome do arquivo. Na troca, quem estava no meio recomeça (quem concluiu continua
 * concluído) e o arquivo antigo é apagado.
 */
export async function completeVideoUpload(input: VideoComplete, actor: Actor): Promise<LessonDto> {
    const course = await loadCourseDoc(input.cursoSlug)
    const courseId = idOf(course._id)
    const lessonPrefix = `${learningCoursePrefix(courseId)}aulas/${input.aulaId}/`
    if (!input.key.startsWith(lessonPrefix) || input.key.includes("..")) throw invalidKey()

    const frameCandidate = input.quadroKey && input.quadroKey.startsWith(lessonPrefix) && !input.quadroKey.includes("..") ? input.quadroKey : null
    try {
        await completeMultipartUpload(input.key, input.uploadId, input.parts)
        await assertStored(input.key, [VIDEO_MIME], MAX_VIDEO_BYTES, MSG.videoInvalid)
    } catch (error) {
        // Vídeo recusado: o quadro enviado junto também não serve para nada.
        await removeFiles([frameCandidate])
        throw error
    }

    let frameKey: string | null = null
    if (frameCandidate && input.quadroKey) {
        try {
            await assertStored(input.quadroKey, ["image/jpeg"], MAX_COVER_BYTES, MSG.coverInvalid)
            frameKey = input.quadroKey
        } catch {
            frameKey = null
        }
    }

    await dbConnect()
    const existing = (await LearningLesson.findById(input.aulaId)) as unknown as Awaited<ReturnType<typeof loadLessonDoc>> | null
    const video = { key: input.key, nomeArquivo: input.nomeArquivo, tamanho: (await headFile(input.key)).contentLength ?? 0, duracaoSegundos: input.duracaoSegundos }

    if (!existing) {
        const last = (await LearningLesson.findOne({ cursoId: course._id }).sort({ ordem: -1 }).lean()) as { ordem: number } | null
        const created = (await LearningLesson.create({
            _id: toObjectId(input.aulaId),
            cursoId: course._id,
            ordem: (last?.ordem ?? -1) + 1,
            titulo: lessonTitleFromFileName(input.nomeArquivo),
            aprendizados: [],
            video,
            quadroKey: frameKey,
            capa: frameKey ? { key: frameKey, origem: "video" } : null,
            status: "rascunho",
            createdBy: actor.authId,
            updatedBy: actor.authId,
        })) as unknown as Awaited<ReturnType<typeof loadLessonDoc>>
        await audit(actor, "AulaAprender", idOf(created._id), "CRIAR", undefined, { cursoId: courseId, titulo: created.titulo, video: input.nomeArquivo, duracaoSegundos: input.duracaoSegundos })
        await publishLearningEvent({ tipo: "aula", cursoId: courseId, aulaId: idOf(created._id) })
        return toLessonDto(created.toObject())
    }

    if (idOf(existing.cursoId) !== courseId) throw new DomainError(404, "Aula não encontrada", "LESSON_NOT_FOUND")
    const before = existing.toObject()
    const oldKeys: Array<string | null | undefined> = [before.video?.key]
    existing.set("video", video)
    if (frameKey) {
        oldKeys.push(before.quadroKey)
        existing.set("quadroKey", frameKey)
        // A capa enviada fica; a capa do tipo "quadro do vídeo" acompanha o novo quadro.
        if (before.capa?.origem !== "enviada") existing.set("capa", { key: frameKey, origem: "video" })
    }
    existing.set("updatedBy", actor.authId)
    await existing.save()
    await LearningProgress.updateMany({ aulaId: existing._id, concluida: false }, { $set: { posicaoSegundos: 0, maisAdianteSegundos: 0 } })
    await removeFiles(oldKeys)
    await audit(actor, "AulaAprender", input.aulaId, "ATUALIZAR", { video: before.video?.nomeArquivo ?? null }, { video: input.nomeArquivo, duracaoSegundos: input.duracaoSegundos, acao: before.video?.key ? "Vídeo trocado" : "Vídeo enviado" })
    await publishLearningEvent({ tipo: "aula", cursoId: courseId, aulaId: input.aulaId })
    return toLessonDto(existing.toObject())
}

// ---------- Capas ----------

export async function presignCover(scope: { cursoId: string; aulaId?: string }, input: CoverPresign): Promise<{ uploadUrl: string; key: string }> {
    const key = scope.aulaId ? learningLessonCoverKey(scope.cursoId, scope.aulaId, extensionOf(input.mimeType)) : learningCourseCoverKey(scope.cursoId, extensionOf(input.mimeType))
    return { uploadUrl: await getUploadUrl(key, input.mimeType, 900, "browser", input.tamanho), key }
}

export async function presignCourseCover(slug: string, input: CoverPresign) {
    const course = await loadCourseDoc(slug)
    return presignCover({ cursoId: idOf(course._id) }, input)
}

export async function presignLessonCover(lessonId: string, input: CoverPresign) {
    const lesson = await loadLessonDoc(lessonId)
    return presignCover({ cursoId: idOf(lesson.cursoId), aulaId: lessonId }, input)
}

/** Capa enviada do curso; grava na hora. */
export async function confirmCourseCover(slug: string, input: CoverConfirm, actor: Actor): Promise<CourseDetailDto> {
    const course = await loadCourseDoc(slug)
    if (!isLearningCourseKey(input.key, idOf(course._id))) throw invalidKey()
    await assertStored(input.key, COVER_MIMES, MAX_COVER_BYTES, MSG.coverInvalid)
    const old = course.capa?.key
    course.set("capa", { key: input.key, nomeArquivo: input.nomeArquivo ?? "capa" })
    course.set("updatedBy", actor.authId)
    await course.save()
    await removeFiles([old])
    await audit(actor, "CursoAprender", idOf(course._id), "ATUALIZAR", { capa: old ? "enviada" : "primeira aula" }, { capa: "enviada", arquivo: input.nomeArquivo ?? null })
    await publishLearningEvent({ tipo: "curso", cursoId: idOf(course._id) })
    return getCourse(course.slug)
}

/** "Usar a da primeira aula": volta para a capa automática e apaga a imagem enviada. */
export async function resetCourseCover(slug: string, actor: Actor): Promise<CourseDetailDto> {
    const course = await loadCourseDoc(slug)
    const old = course.capa?.key
    course.set("capa", null)
    course.set("updatedBy", actor.authId)
    await course.save()
    await removeFiles([old])
    await audit(actor, "CursoAprender", idOf(course._id), "ATUALIZAR", { capa: old ? "enviada" : "primeira aula" }, { capa: "primeira aula" })
    await publishLearningEvent({ tipo: "curso", cursoId: idOf(course._id) })
    return getCourse(course.slug)
}

export async function confirmLessonCover(lessonId: string, input: CoverConfirm, actor: Actor): Promise<LessonDto> {
    const lesson = await loadLessonDoc(lessonId)
    if (!isLearningCourseKey(input.key, idOf(lesson.cursoId)) || !input.key.includes(`/aulas/${lessonId}/`)) throw invalidKey()
    await assertStored(input.key, COVER_MIMES, MAX_COVER_BYTES, MSG.coverInvalid)
    const old = lesson.capa?.origem === "enviada" ? lesson.capa.key : null
    lesson.set("capa", { key: input.key, origem: "enviada" })
    lesson.set("updatedBy", actor.authId)
    await lesson.save()
    await removeFiles([old])
    await audit(actor, "AulaAprender", lessonId, "ATUALIZAR", { capa: old ? "enviada" : "quadro do vídeo" }, { capa: "enviada", arquivo: input.nomeArquivo ?? null })
    await publishLearningEvent({ tipo: "aula", cursoId: idOf(lesson.cursoId), aulaId: lessonId })
    return toLessonDto(lesson.toObject())
}

/** "Usar o quadro do vídeo": volta para o quadro e apaga a imagem enviada. */
export async function resetLessonCover(lessonId: string, actor: Actor): Promise<LessonDto> {
    const lesson = await loadLessonDoc(lessonId)
    const old = lesson.capa?.origem === "enviada" ? lesson.capa.key : null
    lesson.set("capa", lesson.quadroKey ? { key: lesson.quadroKey, origem: "video" } : null)
    lesson.set("updatedBy", actor.authId)
    await lesson.save()
    await removeFiles([old])
    await audit(actor, "AulaAprender", lessonId, "ATUALIZAR", { capa: old ? "enviada" : "quadro do vídeo" }, { capa: "quadro do vídeo" })
    await publishLearningEvent({ tipo: "aula", cursoId: idOf(lesson.cursoId), aulaId: lessonId })
    return toLessonDto(lesson.toObject())
}
