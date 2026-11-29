import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AgentSession } from "@/lib/db/models/AgentSession"
import { Contact } from "@/lib/db/models/Contact"
import type { IConversation } from "@/lib/db/models/Conversation"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { findScopedClient } from "@/features/clients/services/client-access"
import { findScopedConversation } from "@/features/conversations/services/conversation-access"
import { publishToConversation, recordConversationEvent } from "@/features/conversations/services/conversation-events"
import type { MemoryDto, MemoryMutationResult } from "@/features/ai/types"
import { CONTACT_MEMORY_LIMIT, ORIGIN_AGENT, PENDING_ID_PREFIX, assertChannelSelection, contactChannel, parseMemoryChannel } from "@/features/engramind/constants"
import { isEngramindUnavailable, toMemoryDomainError } from "@/features/engramind/server/errors"
import { engramindConnection } from "@/features/engramind/server/client"
import { dropContextCacheForChannel } from "@/features/engramind/server/memory-context"
import {
    agentClient,
    archiveChannelMemory,
    authorNames,
    createBody,
    createChannelMemory,
    deleteChannelMemory,
    getChannelMemory,
    makeRoomInChannel,
    listChannelMemories,
    provisionalTitle,
    memoryResumo,
    restoreChannelMemory,
    toMemoryDto,
    updateChannelMemory,
    userOrigin,
    type RemoteMemory,
} from "@/features/engramind/server/memories"
import { discardChannelPendingWrites, enqueuePendingWrite, findPendingCreation, removePendingCreation, updatePendingCreation } from "@/features/engramind/server/pending-writes"
import { engramindCodeOf } from "@engramind/client/server"
import { SALES_AGENT_ACTOR } from "../constants"
import type { ContactMemoryPort } from "../engine/types"
import { notifyContactMemories } from "./contact-memory-notify"

/**
 * Memórias do CONTATO (issue #30; fonte: Engramind, ZC-2): canal
 * `zaturno/empresas/<companyId>/contatos/<contactId>`. O Agente Vendedor registra, atualiza e remove pelas
 * próprias ferramentas (pílula "Nova memória · …" na conversa); a equipe vê a lista no atendimento e na
 * ficha do cliente ("Memórias do agente") e, com `conversations.contact_memories`, edita e exclui.
 * Excluir arquiva. Até 20 ativas por contato. O contato vem sempre do banco, filtrado pela empresa; o
 * canal de cada memória é conferido antes de editar ou arquivar (memória de outro contato → 404).
 * Engramind fora do ar: a ferramenta do agente enfileira (`engramind_pending_writes`) e o turno segue; a
 * equipe recebe erro acionável.
 */

export { CONTACT_MEMORY_LIMIT }
const ENTITY = "MemoriaContato"

const memoryNotFound = () => new DomainError(404, "Memória não encontrada")

async function guarded<T>(run: () => Promise<T>): Promise<T> {
    try {
        return await run()
    } catch (error) {
        throw toMemoryDomainError(error)
    }
}

async function dtos(rows: RemoteMemory[]): Promise<MemoryDto[]> {
    const names = await authorNames(rows)
    return rows.map((row) => toMemoryDto(row, names, { withOrigin: true }))
}

/** Ativas mais antigas primeiro (como o agente e as telas sempre mostraram). */
const oldestFirst = (rows: RemoteMemory[]) => [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))

/** As `CONTACT_MEMORY_LIMIT` mais recentes, mais antigas primeiro (acima do limite, as novas nunca somem da lista). */
const latestOldestFirst = (rows: RemoteMemory[]) => oldestFirst(rows).slice(-CONTACT_MEMORY_LIMIT)

/** Edição pela equipe (origem `usuario`), auditada. */
async function updateByUser(ctx: CompanyContext, current: RemoteMemory, contactId: string, texto: string): Promise<MemoryMutationResult> {
    const updated = await updateChannelMemory(current.id, { text: texto.trim(), origin: userOrigin(ctx.auth.userId) })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: ENTITY, entidadeId: current.id, acao: "ATUALIZAR", antes: { texto: current.text }, depois: { texto: updated.text } })
    await notifyContactMemories(ctx.companyId, contactId)
    return { memoria: (await dtos([updated]))[0]! }
}

/** Exclusão pela equipe: arquiva (deixa de ser usada pelo agente), auditada. */
async function archiveByUser(ctx: CompanyContext, current: RemoteMemory, contactId: string): Promise<void> {
    await archiveChannelMemory(current.id)
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: ENTITY, entidadeId: current.id, acao: "EXCLUIR", antes: { texto: current.text } })
    await notifyContactMemories(ctx.companyId, contactId)
}

async function findMemory(companyId: string, contactIds: readonly string[], id: string): Promise<{ memory: RemoteMemory; contactId: string }> {
    if (contactIds.length === 0) throw memoryNotFound()
    const memory = await getChannelMemory(id, contactIds.map((contactId) => contactChannel(companyId, contactId)))
    const ref = parseMemoryChannel(memory?.channel)
    if (!memory || ref?.kind !== "contato") throw memoryNotFound()
    return { memory, contactId: ref.contactId }
}

// ── Equipe (atendimento) ────────────────────────────────────────────────────

/** Memórias do contato da conversa: as ativas ou, com `arquivadas`, as arquivadas mais recentes (até 5). */
export async function listContactMemories(ctx: CompanyContext, conversationId: string, options: { arquivadas?: boolean } = {}): Promise<MemoryDto[]> {
    const conversation = await findScopedConversation(ctx, conversationId)
    const channels = [contactChannel(ctx.companyId, String(conversation.contactId))]
    return guarded(async () =>
        dtos(options.arquivadas ? recentlyArchived(await listChannelMemories(channels, ctx.companyId, { status: "archived" })) : latestOldestFirst(await listChannelMemories(channels, ctx.companyId))),
    )
}

export async function updateContactMemoryByUser(ctx: CompanyContext, conversationId: string, id: string, texto: string): Promise<MemoryMutationResult> {
    const conversation = await findScopedConversation(ctx, conversationId)
    return guarded(async () => {
        const { memory, contactId } = await findMemory(ctx.companyId, [String(conversation.contactId)], id)
        return updateByUser(ctx, memory, contactId, texto)
    })
}

export async function archiveContactMemoryByUser(ctx: CompanyContext, conversationId: string, id: string): Promise<void> {
    const conversation = await findScopedConversation(ctx, conversationId)
    return guarded(async () => {
        const { memory, contactId } = await findMemory(ctx.companyId, [String(conversation.contactId)], id)
        await archiveByUser(ctx, memory, contactId)
    })
}

/** Restaura a memória arquivada do contato da conversa (mesma regra da ficha: teto de ativas, 409 `MEMORY_LIMIT`). */
export async function restoreContactMemoryByUser(ctx: CompanyContext, conversationId: string, id: string): Promise<void> {
    const conversation = await findScopedConversation(ctx, conversationId)
    return guarded(async () => restoreByUser(ctx, [String(conversation.contactId)], id))
}

// ── Equipe (ficha do cliente: memórias do agente de todos os contatos do cliente) ──

async function clientContacts(ctx: CompanyContext, clientId: string): Promise<Array<{ _id: Types.ObjectId; nome: string }>> {
    const client = await findScopedClient(ctx, clientId)
    await dbConnect()
    return (await Contact.find({ companyId: ctx.companyId, clientId: client._id }).select("_id nome").lean()) as Array<{ _id: Types.ObjectId; nome: string }>
}

/** Arquivadas exibidas na ficha ("Arquivadas recentemente"), como nas Memórias do vendedor. */
export const ARCHIVED_RECENT_LIMIT = 5

const recentlyArchived = (rows: RemoteMemory[]) => [...rows].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, ARCHIVED_RECENT_LIMIT)

/**
 * Memórias do agente na ficha: as ativas de cada contato do cliente (mais antigas primeiro) ou, com `arquivadas`, as
 * arquivadas mais recentes (até 5). O nome do contato vem quando o cliente tem mais de um.
 */
export async function listClientContactMemories(ctx: CompanyContext, clientId: string, options: { arquivadas?: boolean } = {}): Promise<MemoryDto[]> {
    const contacts = await clientContacts(ctx, clientId)
    if (contacts.length === 0) return []
    return guarded(async () => {
        const channels = contacts.map((contact) => contactChannel(ctx.companyId, String(contact._id)))
        const rows = options.arquivadas ? recentlyArchived(await listChannelMemories(channels, ctx.companyId, { status: "archived" })) : oldestFirst(await listChannelMemories(channels, ctx.companyId))
        const list = await dtos(rows)
        if (contacts.length === 1) return list
        const names = new Map(contacts.map((contact) => [String(contact._id), contact.nome]))
        return list.map((dto, index) => {
            const ref = parseMemoryChannel(rows[index]!.channel)
            return { ...dto, contato: ref?.kind === "contato" ? (names.get(ref.contactId) ?? null) : null }
        })
    })
}

export async function updateClientContactMemoryByUser(ctx: CompanyContext, clientId: string, id: string, texto: string): Promise<MemoryMutationResult> {
    const contacts = await clientContacts(ctx, clientId)
    return guarded(async () => {
        const { memory, contactId } = await findMemory(ctx.companyId, contacts.map((contact) => String(contact._id)), id)
        return updateByUser(ctx, memory, contactId, texto)
    })
}

export async function archiveClientContactMemoryByUser(ctx: CompanyContext, clientId: string, id: string): Promise<void> {
    const contacts = await clientContacts(ctx, clientId)
    return guarded(async () => {
        const { memory, contactId } = await findMemory(ctx.companyId, contacts.map((contact) => String(contact._id)), id)
        await archiveByUser(ctx, memory, contactId)
    })
}

/** Fila por canal das restaurações: contar as ativas e reativar viram um passo só no processo do app. */
const restoreQueues = new Map<string, Promise<unknown>>()

async function serializedByChannel<T>(channel: string, run: () => Promise<T>): Promise<T> {
    const previous = restoreQueues.get(channel) ?? Promise.resolve()
    const current = previous.catch(() => undefined).then(run)
    const settled = current.catch(() => undefined)
    restoreQueues.set(channel, settled)
    void settled.then(() => {
        if (restoreQueues.get(channel) === settled) restoreQueues.delete(channel)
    })
    return current
}

/**
 * Restaura (reativa) uma memória do agente arquivada na ficha, respeitando o teto de ativas do contato (409
 * `MEMORY_LIMIT`). Já ativa: nada muda. Memória de contato de outro cliente: 404. As restaurações do mesmo canal
 * passam uma de cada vez (conferir o teto e reativar), para duas simultâneas não passarem do limite.
 */
export async function restoreClientContactMemoryByUser(ctx: CompanyContext, clientId: string, id: string): Promise<void> {
    const contacts = await clientContacts(ctx, clientId)
    return guarded(async () => restoreByUser(ctx, contacts.map((contact) => String(contact._id)), id))
}

/** Restauração pela equipe, restrita aos canais dos contatos informados (memória de outro contato → 404). */
async function restoreByUser(ctx: CompanyContext, contactIds: readonly string[], id: string): Promise<void> {
    const channels = contactIds.map((contactId) => contactChannel(ctx.companyId, contactId))
    const found = channels.length ? await getChannelMemory(id, channels, undefined, { includeArchived: true }) : null
    const ref = parseMemoryChannel(found?.channel)
    if (!found || ref?.kind !== "contato") throw memoryNotFound()
    await serializedByChannel(found.channel, async () => {
        // Relê dentro da fila: outra restauração pode ter reativado esta ou ocupado a última vaga.
        const memory = await getChannelMemory(found.id, [found.channel], undefined, { includeArchived: true })
        if (!memory) throw memoryNotFound()
        if (memory.status !== "archived") return
        if ((await listChannelMemories([memory.channel], ctx.companyId)).length >= CONTACT_MEMORY_LIMIT) {
            throw new DomainError(409, `Este contato já tem ${CONTACT_MEMORY_LIMIT} memórias ativas. Arquive uma antes de restaurar.`, "MEMORY_LIMIT")
        }
        await restoreChannelMemory(memory.id)
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: ENTITY, entidadeId: memory.id, acao: "RESTAURAR", antes: { status: "archived" }, depois: { status: "active", texto: memory.text } })
        await notifyContactMemories(ctx.companyId, ref.contactId)
    })
}

// ── Reset do atendimento do contato (ZC-42) ──────────────────────────────────────────

const PURGE_PAGE = 100
const PURGE_MAX_PAGES = 50

export interface ContactMemoryPurgeResult {
    memorias: number
    pendencias: number
}

/**
 * Exclui DE VEZ todas as memórias do canal do contato (ativas, fixadas e arquivadas), as gravações pendentes
 * do canal e o bloco em cache que o inclua. Integração não configurada: não há memórias no Engramind (só limpa
 * a fila e o cache). Engramind indisponível: lança `DomainError` 503 — quem chama ainda não alterou nada.
 */
/** Ids de todas as memórias do canal do contato, em todos os status (canal ainda não criado: nenhuma). */
async function allChannelMemoryIds(client: Awaited<ReturnType<typeof agentClient>>, channel: string): Promise<Set<string>> {
    const ids = new Set<string>()
    let cursor: string | null = null
    for (let page = 0; page < PURGE_MAX_PAGES; page++) {
        let result: { memories?: RemoteMemory[]; next_cursor?: string | null }
        try {
            result = await client.call("GET", "/v1/memories", { query: { channels: channel, status: "active,permanent,archived", limit: PURGE_PAGE, ...(cursor ? { cursor } : {}) } })
        } catch (error) {
            // Canal ainda não criado (contato sem memórias): nada a listar.
            if (engramindCodeOf(error) === "CHANNEL_NOT_FOUND") break
            throw error
        }
        for (const memory of result.memories ?? []) if (memory.channel === channel) ids.add(memory.id)
        cursor = result.next_cursor ?? null
        if (!cursor) break
    }
    return ids
}

/**
 * Quantas memórias o reset apagaria (todos os status), para as opções do reset por número. Integração não
 * configurada: 0. Engramind indisponível: `null` — a leitura das opções não falha por isso.
 */
export async function countContactMemories(companyId: string, contactId: string): Promise<number | null> {
    const channel = contactChannel(companyId, contactId)
    assertChannelSelection([channel], companyId)
    if (!(await engramindConnection())) return 0
    try {
        return (await allChannelMemoryIds(await agentClient(), channel)).size
    } catch {
        return null
    }
}

export async function purgeContactMemories(companyId: string, contactId: string): Promise<ContactMemoryPurgeResult> {
    const channel = contactChannel(companyId, contactId)
    assertChannelSelection([channel], companyId)
    let memorias = 0
    if (await engramindConnection()) {
        memorias = await guarded(async () => {
            const client = await agentClient()
            const ids = await allChannelMemoryIds(client, channel)
            let deleted = 0
            for (const id of ids) {
                try {
                    await deleteChannelMemory(id, client)
                    deleted++
                } catch (error) {
                    if (engramindCodeOf(error) !== "MEMORY_NOT_FOUND") throw error
                }
            }
            return deleted
        })
    }
    const pendencias = await discardChannelPendingWrites(channel)
    await dropContextCacheForChannel(channel)
    return { memorias, pendencias }
}

// ── Agente (ferramentas) ────────────────────────────────────────────────────

/** Id como o modelo citou do bloco (`#m_…` → `m_…`). */
const cleanId = (id: string) => id.trim().replace(/^#/, "")

/** Chave determinística da memória criada pelo agente (a entrega da fila repete sem duplicar). */
export const agentMemoryKey = () => `ctm-${new Types.ObjectId().toHexString()}`

/**
 * Porta de memória do atendimento real: grava no canal do contato (token do agente), audita, registra a
 * pílula e avisa a tela. Engramind indisponível: a gravação vai para a fila e a ferramenta responde como
 * gravada (a criação na fila ganha o id `pendente:<chave>`, que as próprias ferramentas aceitam).
 */
export function contactMemoryPort(conversation: Pick<IConversation, "_id" | "companyId" | "contactId">, sessionId: Types.ObjectId): ContactMemoryPort {
    const companyId = String(conversation.companyId)
    const contactId = String(conversation.contactId)
    const channel = contactChannel(companyId, contactId)
    const log = loggerFor({ companyId })
    const origin = { ...ORIGIN_AGENT }
    const pill = async (acao: "criada" | "atualizada" | "removida", memory: { id: string; resumo: string }) => {
        await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "agente_memoria", dados: { acao, memoriaId: memory.id, resumo: memory.resumo } })
        await publishToConversation(conversation, "message-created", { conversationId: String(conversation._id) })
        await notifyContactMemories(companyId, contactId)
    }
    const audit = (acao: "CRIAR" | "ATUALIZAR" | "EXCLUIR", entidadeId: string, data: { antes?: Record<string, unknown>; depois?: Record<string, unknown> }) =>
        recordAudit({ companyId, userId: SALES_AGENT_ACTOR, entidade: ENTITY, entidadeId, acao, ...data })
    const queue = async (op: "upsert" | "update" | "archive", target: string, body: Record<string, unknown> | undefined, error: unknown) => {
        if (!isEngramindUnavailable(error)) throw error
        await enqueuePendingWrite({ companyId, contactId, channel, op, target, ...(body ? { body } : {}) }, error)
    }
    /** Memória criada que ainda está na fila, pelo id `pendente:<chave>` (já entregue → a memória pela chave). */
    const pendingKey = (id: string) => (id.startsWith(PENDING_ID_PREFIX) ? id.slice(PENDING_ID_PREFIX.length) : null)
    async function deliveredByKey(key: string): Promise<RemoteMemory | null> {
        const client = await agentClient()
        const result = await client.call<{ memories: RemoteMemory[] }>("GET", "/v1/memories", { query: { channels: channel, key, limit: 1 } })
        const memory = result.memories[0]
        return memory && memory.channel === channel && memory.status !== "archived" ? memory : null
    }

    async function makeRoom(client: Awaited<ReturnType<typeof agentClient>>) {
        // Limite: a menos recente sai (o agente mantém o que é atual).
        for (const oldest of await makeRoomInChannel(channel, companyId, CONTACT_MEMORY_LIMIT, client)) {
            await audit("EXCLUIR", oldest.id, { antes: { texto: oldest.text }, depois: { autor: ORIGIN_AGENT.label, motivo: "limite" } })
        }
    }

    /**
     * O atendimento ainda existe? O reset do atendimento do contato (ZC-42) apaga as sessões: um turno em preparo
     * naquele momento não grava, edita nem remove memória depois disso (senão o próximo atendimento a usaria).
     */
    async function sessionGone(): Promise<boolean> {
        if (await AgentSession.exists({ _id: sessionId, companyId })) return false
        log.info({ conversationId: String(conversation._id), sessionId: String(sessionId) }, "[sales-agent] Memória do contato descartada: o atendimento não existe mais (reset)")
        return true
    }

    return {
        async create(texto) {
            const text = texto.trim()
            if (await sessionGone()) return { id: "descartada", resumo: provisionalTitle(text) }
            const key = agentMemoryKey()
            let saved: { id: string; resumo: string }
            try {
                const client = await agentClient()
                await makeRoom(client)
                const memory = await createChannelMemory(channel, { text, key, origin }, client)
                saved = { id: memory.id, resumo: memoryResumo(memory) }
                await audit("CRIAR", memory.id, { depois: { texto: memory.text, autor: ORIGIN_AGENT.label, sessao: String(sessionId) } })
            } catch (error) {
                await queue("upsert", key, createBody(channel, { text, key, origin }), error)
                saved = { id: `${PENDING_ID_PREFIX}${key}`, resumo: provisionalTitle(text) }
                await audit("CRIAR", saved.id, { depois: { texto: text, autor: ORIGIN_AGENT.label, sessao: String(sessionId), pendente: true } })
            }
            await pill("criada", saved)
            log.info({ conversationId: String(conversation._id), pendente: saved.id.startsWith(PENDING_ID_PREFIX) }, "[sales-agent] Memória do contato registrada")
            return saved
        },
        async update(rawId, texto) {
            if (await sessionGone()) return null
            const id = cleanId(rawId)
            const text = texto.trim()
            const key = pendingKey(id)
            let target = id
            if (key) {
                if (await updatePendingCreation(channel, key, text, origin)) {
                    const saved = { id, resumo: provisionalTitle(text) }
                    await audit("ATUALIZAR", id, { depois: { texto: text, autor: ORIGIN_AGENT.label, pendente: true } })
                    await pill("atualizada", saved)
                    return saved
                }
                const delivered = await deliveredByKey(key).catch(() => null)
                if (!delivered) return null
                target = delivered.id
            }
            try {
                const current = await getChannelMemory(target, [channel])
                if (!current) return null
                const updated = await updateChannelMemory(current.id, { text, origin })
                const saved = { id: updated.id, resumo: memoryResumo(updated) }
                await audit("ATUALIZAR", updated.id, { antes: { texto: current.text }, depois: { texto: updated.text, autor: ORIGIN_AGENT.label } })
                await pill("atualizada", saved)
                return saved
            } catch (error) {
                // O canal da memória é conferido de novo na entrega da fila.
                await queue("update", target, { text, origin }, error)
                const saved = { id: target, resumo: provisionalTitle(text) }
                await audit("ATUALIZAR", target, { depois: { texto: text, autor: ORIGIN_AGENT.label, pendente: true } })
                await pill("atualizada", saved)
                return saved
            }
        },
        async remove(rawId) {
            if (await sessionGone()) return null
            const id = cleanId(rawId)
            const key = pendingKey(id)
            let target = id
            if (key) {
                const pending = await findPendingCreation(channel, key)
                if (pending && (await removePendingCreation(channel, key))) {
                    const removed = { id, resumo: provisionalTitle(String(pending.body.text ?? "")) }
                    await audit("EXCLUIR", id, { antes: { texto: pending.body.text ?? null }, depois: { autor: ORIGIN_AGENT.label, pendente: true } })
                    await pill("removida", removed)
                    return removed
                }
                const delivered = await deliveredByKey(key).catch(() => null)
                if (!delivered) return null
                target = delivered.id
            }
            try {
                const current = await getChannelMemory(target, [channel])
                if (!current) return null
                await archiveChannelMemory(current.id)
                const removed = { id: current.id, resumo: memoryResumo(current) }
                await audit("EXCLUIR", current.id, { antes: { texto: current.text }, depois: { autor: ORIGIN_AGENT.label } })
                await pill("removida", removed)
                return removed
            } catch (error) {
                await queue("archive", target, undefined, error)
                const removed = { id: target, resumo: "memória do contato" }
                await audit("EXCLUIR", target, { depois: { autor: ORIGIN_AGENT.label, pendente: true } })
                await pill("removida", removed)
                return removed
            }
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
