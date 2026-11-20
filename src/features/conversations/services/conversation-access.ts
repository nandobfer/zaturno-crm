import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import type { ScopeFieldMap } from "@/lib/permissions/scope-query"

/**
 * Escopo das conversas: `filial → filialId` (conversa sem filial — contato não identificado sem
 * filial de entrada — fica fora de quem tem filial restrita) e `carteira → responsavelId`
 * (assumidas por mim e as sem responsável).
 */
export const CONVERSATION_SCOPE_FIELDS: ScopeFieldMap = { filial: "filialId", carteira: "responsavelId" }

export const conversationNotFound = () => new DomainError(404, "Conversa não encontrada")

/** Só o escopo (sem ocultar o Bolsão): indicadores agregados do dashboard, que não expõem conversas. */
export async function conversationMetricsScopeFilter(ctx: CompanyContext): Promise<Record<string, unknown>> {
    return ctx.scopedFilter("conversations.view", CONVERSATION_SCOPE_FIELDS)
}

/**
 * Escopo + Bolsão: sem `conversations.bolsao`, as conversas do Bolsão ficam fora de toda
 * consulta (listas, detalhe, contadores e autorização do canal da conversa).
 */
export async function conversationScopeFilter(ctx: CompanyContext): Promise<Record<string, unknown>> {
    const filter = await conversationMetricsScopeFilter(ctx)
    return ctx.can("conversations.bolsao") ? filter : { ...filter, bolsaoDesde: null }
}

export async function findScopedConversation(ctx: CompanyContext, conversationId: string): Promise<IConversation> {
    if (!Types.ObjectId.isValid(conversationId)) throw conversationNotFound()
    await dbConnect()
    const conversation = await Conversation.findOne({ ...(await conversationScopeFilter(ctx)), _id: conversationId }).lean()
    if (!conversation) throw conversationNotFound()
    return conversation as IConversation
}

/**
 * A conversa pertence à empresa e está dentro de todos os escopos do usuário?
 * Usado pela autorização do canal `private-company-{companyId}-conversation-{id}`.
 */
export async function canAccessConversation(ctx: CompanyContext, conversationId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(conversationId)) return false
    await dbConnect()
    return Boolean(await Conversation.exists({ ...(await conversationScopeFilter(ctx)), _id: conversationId }))
}
