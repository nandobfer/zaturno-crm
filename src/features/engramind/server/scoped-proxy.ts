import { randomUUID } from "node:crypto"
import { z } from "zod"
import type { ChannelLabel } from "@engramind/client/react"
import { engramindCodeOf, matchProxyRoute, type EngramindClient } from "@engramind/client/server"
import { DomainError } from "@/lib/auth/company-route"
import { recordAudit } from "@/lib/audit/record"
import type { AcaoAuditoria } from "@/lib/db/models/AuditLog"
import { loggerFor } from "@/lib/logger"
import { ENGRAMIND_APP, type EngramindAgentKind } from "../constants"
import { agentClient, channelLabel, createBody, userOrigin, type RemoteMemory } from "./memories"
import { engramindAppClient } from "./client"
import { withChannel } from "./channels"
import { notConfigured, toMemoryDomainError } from "./errors"
import { scopeRelatedMemories } from "./related-memories"

/**
 * Proxy dos universos de memórias do CRM (ZC-36, SOMENTE servidor). O `AgentUniverse` da lib fala o REST do
 * Engramind (sem o `/v1`); aqui cada pedido passa por uma LISTA FECHADA de operações, sempre dentro do escopo que o
 * servidor resolveu (empresa da URL, sessão, permissões e os canais do escopo):
 *
 * - estrutura montada pelo servidor: `agents` (só o agente do escopo), `subscriptions` (uma exata por canal do
 *   escopo, sem os `reaches` de outras empresas) e `channels` (os do escopo, com o nome legível);
 * - `memories`: `channels=` forçado com os canais do escopo; a resposta é filtrada de novo;
 * - `memories/{id}/...`: a memória é lida antes (inclusive arquivada) e o canal conferido — fora do escopo, 404;
 * - escrita: só com permissão (403), com os tetos de ativas por canal (409 `MEMORY_LIMIT`), origem `usuario`,
 *   auditoria, log e o aviso Pusher do escopo;
 * - `labels` e `related-memories`: rótulos legíveis e similares do escopo;
 * - qualquer outra operação (tokens, agentes, assinaturas, canais, dicas, busca, importação, contexto): 404.
 */

export interface AgentMemoryActor {
    userId: string
    authId?: string
}

export interface AgentMemoryScope {
    agent: EngramindAgentKind
    /** `zaturno/agente-…`. */
    agentSlug: string
    agentName: string
    /** Canais do universo (os únicos lidos e escritos). */
    channels: string[]
    /** Canais aceitos em "Nova memória" (vazio = sem criação). */
    createChannels: string[]
    canWrite: boolean
    /**
     * Canais que aceitam edição (ausente = todos os do universo). Ex.: no universo da empresa do Agente Garimpeiro, o
     * global aparece só como referência, em leitura (ZC-50).
     */
    writableChannels?: string[]
    /** Empresa do escopo (auditoria e log); `null` nos escopos globais e de pessoa. */
    companyId: string | null
    /** Teto de memórias ativas por canal. */
    limitOf: (channel: string) => number
    auditEntity: string
    /** Escopo gravado na auditoria (`global`, `empresa`, `contato`, `assistente-…`). */
    auditScope: string
    labels: ReadonlyMap<string, ChannelLabel>
    /** Aviso Pusher das telas do escopo depois de uma mutação. */
    notify: (channels: readonly string[]) => Promise<void>
    actor: AgentMemoryActor
}

export interface ScopedRequest {
    method: string
    /** Segmentos depois do escopo, já decodificados (`["memories", "m_1", "pin"]`). */
    segments: string[]
    query: Record<string, string>
    body: unknown
}

export const WRITE_FORBIDDEN_MESSAGE = "Você não tem permissão para alterar estas memórias."
const MEMORY_STATUSES = new Set(["active", "permanent", "archived"])
const MAX_PAGE = 200

const notFound = () => new DomainError(404, "Operação não encontrada", "ENGRAMIND_ROUTE_NOT_FOUND")
const memoryNotFound = () => new DomainError(404, "Memória não encontrada", "NOT_FOUND")
const forbidden = () => new DomainError(403, WRITE_FORBIDDEN_MESSAGE, "FORBIDDEN")
const limitReached = (limit: number) => new DomainError(409, `Limite de ${limit} memórias ativas atingido neste canal. Desative ou exclua uma antes.`, "MEMORY_LIMIT")

const createSchema = z.object({ channel: z.string().min(1), text: z.string().trim().min(1, "Escreva o texto da memória"), category: z.string().min(1).optional() })
const updateSchema = z.object({ text: z.string().trim().min(1).optional(), category: z.string().min(1).optional(), expected_version: z.number().int().optional() })
const moveSchema = z.object({ to: z.string().min(1) })
const revertSchema = z.object({ version: z.number().int().positive() })

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const parsed = schema.safeParse(body ?? {})
    if (!parsed.success) throw new DomainError(400, parsed.error.issues[0]?.message ?? "Dados inválidos", "VALIDATION_ERROR")
    return parsed.data
}

/** Erro do Engramind → mensagem pt-BR (conflito de versão com o código que a lib entende). */
export function toProxyError(error: unknown): DomainError {
    if (error instanceof DomainError) return error
    if (engramindCodeOf(error) === "MEMORY_VERSION_CONFLICT") return new DomainError(409, "A memória mudou enquanto você editava. Revise e salve de novo.", "MEMORY_VERSION_CONFLICT")
    return toMemoryDomainError(error)
}

const displayName = (label: ChannelLabel | undefined) => (label ? `${label.prefix ?? ""}${label.title}` : "Canal sem nome")

// ── Estrutura (montada pelo servidor) ───────────────────────────────────────

function agentsOf(scope: AgentMemoryScope) {
    const slug = scope.agentSlug.split("/")[1] ?? scope.agentSlug
    return { agents: [{ id: `crm-${scope.agent}`, slug, qualified_slug: scope.agentSlug, name: scope.agentName, description: null, app: { slug: ENGRAMIND_APP }, disabled_at: null }], next_cursor: null }
}

function subscriptionsOf(scope: AgentMemoryScope) {
    const slug = scope.agentSlug.split("/")[1] ?? scope.agentSlug
    return {
        subscriptions: scope.channels.map((channel, index) => ({
            id: `crm-${index}`,
            agent: { id: `crm-${scope.agent}`, slug, qualified_slug: scope.agentSlug },
            target: channel,
            is_prefix: false,
            mode: "inject",
            reaches: [channel],
        })),
        next_cursor: null,
    }
}

async function channelsOf(scope: AgentMemoryScope) {
    const client = await engramindAppClient()
    if (!client) throw notConfigured()
    const channels = await Promise.all(
        scope.channels.map(async (slug, index) => {
            const name = displayName(scope.labels.get(slug))
            try {
                const channel = await client.channels.get(slug)
                return { ...channel, name, description: null }
            } catch (error) {
                // Canal que ainda não existe (contato sem memórias): ativo, nasce na primeira gravação.
                if (engramindCodeOf(error) !== "CHANNEL_NOT_FOUND") throw error
                return { id: `crm-novo-${index}`, slug, name, description: null, priority: 0, version: 0, created_at: new Date(0).toISOString(), archived_at: null, created_by: ENGRAMIND_APP }
            }
        }),
    )
    return { channels, next_cursor: null }
}

// ── Memórias ────────────────────────────────────────────────────────────────

async function listMemories(scope: AgentMemoryScope, client: EngramindClient, query: Record<string, string>) {
    if (scope.channels.length === 0) return { memories: [], next_cursor: null }
    const statuses = (query.status ?? "active,permanent").split(",").filter((status) => MEMORY_STATUSES.has(status))
    const limit = Math.min(Math.max(Number(query.limit) || 100, 1), MAX_PAGE)
    const result = await client.call<{ memories?: RemoteMemory[]; next_cursor?: string | null }>("GET", "/v1/memories", {
        query: { channels: scope.channels.join(","), status: (statuses.length ? statuses : ["active", "permanent"]).join(","), limit, ...(query.cursor ? { cursor: query.cursor } : {}) },
    })
    return { memories: (result.memories ?? []).filter((memory) => scope.channels.includes(memory.channel)), next_cursor: result.next_cursor ?? null }
}

async function activeCount(channel: string, client: EngramindClient): Promise<number> {
    let total = 0
    let cursor: string | null = null
    for (let page = 0; page < 20; page++) {
        const result: { memories?: RemoteMemory[]; next_cursor?: string | null } = await client.call("GET", "/v1/memories", { query: { channels: channel, status: "active,permanent", limit: MAX_PAGE, ...(cursor ? { cursor } : {}) } })
        total += (result.memories ?? []).filter((memory) => memory.channel === channel).length
        cursor = result.next_cursor ?? null
        if (!cursor) break
    }
    return total
}

async function assertRoom(scope: AgentMemoryScope, channel: string, client: EngramindClient) {
    const limit = scope.limitOf(channel)
    if ((await activeCount(channel, client)) >= limit) throw limitReached(limit)
}

/** Memória pelo id, inclusive arquivada, só se estiver num canal do escopo (senão 404, como se não existisse). */
async function scopedMemory(scope: AgentMemoryScope, id: string, client: EngramindClient): Promise<RemoteMemory> {
    if (!/^m_[A-Za-z0-9_-]+$/.test(id)) throw memoryNotFound()
    try {
        const memory = await client.call<RemoteMemory>("GET", `/v1/memories/${encodeURIComponent(id)}`)
        if (!memory || !scope.channels.includes(memory.channel)) throw memoryNotFound()
        return memory
    } catch (error) {
        const code = engramindCodeOf(error)
        if (code === "MEMORY_NOT_FOUND" || code === "CHANNEL_NOT_SUBSCRIBED" || code === "FOREIGN_APP") throw memoryNotFound()
        throw error
    }
}

async function audit(scope: AgentMemoryScope, acao: AcaoAuditoria, entidadeId: string, data: { antes?: Record<string, unknown>; depois?: Record<string, unknown> }) {
    await recordAudit({ companyId: scope.companyId, userId: scope.actor.userId, authId: scope.actor.authId, entidade: scope.auditEntity, entidadeId, acao, ...data })
    loggerFor({ ...(scope.companyId ? { companyId: scope.companyId } : {}), userId: scope.actor.userId }).info({ escopo: scope.auditScope, acao, memoria: entidadeId }, "[engramind] Memória do agente alterada pelo universo")
}

const STATUS_OPS: Record<string, { acao: AcaoAuditoria; path: string; depois: Record<string, unknown> }> = {
    archive_memory: { acao: "ARQUIVAR", path: "archive", depois: { status: "archived" } },
    restore_memory: { acao: "RESTAURAR", path: "restore", depois: { status: "active" } },
    pin_memory: { acao: "ATUALIZAR", path: "pin", depois: { status: "permanent" } },
    unpin_memory: { acao: "ATUALIZAR", path: "unpin", depois: { status: "active" } },
    mark_verified: { acao: "ATUALIZAR", path: "verify", depois: { verificada: true } },
}

async function createMemory(scope: AgentMemoryScope, client: EngramindClient, rawBody: unknown) {
    const body = parse(createSchema, rawBody)
    if (!scope.createChannels.includes(body.channel)) throw forbidden()
    await assertRoom(scope, body.channel, client)
    const payload = { ...createBody(body.channel, { text: body.text, key: `mem-${randomUUID()}`, origin: userOrigin(scope.actor.userId) }), ...(body.category ? { category: body.category } : {}) }
    const written = await withChannel(body.channel, () => channelLabel(body.channel), () => client.call<{ memory: RemoteMemory }>("POST", "/v1/memories", { body: payload }))
    await audit(scope, "CRIAR", written.memory?.id ?? "?", { depois: { escopo: scope.auditScope, canal: body.channel, texto: body.text } })
    await scope.notify([body.channel])
    return written
}

async function memoryOperation(scope: AgentMemoryScope, client: EngramindClient, operation: string, id: string, rawBody: unknown) {
    const current = await scopedMemory(scope, id, client)
    const path = `/v1/memories/${encodeURIComponent(current.id)}`
    if (operation === "get_memory") return current
    if (operation === "memory_history") return client.call("GET", `${path}/history`)
    if (!scope.canWrite) throw forbidden()
    if (scope.writableChannels && !scope.writableChannels.includes(current.channel)) throw forbidden()
    if (operation === "update_memory") {
        const body = parse(updateSchema, rawBody)
        const result = await client.call<{ memory?: RemoteMemory }>("PATCH", path, { body: { ...body, origin: userOrigin(scope.actor.userId) } })
        await audit(scope, "ATUALIZAR", current.id, { antes: { texto: current.text, categoria: current.category }, depois: { texto: result.memory?.text ?? body.text ?? current.text, categoria: body.category ?? current.category } })
        await scope.notify([current.channel])
        return result
    }
    if (operation === "delete_memory") {
        const result = await client.call("DELETE", path)
        await audit(scope, "EXCLUIR", current.id, { antes: { escopo: scope.auditScope, canal: current.channel, texto: current.text } })
        await scope.notify([current.channel])
        return result
    }
    if (operation === "move_memory") {
        const { to } = parse(moveSchema, rawBody)
        if (!scope.channels.includes(to) || to === current.channel || (scope.writableChannels && !scope.writableChannels.includes(to))) throw forbidden()
        if (current.status !== "archived") await assertRoom(scope, to, client)
        const result = await client.call("POST", `${path}/move`, { body: { to } })
        await audit(scope, "MOVER", current.id, { antes: { canal: current.channel }, depois: { canal: to } })
        await scope.notify([current.channel, to])
        return result
    }
    if (operation === "revert_memory") {
        const { version } = parse(revertSchema, rawBody)
        const result = await client.call("POST", `${path}/revert`, { body: { version } })
        await audit(scope, "ATUALIZAR", current.id, { antes: { texto: current.text }, depois: { versao: version } })
        await scope.notify([current.channel])
        return result
    }
    const status = STATUS_OPS[operation]
    if (!status) throw notFound()
    if (operation === "restore_memory" && current.status === "archived") await assertRoom(scope, current.channel, client)
    const result = await client.call("POST", `${path}/${status.path}`, { body: {} })
    await audit(scope, status.acao, current.id, { antes: { status: current.status }, depois: status.depois })
    await scope.notify([current.channel])
    return result
}

/** Atende um pedido do universo dentro do escopo; erros viram `DomainError` pt-BR. */
export async function handleScopedEngramind(scope: AgentMemoryScope, request: ScopedRequest): Promise<unknown> {
    const method = request.method.toUpperCase()
    const [first, ...rest] = request.segments
    try {
        if (method === "GET" && first === "labels" && rest.length === 0) return Object.fromEntries(scope.labels)
        if (method === "GET" && first === "related-memories" && rest.length === 0) return scopeRelatedMemories(scope.channels, await agentClient(scope.agent))
        const match = matchProxyRoute(method, request.segments, "app")
        if (!match) throw notFound()
        const operation = match.route.operation
        switch (operation) {
            case "list_agents":
                return agentsOf(scope)
            case "list_subscriptions":
                return subscriptionsOf(scope)
            case "list_channels":
                return await channelsOf(scope)
            case "channel_stats": {
                if (!scope.channels.includes(match.params.channel ?? "")) throw notFound()
                return await (await agentClient(scope.agent)).call("GET", match.path)
            }
            case "get_consumer_settings":
            case "list_categories": {
                const client = await engramindAppClient()
                if (!client) throw notConfigured()
                return await client.call("GET", match.path)
            }
            case "list_memories":
                return await listMemories(scope, await agentClient(scope.agent), request.query)
            case "create_memory":
                if (!scope.canWrite) throw forbidden()
                return await createMemory(scope, await agentClient(scope.agent), request.body)
            case "get_memory":
            case "update_memory":
            case "delete_memory":
            case "memory_history":
            case "archive_memory":
            case "restore_memory":
            case "pin_memory":
            case "unpin_memory":
            case "move_memory":
            case "revert_memory":
            case "mark_verified":
                return await memoryOperation(scope, await agentClient(scope.agent), operation, match.params.memory ?? "", request.body)
            default:
                throw notFound()
        }
    } catch (error) {
        throw toProxyError(error)
    }
}

/** Segmentos de um caminho catch-all, decodificados. */
export function decodeSegments(path: readonly string[] | undefined): string[] {
    return (path ?? []).map((segment) => {
        try {
            return decodeURIComponent(segment)
        } catch {
            return segment
        }
    })
}

/** Corpo JSON opcional (GET/DELETE: vazio). */
export async function readJsonBody(req: Request): Promise<unknown> {
    if (req.method === "GET" || req.method === "DELETE") return {}
    const text = await req.text()
    if (!text.trim()) return {}
    try {
        return JSON.parse(text) as unknown
    } catch {
        throw new DomainError(400, "Corpo da requisição inválido", "INVALID_JSON")
    }
}
