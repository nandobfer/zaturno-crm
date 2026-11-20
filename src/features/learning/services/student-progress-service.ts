import { dbConnect } from "@/lib/db"
import type { AuthContext } from "@/lib/auth/context"
import { LearningProgress } from "@/lib/db/models/LearningProgress"
import type { ResetProgressDto, StudentProgressDto } from "../student-types"
import { clampSeconds, crossedAutoComplete, lessonState } from "../utils/student-progress"
import { audit, idOf, isDuplicateKey, log, toObjectId } from "./shared"
import { findVisibleLesson, visibleLessonIds } from "./student-access"
import { toProgressDto } from "./student-catalog"

/**
 * Gravação do progresso da pessoa (`auth.userId`, sempre o usuário real, mesmo em "Visualizar como").
 * Idempotente por `{ userId, aulaId }`: upsert, `$max` no ponto mais adiante e conclusão por atualização
 * condicional — a posição nunca desfaz a conclusão e duas abas/dispositivos não geram auditoria duplicada.
 * Auditoria (sem empresa): início, conclusão (manual ou automática) e recomeço. Desmarcar e posições só no log.
 */

interface ProgressDoc {
    posicaoSegundos?: number
    maisAdianteSegundos?: number
    concluida?: boolean
}

export interface PositionInput {
    posicaoSegundos: number
    maisAdianteSegundos: number
}

const EMPTY: StudentProgressDto = { posicaoSegundos: 0, maisAdianteSegundos: 0, concluida: false, concluidaEm: null, atualizadoEm: null }

async function readProgress(userId: string, aulaId: string): Promise<StudentProgressDto> {
    const row = (await LearningProgress.findOne({ userId, aulaId: toObjectId(aulaId) }).lean()) as unknown as Parameters<typeof toProgressDto>[0]
    return toProgressDto(row) ?? EMPTY
}

/** Cria o registro vazio se ainda não existe (uma nova tentativa cobre a corrida entre duas abas). */
async function ensureRecord(userId: string, aulaId: string, cursoId: string): Promise<void> {
    const run = () =>
        LearningProgress.updateOne(
            { userId, aulaId: toObjectId(aulaId) },
            { $setOnInsert: { cursoId: toObjectId(cursoId), posicaoSegundos: 0, maisAdianteSegundos: 0, concluida: false, concluidaEm: null } },
            { upsert: true },
        )
    try {
        await run()
    } catch (error) {
        if (!isDuplicateKey(error)) throw error
        await run()
    }
}

/** Conclui só se ainda não estava concluída; `true` quando esta chamada fez a conclusão. */
async function markCompleted(userId: string, aulaId: string): Promise<boolean> {
    const result = await LearningProgress.updateOne({ userId, aulaId: toObjectId(aulaId), concluida: { $ne: true } }, { $set: { concluida: true, concluidaEm: new Date() } })
    return result.modifiedCount === 1
}

export async function saveLessonPosition(auth: AuthContext, aulaId: string, input: PositionInput): Promise<StudentProgressDto> {
    const { lesson, course } = await findVisibleLesson(auth, aulaId)
    await dbConnect()
    const duration = lesson.video?.duracaoSegundos ?? 0
    const posicao = clampSeconds(input.posicaoSegundos, duration)
    const adiante = Math.max(clampSeconds(input.maisAdianteSegundos, duration), posicao)
    const cursoId = idOf(course._id)
    const keys = { userId: auth.userId, aulaId: toObjectId(aulaId) }
    const update = { $set: { posicaoSegundos: posicao }, $max: { maisAdianteSegundos: adiante }, $setOnInsert: { cursoId: toObjectId(cursoId), concluida: false, concluidaEm: null } }

    let before: ProgressDoc | null
    try {
        // `returnDocument: "before"`: devolve o estado ANTERIOR (atômico), que decide início e conclusão sem corrida entre abas.
        before = (await LearningProgress.findOneAndUpdate(keys, update, { upsert: true, returnDocument: "before" }).lean()) as ProgressDoc | null
    } catch (error) {
        if (!isDuplicateKey(error)) throw error
        before = (await LearningProgress.findOneAndUpdate(keys, update, { upsert: true, returnDocument: "before" }).lean()) as ProgressDoc | null
    }

    const wasState = lessonState(before ? { posicaoSegundos: before.posicaoSegundos ?? 0, maisAdianteSegundos: before.maisAdianteSegundos ?? 0, concluida: Boolean(before.concluida) } : null)
    if (wasState === "nao_iniciada" && (posicao > 0 || adiante > 0)) {
        await audit(auth, "ProgressoAprender", aulaId, "INICIAR", undefined, { cursoId, aulaId, aulaTitulo: lesson.titulo ?? "" })
    }

    const afterAhead = Math.max(before?.maisAdianteSegundos ?? 0, adiante)
    if (!before?.concluida && crossedAutoComplete(before ? (before.maisAdianteSegundos ?? 0) : null, afterAhead, duration)) {
        if (await markCompleted(auth.userId, aulaId)) {
            await audit(auth, "ProgressoAprender", aulaId, "CONCLUIR", { concluida: false }, { cursoId, aulaId, aulaTitulo: lesson.titulo ?? "", concluida: true, origem: "automatica" })
        }
    }

    log().debug({ userId: auth.userId, cursoId, aulaId }, "[learning] Posição do vídeo gravada")
    return readProgress(auth.userId, aulaId)
}

export async function completeLesson(auth: AuthContext, aulaId: string): Promise<StudentProgressDto> {
    const { lesson, course } = await findVisibleLesson(auth, aulaId)
    await dbConnect()
    const cursoId = idOf(course._id)
    await ensureRecord(auth.userId, aulaId, cursoId)
    if (await markCompleted(auth.userId, aulaId)) {
        await audit(auth, "ProgressoAprender", aulaId, "CONCLUIR", { concluida: false }, { cursoId, aulaId, aulaTitulo: lesson.titulo ?? "", concluida: true, origem: "manual" })
    }
    return readProgress(auth.userId, aulaId)
}

/** Desmarcar conclusão: só log (sem auditoria). O ponto mais adiante e a posição continuam guardados. */
export async function uncompleteLesson(auth: AuthContext, aulaId: string): Promise<StudentProgressDto> {
    const { course } = await findVisibleLesson(auth, aulaId)
    await dbConnect()
    const result = await LearningProgress.updateOne({ userId: auth.userId, aulaId: toObjectId(aulaId), concluida: true }, { $set: { concluida: false, concluidaEm: null } })
    if (result.modifiedCount === 1) log().info({ userId: auth.userId, cursoId: idOf(course._id), aulaId }, "[learning] Conclusão desmarcada")
    return readProgress(auth.userId, aulaId)
}

/** Recomeçar: apaga só o progresso dos cursos liberados agora; o dos cursos ocultos continua guardado. */
export async function resetProgress(auth: AuthContext): Promise<ResetProgressDto> {
    const lessonIds = await visibleLessonIds(auth)
    if (lessonIds.length === 0) return { aulasApagadas: 0 }
    const result = (await LearningProgress.deleteMany({ userId: auth.userId, aulaId: { $in: lessonIds } })) as unknown as { deletedCount?: number } | undefined
    const aulasApagadas = result?.deletedCount ?? 0
    if (aulasApagadas > 0) await audit(auth, "ProgressoAprender", auth.userId, "RECOMECAR", undefined, { aulasApagadas })
    log().info({ userId: auth.userId, aulasApagadas }, "[learning] Progresso recomeçado")
    return { aulasApagadas }
}
