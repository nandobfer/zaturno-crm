import { Types } from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { LEARNING_CATALOG_CHANNEL, LEARNING_CHANNEL } from "@/lib/pusher/channel-names"
import { publishToChannels } from "@/lib/pusher/channels"
import { deleteFiles, getFileUrl } from "@/lib/storage/s3"
import { LEARNING_CATALOG_UPDATED_EVENT, LEARNING_UPDATED_EVENT } from "../constants"

/** Peças comuns dos serviços do painel de cursos (recurso GLOBAL, sem empresa). */

export type Actor = Pick<AuthContext, "userId" | "authId">

export const log = () => loggerFor({ module: "learning" })

export type AuditEntity = "CursoAprender" | "AulaAprender" | "CategoriaAprender" | "ProgressoAprender"
export type AuditAction = "CRIAR" | "ATUALIZAR" | "EXCLUIR" | "MOVER" | "PUBLICAR" | "ARQUIVAR" | "RESTAURAR" | "INICIAR" | "CONCLUIR" | "RECOMECAR"

export async function audit(actor: Actor, entidade: AuditEntity, entidadeId: string, acao: AuditAction, antes?: Record<string, unknown>, depois?: Record<string, unknown>) {
    await recordAudit({ userId: actor.userId, authId: actor.authId, entidade, entidadeId, acao, antes, depois })
}

export interface LearningEvent {
    tipo: string
    cursoId?: string
    aulaId?: string
}

/**
 * Aviso de tempo real depois de persistir e auditar. Payload mínimo; nunca lança. Vai ao canal do painel
 * (`private-learning`, com `aulaId`) e ao dos alunos (`private-learning-catalog`, só `{ tipo, cursoId? }`, sem progresso).
 */
export async function publishLearningEvent(event: LearningEvent): Promise<void> {
    const student: Record<string, unknown> = { tipo: event.tipo, ...(event.cursoId ? { cursoId: event.cursoId } : {}) }
    await Promise.all([
        publishToChannels([LEARNING_CHANNEL], LEARNING_UPDATED_EVENT, { ...event }),
        publishToChannels([LEARNING_CATALOG_CHANNEL], LEARNING_CATALOG_UPDATED_EVENT, student),
    ])
}

export function assertObjectId(id: string, message = "ID inválido"): void {
    if (!/^[0-9a-fA-F]{24}$/.test(id)) throw new DomainError(400, message, "INVALID_ID")
}

export const toObjectId = (id: string) => new Types.ObjectId(id)

export const idOf = (value: unknown): string => String(value)

export const courseNotFound = () => new DomainError(404, "Curso não encontrado", "COURSE_NOT_FOUND")
export const lessonNotFound = () => new DomainError(404, "Aula não encontrada", "LESSON_NOT_FOUND")
/** Área dos alunos: curso inexistente, não publicado, não liberado ou aula fora do curso dão SEMPRE a mesma resposta. */
export const studentNotFound = () => new DomainError(404, "Conteúdo não encontrado", "NOT_FOUND")

export function isDuplicateKey(error: unknown, field?: string): boolean {
    if (!error || typeof error !== "object" || !("code" in error) || error.code !== 11000) return false
    if (!field) return true
    const pattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern
    return !pattern || field in pattern
}

/** URL assinada de leitura (ou `null`); falha de assinatura nunca derruba a listagem. */
export async function signedUrl(key: string | null | undefined): Promise<string | null> {
    if (!key) return null
    try {
        return await getFileUrl(key)
    } catch (error) {
        log().warn({ err: error }, "[learning] Falha ao assinar URL")
        return null
    }
}

/** Apaga arquivos do storage; falha é registrada e não desfaz a exclusão já feita no banco. */
export async function removeFiles(keys: ReadonlyArray<string | null | undefined>): Promise<void> {
    const list = [...new Set(keys.filter((key): key is string => Boolean(key)))]
    if (list.length === 0) return
    try {
        await deleteFiles(list)
    } catch (error) {
        log().warn({ err: error, count: list.length }, "[learning] Falha ao apagar arquivos do storage")
    }
}
