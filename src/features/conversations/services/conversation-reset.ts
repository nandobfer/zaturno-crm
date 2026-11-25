import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AgentSession } from "@/lib/db/models/AgentSession"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { ConversationEvent } from "@/lib/db/models/ConversationEvent"
import { Message } from "@/lib/db/models/Message"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { deleteFiles } from "@/lib/storage/s3"
import { isConversationMediaKey } from "@/lib/storage/keys"
import { notifyContactMemories } from "@/features/sales-agent/services/contact-memory-notify"
import { countContactMemories, purgeContactMemories } from "@/features/sales-agent/services/contact-memory-service"
import { WHATSAPP_NUMBER_REQUIRED } from "@/features/whatsapp/numbers/credentials"
import { numberTitle } from "@/features/whatsapp/numbers/title"
import type { ConversationResetInput } from "../schemas"
import { CONVERSATION_RESET_EVENT } from "../types"
import { RESET_ALL_NUMBERS, RESET_NO_NUMBER, groupByNumber, needsNumberChoice, resolveResetScope, type ResetNumberGroup, type ResetScopeConversation } from "../utils/conversation-reset-scope"
import { conversationScopeFilter } from "./conversation-access"
import { publishConversationUpdated, publishToConversation } from "./conversation-events"

/**
 * Reset do atendimento do contato (ZC-42, `conversations.reset`): apaga as mensagens, as pílulas, as sessões
 * do Agente Atendente, as memórias do agente sobre o contato (Engramind) e os arquivos da pasta das conversas,
 * e zera o estado das conversas (que continuam existindo: cotações e propostas apontam para elas). A janela de
 * 24 h fica (é a da Meta). Cadastro, leads, cotações, propostas e opt-out não mudam.
 *
 * Por número de WhatsApp (regra em `conversation-reset-scope.ts`): com mais de um número na empresa e o contato
 * em mais de um deles, reseta só as conversas do número escolhido (ou `todos`); as memórias, que são do
 * contato, saem quando é o último número com histórico ou quando a pessoa escolhe apagá-las.
 *
 * Ordem: o Engramind primeiro — fora do ar, 503 sem nada apagado no Mongo. Tudo é idempotente: repetir devolve
 * zeros. Arquivos por último, por melhor esforço (falha só vai ao log).
 */

export interface ConversationResetResult {
    contatoId: string
    /** Id do número resetado, `"sem"` ou `"todos"`. */
    numero: string
    conversas: number
    mensagens: number
    eventos: number
    sessoesAgente: number
    memoriasApagadas: boolean
    memorias: number
    arquivos: number
}

export type ResetNumberSituation = "ativo" | "desativado" | "removido" | "sem_numero"

export interface ResetNumberOption {
    /** Valor a mandar em `numero`: id do número, `"sem"` ou `"todos"`. */
    numero: string
    rotulo: string
    numeroExibicao: string | null
    situacao: ResetNumberSituation | null
    mensagens: number
}

export interface ConversationResetOptions {
    contato: { id: string; nome: string }
    /** `false`: o reset alcança todas as conversas do contato e `numero` não é usado. */
    precisaNumero: boolean
    numeros: ResetNumberOption[]
    /** Memórias do contato (`null` = Engramind indisponível agora). Valem em todos os números. */
    memorias: { quantidade: number | null }
}

const contactNotFound = () => new DomainError(404, "Contato não encontrado")
export const MEMORY_CHOICE_REQUIRED = "MEMORY_CHOICE_REQUIRED"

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

type NumberDoc = { _id: Types.ObjectId; ativo?: boolean; rotulo?: string | null; verifiedName?: string | null; displayPhoneNumber?: string | null; phoneNumberId: string }

interface ContactState {
    contact: { _id: Types.ObjectId; nome?: string }
    conversas: ResetScopeConversation[]
    numbers: NumberDoc[]
}

/** Contato da empresa, as conversas dele com a contagem de mensagens e os números cadastrados da empresa. */
async function loadContactState(ctx: CompanyContext, contactId: string): Promise<ContactState> {
    if (!Types.ObjectId.isValid(contactId)) throw contactNotFound()
    await dbConnect()
    const companyId = ctx.companyId
    const contact = (await Contact.findOne({ _id: contactId, companyId }).select("_id nome").lean()) as ContactState["contact"] | null
    if (!contact) throw contactNotFound()
    const rows = (await Conversation.find({ companyId, contactId }).select("_id whatsappNumberId").lean()) as Array<Pick<IConversation, "_id" | "whatsappNumberId">>
    // Uma conversa por número (ZC-37): poucas por contato, uma contagem por conversa.
    const conversas = await Promise.all(
        rows.map(async (row) => ({
            id: String(row._id),
            numero: row.whatsappNumberId ? String(row.whatsappNumberId) : null,
            mensagens: await Message.countDocuments({ companyId, conversationId: row._id }),
        })),
    )
    const numbers = (await WhatsAppNumber.find({ companyId }).select("_id ativo rotulo verifiedName displayPhoneNumber phoneNumberId").lean()) as NumberDoc[]
    return { contact, conversas, numbers }
}

function optionOf(group: ResetNumberGroup, numbers: NumberDoc[]): ResetNumberOption {
    if (group.numero === RESET_NO_NUMBER) return { numero: RESET_NO_NUMBER, rotulo: "Conversas antigas sem número", numeroExibicao: null, situacao: "sem_numero", mensagens: group.mensagens }
    const doc = numbers.find((item) => String(item._id) === group.numero)
    if (!doc) return { numero: group.numero, rotulo: "Número removido", numeroExibicao: null, situacao: "removido", mensagens: group.mensagens }
    return { numero: group.numero, rotulo: numberTitle(doc), numeroExibicao: doc.displayPhoneNumber ?? null, situacao: doc.ativo === false ? "desativado" : "ativo", mensagens: group.mensagens }
}

const ALL_OPTION = (mensagens: number): ResetNumberOption => ({ numero: RESET_ALL_NUMBERS, rotulo: "Todos os números", numeroExibicao: null, situacao: null, mensagens })

const describeOption = (option: ResetNumberOption) => (option.numeroExibicao && option.numeroExibicao !== option.rotulo ? `${option.rotulo} (${option.numeroExibicao})` : option.rotulo)

/** Opções do reset (leitura): os números em que o contato tem conversa, mais "todos", quando a escolha é necessária. */
export async function getContactResetOptions(ctx: CompanyContext, contactId: string): Promise<ConversationResetOptions> {
    const { contact, conversas, numbers } = await loadContactState(ctx, contactId)
    const precisaNumero = needsNumberChoice(numbers.length, conversas)
    const groups = groupByNumber(conversas).map((group) => optionOf(group, numbers))
    const total = conversas.reduce((sum, conversation) => sum + conversation.mensagens, 0)
    return {
        contato: { id: String(contact._id), nome: contact.nome ?? "" },
        precisaNumero,
        numeros: precisaNumero ? [...groups, ALL_OPTION(total)] : groups,
        memorias: { quantidade: await countContactMemories(ctx.companyId, contactId) },
    }
}

export async function resetContactConversation(ctx: CompanyContext, contactId: string, input: ConversationResetInput = {}): Promise<ConversationResetResult> {
    const { conversas, numbers } = await loadContactState(ctx, contactId)
    const companyId = ctx.companyId

    const scope = resolveResetScope({ numerosDaEmpresa: numbers.length, conversas, numero: input.numero, apagarMemorias: input.apagarMemorias })
    if (scope.kind === "number_required") {
        const total = conversas.reduce((sum, conversation) => sum + conversation.mensagens, 0)
        const labels = [...scope.opcoes.map((group) => describeOption(optionOf(group, numbers))), describeOption(ALL_OPTION(total)).toLowerCase()]
        throw new DomainError(422, `Escolha o número da conversa: ${labels.slice(0, -1).join(", ")} ou ${labels[labels.length - 1]}.`, WHATSAPP_NUMBER_REQUIRED)
    }
    if (scope.kind === "memory_choice_required") {
        throw new DomainError(422, "O contato tem conversa em outro número. Diga se as memórias do Agente Atendente sobre ele também devem ser apagadas (valem em todos os números).", MEMORY_CHOICE_REQUIRED)
    }
    if (scope.kind === "number_not_found") throw new DomainError(404, "Conversa do contato nesse número não encontrada", "CONVERSATION_NOT_FOUND")

    const ids = scope.conversationIds.map((id) => new Types.ObjectId(id))
    // Memória é do contato: apagá-la exige todas as conversas dele no escopo; sem ela, só as resetadas.
    const mustSee = scope.purgeMemories ? conversas.map((conversation) => new Types.ObjectId(conversation.id)) : ids
    if (mustSee.length) {
        const visible = await Conversation.countDocuments({ ...(await conversationScopeFilter(ctx)), _id: { $in: mustSee } })
        if (visible !== mustSee.length) throw contactNotFound()
    }

    const first = scope.purgeMemories ? await purgeContactMemories(companyId, contactId) : { memorias: 0 }

    const media = (await Message.find({ companyId, conversationId: { $in: ids }, "conteudo.midia.storageKey": { $type: "string" } })
        .select("conversationId conteudo.midia.storageKey")
        .lean()) as Array<{ conversationId: Types.ObjectId; conteudo?: { midia?: { storageKey?: string } } }>
    const keys = new Set<string>()
    for (const item of media) {
        const key = item.conteudo?.midia?.storageKey
        // Só a pasta da conversa: o PDF da cotação/proposta tem cópia no storage próprio e fica.
        if (key && isConversationMediaKey(key, companyId, String(item.conversationId))) keys.add(key)
    }

    const now = new Date()
    const mensagens = ids.length ? ((await Message.deleteMany({ companyId, conversationId: { $in: ids } })).deletedCount ?? 0) : 0
    const eventos = ids.length ? ((await ConversationEvent.deleteMany({ companyId, conversationId: { $in: ids } })).deletedCount ?? 0) : 0
    const sessionFilter = scope.total ? { companyId, contactId } : { companyId, conversationId: { $in: ids } }
    const sessoesAgente = scope.total || ids.length ? ((await AgentSession.deleteMany(sessionFilter)).deletedCount ?? 0) : 0
    if (ids.length) {
        const set = { ...RESET_CONVERSATION_FIELDS, updatedAt: now, ...(scope.purgeMemories ? { herancaDesde: now } : {}) }
        await Conversation.updateMany({ companyId, _id: { $in: ids } }, { $set: set })
    }

    const log = loggerFor({ companyId, userId: ctx.auth.userId })
    let memorias = first.memorias
    if (scope.purgeMemories) {
        // Um turno do agente em preparo pode ter gravado memória entre a 1ª limpeza e a exclusão das sessões; depois
        // dela a porta de memória não grava mais (`contactMemoryPort`), então esta 2ª limpeza fecha a janela.
        try {
            memorias += (await purgeContactMemories(companyId, contactId)).memorias
        } catch (error) {
            log.warn({ contactId, err: error instanceof Error ? error.message : String(error) }, "[conversations] Reset: a 2ª limpeza das memórias do contato falhou")
        }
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

    const result: ConversationResetResult = {
        contatoId: contactId,
        numero: scope.numero,
        conversas: ids.length,
        mensagens,
        eventos,
        sessoesAgente,
        memoriasApagadas: scope.purgeMemories,
        memorias,
        arquivos,
    }
    await recordAudit({
        companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Contato",
        entidadeId: contactId,
        acao: "EXCLUIR",
        antes: { conversas: scope.conversationIds, numero: scope.numero, memoriasApagadas: scope.purgeMemories, mensagens, eventos, sessoesAgente, memorias, arquivos },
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
    if (scope.purgeMemories) await notifyContactMemories(companyId, contactId)
    return result
}
