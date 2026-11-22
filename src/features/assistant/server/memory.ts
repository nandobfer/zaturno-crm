import { randomUUID } from "node:crypto"
import { DomainError } from "@/lib/auth/company-route"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import type { MemoryDto, MemoryMutationResult } from "@/features/ai/types"
import { AI_MEMORIES_UPDATED_EVENT, AI_MEMORY_AUDIT_ENTITY } from "@/features/ai/constants"
import {
    ASSISTANT_GLOBAL_CHANNEL,
    ASSISTANT_USER_MEMORY_LIMIT,
    ORIGIN_ASSISTANT_SOURCE,
    assertAssistantChannelSelection,
    assistantCompanyChannel,
    assistantTurnChannels,
    assistantUserChannel,
} from "@/features/engramind/constants"
import { toMemoryDomainError, isEngramindUnavailable } from "@/features/engramind/server/errors"
import { getMemoryContext, type MemoryContextResult } from "@/features/engramind/server/memory-context"
import {
    agentClient,
    archiveChannelMemory,
    authorNames,
    createChannelMemory,
    deleteChannelMemory,
    getChannelMemory,
    listChannelMemories,
    toMemoryDto,
    updateChannelMemory,
    userOrigin,
    type RemoteMemory,
} from "@/features/engramind/server/memories"
import { enqueuePendingWrite } from "@/features/engramind/server/pending-writes"

/**
 * Memórias do Agente Assistente no Engramind (ZC-20): canal global, um por empresa e um por pessoa
 * (`zaturno/assistente/*`). O turno lê global + pessoa + empresa aberta; o administrador edita os três escopos na
 * aba do assistente; o próprio assistente só grava no canal da PESSOA que conversa (nunca no global nem no da
 * empresa: nada de uma conversa individual vaza para colegas).
 */

export const ASSISTANT_MEMORY_LIMIT = 50

export type AssistantMemoryScope = { escopo: "global" } | { escopo: "empresa"; companyId: string } | { escopo: "usuario"; userId: string }

const channelOf = (scope: AssistantMemoryScope) => (scope.escopo === "global" ? ASSISTANT_GLOBAL_CHANNEL : scope.escopo === "empresa" ? assistantCompanyChannel(scope.companyId) : assistantUserChannel(scope.userId))
const limitOf = (scope: AssistantMemoryScope) => (scope.escopo === "usuario" ? ASSISTANT_USER_MEMORY_LIMIT : ASSISTANT_MEMORY_LIMIT)
const validateFor = (scope: AssistantMemoryScope) => (channels: readonly string[]) =>
    assertAssistantChannelSelection(channels, { companyId: scope.escopo === "empresa" ? scope.companyId : null, userId: scope.escopo === "usuario" ? scope.userId : null })

async function guarded<T>(run: () => Promise<T>): Promise<T> {
    try {
        return await run()
    } catch (error) {
        throw toMemoryDomainError(error)
    }
}

async function publish(scope: AssistantMemoryScope) {
    await publishToChannels([integrationChannel("ai")], AI_MEMORIES_UPDATED_EVENT, { escopo: `assistente-${scope.escopo}` })
}

async function listIn(scope: AssistantMemoryScope): Promise<RemoteMemory[]> {
    return listChannelMemories([channelOf(scope)], null, { client: await agentClient("assistente"), validate: validateFor(scope) })
}

export async function listAssistantMemories(scope: AssistantMemoryScope): Promise<MemoryDto[]> {
    return guarded(async () => {
        const rows = await listIn(scope)
        const names = await authorNames(rows)
        return rows.slice(0, limitOf(scope)).map((row) => toMemoryDto(row, names, { withOrigin: true }))
    })
}

type Actor = { userId: string; authId?: string }

const auditCompany = (scope: AssistantMemoryScope) => (scope.escopo === "empresa" ? scope.companyId : null)

export async function createAssistantMemory(scope: AssistantMemoryScope, texto: string, actor: Actor): Promise<MemoryMutationResult> {
    return guarded(async () => {
        const channel = channelOf(scope)
        const client = await agentClient("assistente")
        if ((await listIn(scope)).length >= limitOf(scope)) throw new DomainError(409, `Limite de ${limitOf(scope)} memórias atingido. Exclua uma antes de adicionar outra.`, "MEMORY_LIMIT")
        const memory = await createChannelMemory(channel, { text: texto.trim(), key: `mem-${randomUUID()}`, origin: userOrigin(actor.userId) }, client)
        await recordAudit({ companyId: auditCompany(scope), userId: actor.userId, authId: actor.authId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: memory.id, acao: "CRIAR", depois: { escopo: `assistente-${scope.escopo}`, canal: channel, texto: memory.text } })
        await publish(scope)
        return { memoria: toMemoryDto(memory, await authorNames([memory]), { withOrigin: true }) }
    })
}

async function findIn(scope: AssistantMemoryScope, id: string) {
    const memory = await getChannelMemory(id, [channelOf(scope)], await agentClient("assistente"))
    if (!memory) throw new DomainError(404, "Memória não encontrada", "NOT_FOUND")
    return memory
}

export async function updateAssistantMemory(scope: AssistantMemoryScope, id: string, texto: string, actor: Actor): Promise<MemoryMutationResult> {
    return guarded(async () => {
        const current = await findIn(scope, id)
        const updated = await updateChannelMemory(current.id, { text: texto.trim(), origin: userOrigin(actor.userId) }, await agentClient("assistente"))
        await recordAudit({ companyId: auditCompany(scope), userId: actor.userId, authId: actor.authId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: id, acao: "ATUALIZAR", antes: { texto: current.text }, depois: { texto: updated.text } })
        await publish(scope)
        return { memoria: toMemoryDto(updated, await authorNames([updated]), { withOrigin: true }) }
    })
}

export async function deleteAssistantMemory(scope: AssistantMemoryScope, id: string, actor: Actor): Promise<void> {
    return guarded(async () => {
        const current = await findIn(scope, id)
        await deleteChannelMemory(current.id, await agentClient("assistente"))
        await recordAudit({ companyId: auditCompany(scope), userId: actor.userId, authId: actor.authId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: id, acao: "EXCLUIR", antes: { escopo: `assistente-${scope.escopo}`, canal: channelOf(scope), texto: current.text } })
        await publish(scope)
    })
}

// ── Turno ───────────────────────────────────────────────────────────────────

/** Bloco das memórias do turno (global + pessoa + empresa aberta). Nunca lança. */
export async function assistantMemoryContext(userId: string, companyId: string | null): Promise<MemoryContextResult> {
    return getMemoryContext(companyId, assistantTurnChannels(userId, companyId), { agent: "assistente", validate: (channels) => assertAssistantChannelSelection(channels, { companyId, userId }) })
}

export interface AssistantMemoryTurn {
    userId: string
    companyId: string | null
    displayName: string
    sessionId: string
}

/** Busca nas memórias do escopo do turno (texto e título). */
export async function searchTurnMemories(turn: AssistantMemoryTurn, query: string): Promise<{ id: string; resumo: string; texto: string }[]> {
    const channels = assertAssistantChannelSelection(assistantTurnChannels(turn.userId, turn.companyId), turn)
    const client = await agentClient("assistente")
    const result = await client.call<{ memories?: RemoteMemory[]; results?: { memory?: RemoteMemory }[] }>("POST", "/v1/memories/search", { body: { query, channels, limit: 10 } })
    const memories = result.memories ?? (result.results ?? []).map((item) => item.memory).filter((memory): memory is RemoteMemory => Boolean(memory))
    return memories.filter((memory) => channels.includes(memory.channel)).map((memory) => ({ id: memory.id, resumo: memory.title ?? "", texto: memory.text }))
}

export async function readTurnMemory(turn: AssistantMemoryTurn, id: string): Promise<{ id: string; texto: string } | null> {
    const memory = await getChannelMemory(id, assistantTurnChannels(turn.userId, turn.companyId), await agentClient("assistente"))
    return memory ? { id: memory.id, texto: memory.text } : null
}

/**
 * O assistente lembra algo da PESSOA (só o canal dela): com 20 ativas, arquiva a menos recente. Engramind fora do
 * ar → a gravação vai para a fila de pendências (entregue pela rotina a cada minuto).
 */
export async function rememberAboutUser(turn: AssistantMemoryTurn, texto: string): Promise<{ status: "saved" | "queued" }> {
    const channel = assistantUserChannel(turn.userId)
    const key = `assistente-${randomUUID()}`
    const origin = { source: ORIGIN_ASSISTANT_SOURCE, label: turn.displayName }
    const log = loggerFor({ userId: turn.userId, ...(turn.companyId ? { companyId: turn.companyId } : {}) })
    try {
        const client = await agentClient("assistente")
        const scope: AssistantMemoryScope = { escopo: "usuario", userId: turn.userId }
        const active = await listChannelMemories([channel], null, { client, validate: validateFor(scope) })
        if (active.length >= ASSISTANT_USER_MEMORY_LIMIT) {
            const victims = [...active].sort((a, b) => a.updated_at.localeCompare(b.updated_at)).slice(0, active.length - ASSISTANT_USER_MEMORY_LIMIT + 1)
            for (const memory of victims) await archiveChannelMemory(memory.id, client)
        }
        const memory = await createChannelMemory(channel, { text: texto.trim(), key, origin }, client)
        await recordAudit({ userId: turn.userId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: memory.id, acao: "CRIAR", depois: { escopo: "assistente-usuario", canal: channel, autor: turn.displayName } })
        return { status: "saved" }
    } catch (error) {
        if (!isEngramindUnavailable(error)) throw error
        await enqueuePendingWrite({ companyId: turn.companyId ?? "assistente", contactId: null, channel, op: "upsert", target: key, body: { text: texto.trim(), origin } }, error)
        log.warn({ sessionId: turn.sessionId }, "[assistant] memória da pessoa na fila de pendências")
        return { status: "queued" }
    }
}
