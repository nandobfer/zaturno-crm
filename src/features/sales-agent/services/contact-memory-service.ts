import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { ContactMemory, type IContactMemory } from "@/lib/db/models/ContactMemory"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { findScopedClient } from "@/features/clients/services/client-access"
import { findScopedConversation } from "@/features/conversations/services/conversation-access"
import { publishToConversation, recordConversationEvent } from "@/features/conversations/services/conversation-events"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { formatMemory } from "@/features/ai/server/summary"
import type { MemoryDto, MemoryMutationResult } from "@/features/ai/types"
import { CLIENT_CONTACT_MEMORIES_EVENT, CONTACT_MEMORIES_EVENT, SALES_AGENT_ACTOR } from "../constants"
import type { ContactMemoryPort } from "../engine/types"

/**
 * Memórias do CONTATO (issue #30): o Agente Vendedor registra, atualiza e remove pelas próprias
 * ferramentas (pílula "Nova memória · …" na conversa); a equipe vê a lista no atendimento e na
 * ficha do cliente ("Memórias do agente") e, com `conversations.contact_memories`, edita e exclui.
 * Excluir arquiva. Até 20 ativas por contato.
 */

export const CONTACT_MEMORY_LIMIT = 20
const ENTITY = "MemoriaContato"

export function toContactMemoryDto(memory: IContactMemory, names: ReadonlyMap<string, string>): MemoryDto {
    return {
        id: String(memory._id),
        texto: memory.texto,
        resumo: memory.resumo,
        origem: memory.origem,
        autor: memory.origem === "agente" ? "Agente Vendedor" : (names.get(memory.updatedBy) ?? null),
        criadaEm: new Date(memory.createdAt).toISOString(),
        atualizadaEm: new Date(memory.updatedAt).toISOString(),
    }
}

async function dtos(rows: IContactMemory[]): Promise<MemoryDto[]> {
    const ids = [...new Set(rows.map((row) => row.updatedBy).filter((id) => Types.ObjectId.isValid(id)))]
    const names = ids.length ? await userDisplayNames(ids) : new Map<string, string>()
    return rows.map((row) => toContactMemoryDto(row, names))
}

export async function activeContactMemories(companyId: string, contactId: Types.ObjectId | string): Promise<IContactMemory[]> {
    await dbConnect()
    return (await ContactMemory.find({ companyId, contactId, ativa: true }).sort({ createdAt: 1 }).limit(CONTACT_MEMORY_LIMIT).lean()) as IContactMemory[]
}

/**
 * Avisa as telas: as conversas do contato (painel do Atendimento) e, com cliente vinculado, a ficha
 * do cliente (canal da empresa e da filial do cliente). Payload só com ids.
 */
async function notify(companyId: string, contactId: Types.ObjectId | string) {
    try {
        const [conversations, contact] = await Promise.all([
            Conversation.find({ companyId, contactId }).select("_id companyId").lean() as Promise<Array<Pick<IConversation, "_id" | "companyId">>>,
            Contact.findOne({ _id: contactId, companyId }).select("clientId").lean(),
        ])
        for (const conversation of conversations) await publishToConversation(conversation, CONTACT_MEMORIES_EVENT, { conversationId: String(conversation._id) })
        if (!contact?.clientId) return
        const client = await Client.findOne({ _id: contact.clientId, companyId }).select("filialId").lean()
        await publishCompanyEvent({ companyId, filialId: client?.filialId ? String(client.filialId) : null, event: CLIENT_CONTACT_MEMORIES_EVENT, payload: { clientId: String(contact.clientId) } })
    } catch (error) {
        loggerFor({ companyId }).warn({ err: error, contactId: String(contactId) }, "[sales-agent] Falha ao avisar a mudança nas memórias do contato")
    }
}

const memoryNotFound = () => new DomainError(404, "Memória não encontrada")

async function findMemory(companyId: string, contactIds: readonly Types.ObjectId[], id: string): Promise<IContactMemory> {
    if (!Types.ObjectId.isValid(id) || contactIds.length === 0) throw memoryNotFound()
    const memory = (await ContactMemory.findOne({ _id: id, companyId, contactId: { $in: contactIds }, ativa: true }).lean()) as IContactMemory | null
    if (!memory) throw memoryNotFound()
    return memory
}

/** Edição pela equipe (formatada pelo "Resumo"), auditada. */
async function updateByUser(ctx: CompanyContext, current: IContactMemory, texto: string): Promise<MemoryMutationResult> {
    const formatted = await formatMemory(texto, ctx.companyId)
    const updated = (await ContactMemory.findOneAndUpdate(
        { _id: current._id },
        { $set: { texto: formatted.texto, resumo: formatted.resumo, origem: "usuario", updatedBy: ctx.auth.userId, updatedAt: new Date() } },
        { returnDocument: "after" },
    ).lean()) as IContactMemory
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: ENTITY, entidadeId: String(current._id), acao: "ATUALIZAR", antes: { texto: current.texto }, depois: { texto: updated.texto } })
    await notify(ctx.companyId, current.contactId)
    return { memoria: (await dtos([updated]))[0]!, formatadaPorIa: formatted.formatadaPorIa }
}

/** Exclusão pela equipe: arquiva (deixa de ser usada pelo agente), auditada. */
async function archiveByUser(ctx: CompanyContext, current: IContactMemory): Promise<void> {
    await ContactMemory.updateOne({ _id: current._id }, { $set: { ativa: false, updatedBy: ctx.auth.userId, updatedAt: new Date() } })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: ENTITY, entidadeId: String(current._id), acao: "EXCLUIR", antes: { texto: current.texto } })
    await notify(ctx.companyId, current.contactId)
}

// ── Equipe (atendimento) ────────────────────────────────────────────────────

export async function listContactMemories(ctx: CompanyContext, conversationId: string): Promise<MemoryDto[]> {
    const conversation = await findScopedConversation(ctx, conversationId)
    return dtos(await activeContactMemories(ctx.companyId, conversation.contactId))
}

export async function updateContactMemoryByUser(ctx: CompanyContext, conversationId: string, id: string, texto: string): Promise<MemoryMutationResult> {
    const conversation = await findScopedConversation(ctx, conversationId)
    return updateByUser(ctx, await findMemory(ctx.companyId, [conversation.contactId], id), texto)
}

export async function archiveContactMemoryByUser(ctx: CompanyContext, conversationId: string, id: string): Promise<void> {
    const conversation = await findScopedConversation(ctx, conversationId)
    await archiveByUser(ctx, await findMemory(ctx.companyId, [conversation.contactId], id))
}

// ── Equipe (ficha do cliente: memórias do agente de todos os contatos do cliente) ──

async function clientContacts(ctx: CompanyContext, clientId: string): Promise<Array<{ _id: Types.ObjectId; nome: string }>> {
    const client = await findScopedClient(ctx, clientId)
    return (await Contact.find({ companyId: ctx.companyId, clientId: client._id }).select("_id nome").lean()) as Array<{ _id: Types.ObjectId; nome: string }>
}

/** Memórias do agente na ficha: as ativas de cada contato do cliente (com o nome do contato quando há mais de um). */
export async function listClientContactMemories(ctx: CompanyContext, clientId: string): Promise<MemoryDto[]> {
    await dbConnect()
    const contacts = await clientContacts(ctx, clientId)
    if (contacts.length === 0) return []
    const rows = (await ContactMemory.find({ companyId: ctx.companyId, contactId: { $in: contacts.map((contact) => contact._id) }, ativa: true })
        .sort({ createdAt: 1 })
        .limit(CONTACT_MEMORY_LIMIT * contacts.length)
        .lean()) as IContactMemory[]
    const list = await dtos(rows)
    if (contacts.length === 1) return list
    const names = new Map(contacts.map((contact) => [String(contact._id), contact.nome]))
    return list.map((dto, index) => ({ ...dto, contato: names.get(String(rows[index]!.contactId)) ?? null }))
}

export async function updateClientContactMemoryByUser(ctx: CompanyContext, clientId: string, id: string, texto: string): Promise<MemoryMutationResult> {
    await dbConnect()
    const contacts = await clientContacts(ctx, clientId)
    return updateByUser(ctx, await findMemory(ctx.companyId, contacts.map((contact) => contact._id), id), texto)
}

export async function archiveClientContactMemoryByUser(ctx: CompanyContext, clientId: string, id: string): Promise<void> {
    await dbConnect()
    const contacts = await clientContacts(ctx, clientId)
    await archiveByUser(ctx, await findMemory(ctx.companyId, contacts.map((contact) => contact._id), id))
}

// ── Agente (ferramentas) ────────────────────────────────────────────────────

/** Porta de memória do atendimento real: grava, audita, registra a pílula e avisa a tela. */
export function contactMemoryPort(conversation: Pick<IConversation, "_id" | "companyId" | "contactId">, sessionId: Types.ObjectId): ContactMemoryPort {
    const companyId = String(conversation.companyId)
    const log = loggerFor({ companyId })
    const pill = async (acao: "criada" | "atualizada" | "removida", memory: { id: string; resumo: string }) => {
        await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "agente_memoria", dados: { acao, memoriaId: memory.id, resumo: memory.resumo } })
        await publishToConversation(conversation, "message-created", { conversationId: String(conversation._id) })
        await notify(companyId, conversation.contactId)
    }
    return {
        async create(texto) {
            const count = await ContactMemory.countDocuments({ companyId, contactId: conversation.contactId, ativa: true })
            if (count >= CONTACT_MEMORY_LIMIT) {
                // Limite: a mais antiga sai (o agente mantém o que é atual).
                const oldest = await ContactMemory.findOne({ companyId, contactId: conversation.contactId, ativa: true }).sort({ updatedAt: 1 }).select("_id").lean()
                if (oldest) await ContactMemory.updateOne({ _id: oldest._id }, { $set: { ativa: false, updatedBy: SALES_AGENT_ACTOR, updatedAt: new Date() } })
            }
            const formatted = await formatMemory(texto, companyId)
            const now = new Date()
            const memory = await ContactMemory.create({ companyId, contactId: conversation.contactId, texto: formatted.texto, resumo: formatted.resumo, origem: "agente", sessionId, createdBy: SALES_AGENT_ACTOR, updatedBy: SALES_AGENT_ACTOR, createdAt: now, updatedAt: now })
            await recordAudit({ companyId, userId: SALES_AGENT_ACTOR, entidade: ENTITY, entidadeId: String(memory._id), acao: "CRIAR", depois: { texto: memory.texto, autor: "Agente Vendedor" } })
            const saved = { id: String(memory._id), resumo: memory.resumo }
            await pill("criada", saved)
            log.info({ conversationId: String(conversation._id) }, "[sales-agent] Memória do contato registrada")
            return saved
        },
        async update(id, texto) {
            if (!Types.ObjectId.isValid(id)) return null
            const current = await ContactMemory.findOne({ _id: id, companyId, contactId: conversation.contactId, ativa: true }).lean()
            if (!current) return null
            const formatted = await formatMemory(texto, companyId)
            await ContactMemory.updateOne({ _id: current._id }, { $set: { texto: formatted.texto, resumo: formatted.resumo, origem: "agente", sessionId, updatedBy: SALES_AGENT_ACTOR, updatedAt: new Date() } })
            await recordAudit({ companyId, userId: SALES_AGENT_ACTOR, entidade: ENTITY, entidadeId: id, acao: "ATUALIZAR", antes: { texto: current.texto }, depois: { texto: formatted.texto, autor: "Agente Vendedor" } })
            const saved = { id, resumo: formatted.resumo }
            await pill("atualizada", saved)
            return saved
        },
        async remove(id) {
            if (!Types.ObjectId.isValid(id)) return null
            const current = await ContactMemory.findOne({ _id: id, companyId, contactId: conversation.contactId, ativa: true }).lean()
            if (!current) return null
            await ContactMemory.updateOne({ _id: current._id }, { $set: { ativa: false, updatedBy: SALES_AGENT_ACTOR, updatedAt: new Date() } })
            await recordAudit({ companyId, userId: SALES_AGENT_ACTOR, entidade: ENTITY, entidadeId: id, acao: "EXCLUIR", antes: { texto: current.texto }, depois: { autor: "Agente Vendedor" } })
            const removed = { id, resumo: current.resumo }
            await pill("removida", removed)
            return removed
        },
    }
}

/** Porta de memória do Simulador: nada é gravado; as memórias vivem só na conversa simulada. */
export function inMemoryContactMemoryPort(initial: Array<{ id: string; texto: string; resumo?: string }> = []): ContactMemoryPort & { list(): Array<{ id: string; texto: string; resumo: string }> } {
    const items = new Map(initial.map((item) => [item.id, { ...item, resumo: item.resumo ?? item.texto.slice(0, 80) }]))
    let seq = 0
    return {
        list: () => [...items.values()],
        async create(texto) {
            const id = `sim-${++seq}`
            const resumo = texto.length > 80 ? `${texto.slice(0, 79)}…` : texto
            items.set(id, { id, texto, resumo })
            return { id, resumo }
        },
        async update(id, texto) {
            const current = items.get(id)
            if (!current) return null
            const resumo = texto.length > 80 ? `${texto.slice(0, 79)}…` : texto
            items.set(id, { id, texto, resumo })
            return { id, resumo }
        },
        async remove(id) {
            const current = items.get(id)
            if (!current) return null
            items.delete(id)
            return { id, resumo: current.resumo }
        },
    }
}
