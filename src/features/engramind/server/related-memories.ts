import { engramindCodeOf, type EngramindClient } from "@engramind/client/server"
import { dbConnect } from "@/lib/db"
import { agentOfChannel, parseAssistantChannel, parseMemoryChannel, type EngramindAgentKind } from "../constants"
import { agentClient, type RemoteMemory } from "./memories"
import { EngramindRelatedMemory } from "./models"
import { engramindLog, messageOf } from "./shared"

/**
 * Similares das memórias dos universos do CRM (ZC-36, SOMENTE servidor), no molde do Opex (OPE-164), sem processo
 * em segundo plano (produção na Vercel):
 * - fonte: o `similar` de `GET /v1/memories/{id}` com o token do agente dono do canal. Nunca `POST /v1/hints`, que
 *   conta consulta e último uso e dispara `memory.consumed`;
 * - cada pedido do universo calcula, na própria requisição, no máximo `RELATED_BUDGET` memórias que faltam
 *   (`RELATED_CONCURRENCY` ao mesmo tempo) e devolve `pending` — a tela pede de novo até completar;
 * - o webhook recalcula a memória criada ou editada e tira a removida do cache e das listas das outras;
 * - a resposta só traz memórias e alvos do escopo pedido.
 */

export const RELATED_BUDGET = 25
export const RELATED_CONCURRENCY = 4
/** Falha recente não é tentada de novo antes disso. */
export const RELATED_RETRY_MS = 10 * 60_000
const LIST_PAGE = 200
const MAX_PAGES = 20
const EVENT_IDS_LIMIT = 50

export interface RelatedMemoriesDto {
    related: Record<string, { id: string; score: number }[]>
    /** Ainda há memórias do escopo sem cálculo: a tela pede de novo. */
    pending: boolean
}

type MemoryDetail = Partial<Pick<RemoteMemory, "id" | "channel" | "version">> & { similar?: { id?: unknown; channel?: unknown; score?: unknown }[] }

async function mapLimit<T>(items: readonly T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
    let cursor = 0
    const worker = async () => {
        while (cursor < items.length) {
            const item = items[cursor]!
            cursor += 1
            await run(item)
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

/** Empresa do canal (para o índice da coleção): `null` no global e nos canais de pessoa. */
export function companyOfChannel(channel: string): string | null {
    const sales = parseMemoryChannel(channel)
    if (sales && sales.kind !== "global") return sales.companyId
    const assistant = parseAssistantChannel(channel)
    return assistant?.kind === "empresa" ? assistant.companyId : null
}

/** Similares de uma memória (só do mesmo canal; a própria fora). `null` = a memória não existe mais. */
export async function fetchRelated(id: string, client: EngramindClient): Promise<{ channel: string; version: number | null; related: { id: string; score: number }[] } | null> {
    let detail: MemoryDetail
    try {
        detail = await client.call<MemoryDetail>("GET", `/v1/memories/${encodeURIComponent(id)}`)
    } catch (error) {
        if (engramindCodeOf(error) === "MEMORY_NOT_FOUND") return null
        throw error
    }
    if (!detail || typeof detail.channel !== "string" || (detail.id !== undefined && detail.id !== id)) throw new Error("resposta inesperada do Engramind para a memória")
    const channel = detail.channel
    const seen = new Set<string>()
    const related: { id: string; score: number }[] = []
    for (const hit of detail.similar ?? []) {
        if (typeof hit.id !== "string" || hit.id === id || seen.has(hit.id)) continue
        if (typeof hit.score !== "number" || !Number.isFinite(hit.score)) continue
        if (typeof hit.channel === "string" && hit.channel !== channel) continue
        seen.add(hit.id)
        related.push({ id: hit.id, score: hit.score })
    }
    return { channel, version: typeof detail.version === "number" ? detail.version : null, related }
}

export async function removeRelatedMemory(id: string): Promise<void> {
    await dbConnect()
    await EngramindRelatedMemory.deleteOne({ _id: id })
    await EngramindRelatedMemory.updateMany({ "related.id": id }, { $pull: { related: { id } } })
}

/** Recalcula uma memória; erro do Engramind vira aviso e `failedAt` (nunca lança). */
export async function computeRelated(id: string, client: EngramindClient): Promise<"ok" | "gone" | "failed"> {
    try {
        const result = await fetchRelated(id, client)
        if (!result) {
            await removeRelatedMemory(id)
            return "gone"
        }
        // Canal fora das redes do CRM: não entra no cache.
        if (!agentOfChannel(result.channel)) return "gone"
        await dbConnect()
        const previous = await EngramindRelatedMemory.findById(id).select({ channel: 1 }).lean<{ channel?: string } | null>()
        await EngramindRelatedMemory.updateOne(
            { _id: id },
            { $set: { channel: result.channel, companyId: companyOfChannel(result.channel), related: result.related, memoryVersion: result.version, computedAt: new Date(), failedAt: null } },
            { upsert: true },
        )
        if (previous?.channel && previous.channel !== result.channel) await EngramindRelatedMemory.updateMany({ channel: previous.channel, "related.id": id }, { $pull: { related: { id } } })
        return "ok"
    } catch (error) {
        engramindLog.warn({ memoria: id, err: messageOf(error) }, "[engramind] similares da memória não calculadas; o universo desenha sem as arestas dela")
        await dbConnect()
        await EngramindRelatedMemory.updateOne({ _id: id }, { $set: { failedAt: new Date() }, $setOnInsert: { channel: "", companyId: null, related: [] } }, { upsert: true }).catch(() => undefined)
        return "failed"
    }
}

/** Ids das memórias ativas (e fixadas) dos canais, pelo token do agente. */
async function listMemoryIds(channels: readonly string[], client: EngramindClient): Promise<string[]> {
    const ids: string[] = []
    let cursor: string | null = null
    for (let page = 0; page < MAX_PAGES; page++) {
        const result: { memories?: Pick<RemoteMemory, "id" | "channel">[]; next_cursor?: string | null } = await client.call("GET", "/v1/memories", {
            query: { channels: channels.join(","), status: "active,permanent", limit: LIST_PAGE, ...(cursor ? { cursor } : {}) },
        })
        for (const memory of result.memories ?? []) if (channels.includes(memory.channel)) ids.push(memory.id)
        cursor = result.next_cursor ?? null
        if (!cursor) break
    }
    return ids
}

/**
 * Similares do escopo (canais já resolvidos e conferidos pelo servidor): calcula o que falta dentro do orçamento e
 * devolve só as memórias e os alvos dos canais do escopo.
 */
export async function scopeRelatedMemories(channels: readonly string[], client: EngramindClient): Promise<RelatedMemoriesDto> {
    if (channels.length === 0) return { related: {}, pending: false }
    const ids = await listMemoryIds(channels, client)
    await dbConnect()
    const docs = await EngramindRelatedMemory.find({ _id: { $in: ids } }).select({ computedAt: 1, failedAt: 1 }).lean<{ _id: string; computedAt: Date | null; failedAt: Date | null }[]>()
    const known = new Map(docs.map((doc) => [doc._id, doc]))
    const now = Date.now()
    const missing = ids.filter((id) => {
        const doc = known.get(id)
        if (!doc) return true
        if (doc.failedAt) return now - new Date(doc.failedAt).getTime() >= RELATED_RETRY_MS
        return !doc.computedAt
    })
    const batch = missing.slice(0, RELATED_BUDGET)
    await mapLimit(batch, RELATED_CONCURRENCY, async (id) => void (await computeRelated(id, client)))
    const inScope = new Set(ids)
    const rows = await EngramindRelatedMemory.find({ _id: { $in: ids }, channel: { $in: [...channels] } }).select({ related: 1 }).lean<{ _id: string; related: { id: string; score: number }[] }[]>()
    const related: RelatedMemoriesDto["related"] = {}
    for (const row of rows) {
        const hits = (row.related ?? []).filter((hit) => inScope.has(hit.id)).map((hit) => ({ id: hit.id, score: hit.score }))
        if (hits.length) related[row._id] = hits
    }
    return { related, pending: missing.length > batch.length }
}

/**
 * Webhook `memory.*` de um canal do CRM: criada ou editada → recalcula; removida → sai do cache e das listas das
 * outras. Nunca lança.
 */
export async function onRelatedMemoryEvent(event: { type: string; channel?: string | null; memory_ids?: unknown }, clientFor: (agent: EngramindAgentKind) => Promise<EngramindClient> = agentClient): Promise<boolean> {
    if (event.type !== "memory.created" && event.type !== "memory.updated" && event.type !== "memory.deleted") return false
    const agent = event.channel ? agentOfChannel(event.channel) : null
    const ids = (Array.isArray(event.memory_ids) ? event.memory_ids : []).filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, EVENT_IDS_LIMIT)
    if (!agent || !ids.length) return false
    try {
        if (event.type === "memory.deleted") for (const id of ids) await removeRelatedMemory(id)
        else {
            const client = await clientFor(agent)
            await mapLimit(ids, RELATED_CONCURRENCY, async (id) => void (await computeRelated(id, client)))
        }
        return true
    } catch (error) {
        engramindLog.warn({ err: messageOf(error) }, "[engramind] similares não atualizadas pelo webhook")
        return false
    }
}
