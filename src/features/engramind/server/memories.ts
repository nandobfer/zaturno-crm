import type { EngramindMemory, MemoryWrite } from "@engramind/client"
import type { EngramindClient } from "@engramind/client/server"
import { engramindCodeOf } from "@engramind/client/server"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Contact } from "@/lib/db/models/Contact"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { MemoryDto } from "@/features/ai/types"
import {
    GLOBAL_CHANNEL_DESCRIPTION,
    GLOBAL_CHANNEL_NAME,
    ASSISTANT_GLOBAL_CHANNEL_DESCRIPTION,
    ORIGIN_AGENT,
    ORIGIN_ASSISTANT_SOURCE,
    ORIGIN_USER_SOURCE,
    assertChannelSelection,
    assistantCompanyChannelName,
    assistantGlobalChannelName,
    assistantUserChannelName,
    parseAssistantChannel,
    type EngramindAgentKind,
    companyChannelName,
    contactChannelName,
    parseMemoryChannel,
    GARIMPEIRO_GLOBAL_CHANNEL_DESCRIPTION,
    GARIMPEIRO_GLOBAL_CHANNEL_NAME,
    garimpeiroCompanyChannelName,
    parseGarimpeiroChannel,
} from "../constants"
import { agentTarget, clientFor, engramindConnection } from "./client"
import { withChannel, type ChannelLabel } from "./channels"
import { companyDisplayName, personDisplayName } from "../display/channel-labels"
import { EngramindUnavailableError, notConfigured } from "./errors"

/**
 * Memórias por canal do Agente Vendedor (ZC-2), SOMENTE servidor, sempre com o token do agente. Toda
 * leitura informa os canais (`assertChannelSelection`); ler, editar, arquivar ou excluir pelo id confere
 * antes o canal da memória (outro canal → "não encontrada", como se não existisse). O resumo exibido é o
 * título do Redator do Engramind (o provisório — a primeira frase — enquanto `title_state = pending`).
 */

export interface MemoryOrigin {
    source: string
    label?: string | null
}

/** Memória do Engramind com os campos que a lib não tipa. */
export type RemoteMemory = EngramindMemory & { key?: string | null; last_origin?: MemoryOrigin | null }

const MEMORY_ID = /^m_[A-Za-z0-9_-]+$/
const MAX_PAGES = 20

export const userOrigin = (userId: string): MemoryOrigin => ({ source: ORIGIN_USER_SOURCE, label: userId })

/** Cliente do agente; sem configuração ou sem token, erro de indisponibilidade acionável. */
export async function agentClient(agent: EngramindAgentKind = "vendedor"): Promise<EngramindClient> {
    if (!(await engramindConnection())) throw notConfigured()
    const target = await agentTarget(agent)
    const label = agent === "assistente" ? "Agente Assistente" : agent === "garimpeiro" ? "Agente Garimpeiro" : "Agente Atendente"
    if (!target) throw new EngramindUnavailableError(`Token do ${label} indisponível: execute a configuração automática em Integrações › Engramind.`)
    return clientFor(target.baseUrl, target.token)
}

/** Nome e descrição do canal (para criá-lo na primeira gravação). */
export async function channelLabel(slug: string): Promise<ChannelLabel> {
    const garimpeiro = parseGarimpeiroChannel(slug)
    if (garimpeiro) {
        if (garimpeiro.kind === "global") return { name: GARIMPEIRO_GLOBAL_CHANNEL_NAME, description: GARIMPEIRO_GLOBAL_CHANNEL_DESCRIPTION }
        await dbConnect()
        const company = await Company.findById(garimpeiro.companyId).select("nome").lean()
        const companyName = companyDisplayName(company?.nome)
        return { name: garimpeiroCompanyChannelName(companyName), description: `Aprendizados de prospecção do Agente Garimpeiro para a empresa ${companyName}.` }
    }
    const assistant = parseAssistantChannel(slug)
    if (assistant) {
        const { assistantDisplayName } = await import("./bootstrap")
        const name = await assistantDisplayName()
        if (assistant.kind === "global") return { name: assistantGlobalChannelName(name), description: ASSISTANT_GLOBAL_CHANNEL_DESCRIPTION }
        await dbConnect()
        if (assistant.kind === "empresa") {
            const company = await Company.findById(assistant.companyId).select("nome").lean()
            const companyName = companyDisplayName(company?.nome)
            return { name: assistantCompanyChannelName(name, companyName), description: `Instruções que o assistente segue na empresa ${companyName}.` }
        }
        const names = await userDisplayNames([assistant.userId])
        return { name: assistantUserChannelName(name, personDisplayName(names.get(assistant.userId))), description: "O que o assistente lembra sobre uma pessoa (preferências e jeito de trabalhar)." }
    }
    const ref = parseMemoryChannel(slug)
    if (!ref) throw new Error(`Canal fora da rede do Agente Atendente: ${slug}`)
    if (ref.kind === "global") return { name: GLOBAL_CHANNEL_NAME, description: GLOBAL_CHANNEL_DESCRIPTION }
    await dbConnect()
    const company = await Company.findById(ref.companyId).select("nome").lean()
    const companyName = companyDisplayName(company?.nome)
    if (ref.kind === "empresa") return { name: companyChannelName(companyName), description: `Instruções que o Agente Atendente segue na empresa ${companyName}.` }
    const contact = await Contact.findOne({ _id: ref.contactId, companyId: ref.companyId }).select("nome").lean()
    return { name: contactChannelName(contact?.nome?.trim() ?? ""), description: `Memórias do Agente Atendente sobre um contato da empresa ${companyName}.` }
}

export async function listChannelMemories(channels: readonly string[], companyId: string | null, options: { client?: EngramindClient; validate?: (channels: readonly string[]) => string[]; status?: string } = {}): Promise<RemoteMemory[]> {
    const selection = options.validate ? options.validate(channels) : assertChannelSelection(channels, companyId)
    const client = options.client ?? (await agentClient())
    const all: RemoteMemory[] = []
    let cursor: string | null = null
    for (let page = 0; page < MAX_PAGES; page++) {
        const result: { memories: EngramindMemory[]; next_cursor: string | null } = await client.memories.list({ channels: selection.join(","), status: options.status ?? "active,permanent", limit: 100, ...(cursor ? { cursor } : {}) })
        all.push(...(result.memories as RemoteMemory[]))
        cursor = result.next_cursor
        if (!cursor) break
    }
    return all
}

export async function countActiveMemories(channel: string, companyId: string | null, client?: EngramindClient): Promise<number> {
    return (await listChannelMemories([channel], companyId, client ? { client } : {})).length
}

/** Memória pelo id, só se estiver num dos canais esperados (senão `null`); arquivada só com `includeArchived`. */
export async function getChannelMemory(id: string, channels: readonly string[], client?: EngramindClient, options: { includeArchived?: boolean } = {}): Promise<RemoteMemory | null> {
    if (!MEMORY_ID.test(id) || channels.length === 0) return null
    const api = client ?? (await agentClient())
    try {
        const memory = (await api.memories.get(id)) as RemoteMemory
        return channels.includes(memory.channel) && (options.includeArchived || memory.status !== "archived") ? memory : null
    } catch (error) {
        const code = engramindCodeOf(error)
        if (code === "MEMORY_NOT_FOUND" || code === "CHANNEL_NOT_SUBSCRIBED") return null
        throw error
    }
}

export interface CreateMemoryInput {
    text: string
    key: string
    origin: MemoryOrigin
}

/** Corpo de `create_memory` com chave determinística e `upsert` (repetir nunca duplica). */
export function createBody(channel: string, input: CreateMemoryInput): Record<string, unknown> {
    return { channel, text: input.text, key: input.key, upsert: true, origin: input.origin }
}

export async function createChannelMemory(channel: string, input: CreateMemoryInput, client?: EngramindClient): Promise<RemoteMemory> {
    const api = client ?? (await agentClient())
    const written = await withChannel(channel, () => channelLabel(channel), () => api.call<MemoryWrite>("POST", "/v1/memories", { body: createBody(channel, input) }))
    return written.memory as RemoteMemory
}

/**
 * Abre espaço para uma memória nova no canal: com `limit` ativas ou mais, arquiva as menos recentes
 * (por `updated_at`) até sobrar uma vaga. Devolve as arquivadas (para a auditoria de quem chamou).
 */
export async function makeRoomInChannel(channel: string, companyId: string, limit: number, client: EngramindClient): Promise<RemoteMemory[]> {
    const active = await listChannelMemories([channel], companyId, { client })
    if (active.length < limit) return []
    const victims = [...active].sort((a, b) => a.updated_at.localeCompare(b.updated_at)).slice(0, active.length - limit + 1)
    for (const memory of victims) await archiveChannelMemory(memory.id, client)
    return victims
}

/** A chave já existe ativa no canal (o `upsert` vai editar, não criar)? */
export async function activeKeyExists(channel: string, key: string, client: EngramindClient): Promise<boolean> {
    const result = await client.call<{ memories: RemoteMemory[] }>("GET", "/v1/memories", { query: { channels: channel, key, limit: 1 } })
    return result.memories.some((memory) => memory.channel === channel && memory.status !== "archived")
}

export async function updateChannelMemory(id: string, input: { text: string; origin: MemoryOrigin }, client?: EngramindClient): Promise<RemoteMemory> {
    const api = client ?? (await agentClient())
    const written = await api.call<MemoryWrite>("PATCH", `/v1/memories/${encodeURIComponent(id)}`, { body: { text: input.text, origin: input.origin } })
    return written.memory as RemoteMemory
}

export async function archiveChannelMemory(id: string, client?: EngramindClient): Promise<void> {
    const api = client ?? (await agentClient())
    await api.memories.archive(id)
}

export async function restoreChannelMemory(id: string, client?: EngramindClient): Promise<void> {
    const api = client ?? (await agentClient())
    await api.call("POST", `/v1/memories/${encodeURIComponent(id)}/restore`, { body: {} })
}

export async function deleteChannelMemory(id: string, client?: EngramindClient): Promise<void> {
    const api = client ?? (await agentClient())
    await api.memories.delete(id)
}

// ── DTO ─────────────────────────────────────────────────────────────────────

const originOf = (memory: RemoteMemory): MemoryOrigin | null => memory.last_origin ?? memory.origin ?? null

/** Primeira frase (até 100 caracteres), como o título provisório do Engramind. */
export function provisionalTitle(text: string): string {
    const first = text.trim().split(/(?<=[.!?])\s|\n/)[0] ?? ""
    return first.length > 100 ? `${first.slice(0, 99)}…` : first
}

export function memoryResumo(memory: Pick<RemoteMemory, "title" | "text">): string {
    return memory.title?.trim() || provisionalTitle(memory.text)
}

export function toMemoryDto(memory: RemoteMemory, names: ReadonlyMap<string, string>, options: { withOrigin?: boolean } = {}): MemoryDto {
    const origin = originOf(memory)
    const byAgent = origin?.source === ORIGIN_AGENT.source || origin?.source === ORIGIN_ASSISTANT_SOURCE
    const byUser = origin?.source === ORIGIN_USER_SOURCE
    return {
        id: memory.id,
        texto: memory.text,
        resumo: memoryResumo(memory),
        ...(options.withOrigin ? { origem: byAgent ? ("agente" as const) : ("usuario" as const) } : {}),
        autor: byAgent ? (origin?.source === ORIGIN_ASSISTANT_SOURCE ? (origin.label ?? "Assistente") : ORIGIN_AGENT.label) : byUser && origin?.label ? (names.get(origin.label) ?? null) : null,
        criadaEm: new Date(memory.created_at).toISOString(),
        atualizadaEm: new Date(memory.updated_at).toISOString(),
    }
}

/** Nomes dos usuários que escreveram por último (origem `usuario`). */
export async function authorNames(memories: readonly RemoteMemory[]): Promise<Map<string, string>> {
    const ids = memories.map(originOf).filter((origin): origin is MemoryOrigin => origin?.source === ORIGIN_USER_SOURCE && Boolean(origin.label)).map((origin) => origin.label!)
    return ids.length ? userDisplayNames(ids) : new Map()
}
