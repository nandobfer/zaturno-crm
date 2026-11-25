import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AgentSession } from "@/lib/db/models/AgentSession"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { ConversationEvent } from "@/lib/db/models/ConversationEvent"
import { Message } from "@/lib/db/models/Message"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { deleteFiles } from "@/lib/storage/s3"
import { isConversationMediaKey } from "@/lib/storage/keys"
import { notifyContactMemories } from "@/features/sales-agent/services/contact-memory-notify"
import { purgeContactMemories } from "@/features/sales-agent/services/contact-memory-service"
import { CONVERSATION_RESET_EVENT } from "../types"
import { conversationScopeFilter } from "./conversation-access"
import { publishConversationUpdated, publishToConversation } from "./conversation-events"

/**
 * Reset do atendimento do contato (ZC-42, `conversations.reset`): apaga as mensagens, as pílulas, as sessões
 * do Agente Atendente, as memórias do agente sobre o contato (Engramind) e os arquivos da pasta das conversas,
 * e zera o estado das conversas (que continuam existindo: cotações e propostas apontam para elas). A janela de
 * 24 h fica (é a da Meta). Cadastro, leads, cotações, propostas e opt-out não mudam.
 *
 * Ordem: o Engramind primeiro — fora do ar, 503 sem nada apagado no Mongo. Tudo é idempotente: repetir devolve
 * zeros. Arquivos por último, por melhor esforço (falha só vai ao log).
 */

export interface ConversationResetResult {
    contatoId: string
    conversas: number
    mensagens: number
    eventos: number
    sessoesAgente: number
    memorias: number
    arquivos: number
}

const contactNotFound = () => new DomainError(404, "Contato não encontrado")

/** Campos zerados em cada conversa do contato (a janela de 24 h fica). */
export const RESET_CONVERSATION_FIELDS = {
    responsavelId: null,
    assumidaEm: null,
    bolsaoDesde: null,
    bolsaoMotivo: null,
    reservaCampanha: null,
    agente: null,
    ultimaMensagemEm: null,
    ultimaMensagemPrevia: "",
    ultimaMensagemTipo: null,
    vez: null,
    primeiraRespostaPendenteDesde: null,
    naoLidas: [],
    ultimoOutboundEm: null,
} as const

export async function resetContactConversation(ctx: CompanyContext, contactId: string): Promise<ConversationResetResult> {
    if (!Types.ObjectId.isValid(contactId)) throw contactNotFound()
    await dbConnect()
    const companyId = ctx.companyId
    const contact = await Contact.findOne({ _id: contactId, companyId }).select("_id").lean()
    if (!contact) throw contactNotFound()

    // Todas as conversas do contato precisam estar no escopo de quem reseta (sem reset parcial).
    const all = (await Conversation.find({ companyId, contactId }).select("_id").lean()) as Array<Pick<IConversation, "_id">>
    const ids = all.map((item) => item._id)
    if (ids.length) {
        const visible = await Conversation.countDocuments({ ...(await conversationScopeFilter(ctx)), _id: { $in: ids } })
        if (visible !== ids.length) throw contactNotFound()
    }

    const first = await purgeContactMemories(companyId, contactId)

    const media = (await Message.find({ companyId, conversationId: { $in: ids }, "conteudo.midia.storageKey": { $type: "string" } })
        .select("conversationId conteudo.midia.storageKey")
        .lean()) as Array<{ conversationId: Types.ObjectId; conteudo?: { midia?: { storageKey?: string } } }>
    const keys = new Set<string>()
    for (const item of media) {
        const key = item.conteudo?.midia?.storageKey
        // Só a pasta da conversa: o PDF da cotação/proposta tem cópia no storage próprio e fica.
        if (key && isConversationMediaKey(key, companyId, String(item.conversationId))) keys.add(key)
    }

    const mensagens = ids.length ? ((await Message.deleteMany({ companyId, conversationId: { $in: ids } })).deletedCount ?? 0) : 0
    const eventos = ids.length ? ((await ConversationEvent.deleteMany({ companyId, conversationId: { $in: ids } })).deletedCount ?? 0) : 0
    const sessoesAgente = (await AgentSession.deleteMany({ companyId, contactId })).deletedCount ?? 0
    if (ids.length) await Conversation.updateMany({ companyId, _id: { $in: ids } }, { $set: { ...RESET_CONVERSATION_FIELDS, updatedAt: new Date() } })

    const log = loggerFor({ companyId, userId: ctx.auth.userId })
    // Um turno do agente em preparo pode ter gravado memória entre a 1ª limpeza e a exclusão das sessões; depois
    // dela a porta de memória não grava mais (`contactMemoryPort`), então esta 2ª limpeza fecha a janela.
    let memorias = first.memorias
    try {
        memorias += (await purgeContactMemories(companyId, contactId)).memorias
    } catch (error) {
        log.warn({ contactId, err: error instanceof Error ? error.message : String(error) }, "[conversations] Reset: a 2ª limpeza das memórias do contato falhou")
    }
    let arquivos = 0
    if (keys.size) {
        try {
            await deleteFiles([...keys])
            arquivos = keys.size
        } catch (error) {
            log.warn({ contactId, arquivos: keys.size, err: error instanceof Error ? error.message : String(error) }, "[conversations] Reset: arquivos da conversa não foram apagados do storage")
        }
    }

    const result: ConversationResetResult = { contatoId: contactId, conversas: ids.length, mensagens, eventos, sessoesAgente, memorias, arquivos }
    await recordAudit({
        companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Contato",
        entidadeId: contactId,
        acao: "EXCLUIR",
        antes: { conversas: ids.map(String), mensagens, eventos, sessoesAgente, memorias, arquivos },
        depois: { operacao: "reset_atendimento" },
    })
    log.info({ contactId, ...result }, "[conversations] Atendimento do contato resetado")

    if (ids.length) {
        const updated = (await Conversation.find({ companyId, _id: { $in: ids } }).lean()) as IConversation[]
        for (const conversation of updated) {
            await publishConversationUpdated(conversation)
            await publishToConversation(conversation, CONVERSATION_RESET_EVENT, { conversationId: String(conversation._id) })
        }
    }
    await notifyContactMemories(companyId, contactId)
    return result
}
