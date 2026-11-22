import type { ListToolsResult, MCPClient } from "@ai-sdk/mcp"
import { lookup } from "node:dns/promises"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import { AcaoAuditoria, recordAudit } from "@/lib/audit/record"
import { decryptSecret, encryptSecret, isSecretBoxConfigured, type EncryptedSecret } from "@/lib/crypto/secretBox"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import { AssistantMcpServer, type IAssistantMcpServer } from "@/lib/db/models/Assistant"
import { ASSISTANT_AUDIT_ENTITY, ASSISTANT_CATALOG_UPDATED_EVENT } from "../constants"
import {
    ASSISTANT_MCP_CONNECT_TIMEOUT_MS,
    ASSISTANT_MCP_MAX_SERVERS,
    isAllowedLocalMcpUrl,
    isPrivateAddress,
    mcpServerAllowedFor,
    mcpUrlProblem,
    type AssistantMcpServerDto,
    type AssistantMcpServerInput,
    type AssistantMcpToolInfo,
    type AssistantMcpTransport,
} from "../mcp"

/**
 * Servidores MCP externos do Agente Assistente (SOMENTE servidor; cópia de `server/mcp/*` do Agente Opex, sem
 * stdio). Cabeçalhos cifrados (`secretBox`): o valor nunca volta em resposta, log ou auditoria.
 */

const log = loggerFor({ module: "assistant", area: "mcp" })
const MAX_TOOL_PAGES = 10

const allowLocal = () => process.env.NODE_ENV !== "production"

export function describeMcpError(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error)
    return (message || "Falha desconhecida").slice(0, 300)
}

type Resolver = (hostname: string) => Promise<{ address: string }[]>
const defaultResolver: Resolver = (hostname) => lookup(hostname, { all: true, verbatim: true })

/**
 * Confere a URL do MCP externo contra SSRF: o texto (`mcpUrlProblem`) e, depois, TODOS os endereços que o nome
 * resolve — um nome público apontando para IP interno é recusado. Roda ao salvar e antes de cada conexão (testar e
 * turno). `null` = pode conectar; senão o motivo (pt-BR).
 */
export async function mcpHostProblem(raw: string, resolve: Resolver = defaultResolver): Promise<string | null> {
    const problem = mcpUrlProblem(raw, { allowLocal: allowLocal() })
    if (problem) return problem
    if (isAllowedLocalMcpUrl(raw, { allowLocal: allowLocal() })) return null
    const hostname = new URL(raw).hostname.replace(/^\[|\]$/g, "")
    let addresses: { address: string }[]
    try {
        addresses = await resolve(hostname)
    } catch {
        return "Não encontrei esse endereço"
    }
    if (addresses.length === 0) return "Não encontrei esse endereço"
    if (addresses.some((item) => isPrivateAddress(item.address))) return "Endereços internos não são permitidos"
    return null
}

export interface McpConnection {
    transport: AssistantMcpTransport
    url: string
    headers: Record<string, string>
}

export async function connectMcp(connection: McpConnection, signal?: AbortSignal): Promise<MCPClient> {
    const problem = await mcpHostProblem(connection.url)
    if (problem) throw new Error(problem)
    const { createMCPClient } = await import("@ai-sdk/mcp")
    const pending = createMCPClient({
        transport: { type: connection.transport, url: connection.url, headers: connection.headers },
        clientName: "zaturno-assistente",
        initializationOptions: { timeout: ASSISTANT_MCP_CONNECT_TIMEOUT_MS, ...(signal ? { signal } : {}) },
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Sem resposta em ${Math.round(ASSISTANT_MCP_CONNECT_TIMEOUT_MS / 1000)} s`)), ASSISTANT_MCP_CONNECT_TIMEOUT_MS)
    })
    try {
        return await Promise.race([pending, timeout])
    } catch (error) {
        void pending.then((client) => client.close()).catch(() => undefined)
        throw error
    } finally {
        clearTimeout(timer)
    }
}

export async function listMcpTools(client: MCPClient, signal?: AbortSignal): Promise<ListToolsResult> {
    let result = await client.listTools({ options: signal ? { signal } : {} })
    const tools = [...result.tools]
    for (let page = 1; result.nextCursor && page < MAX_TOOL_PAGES; page++) {
        result = await client.listTools({ params: { cursor: result.nextCursor }, options: signal ? { signal } : {} })
        tools.push(...result.tools)
    }
    return { ...result, tools, nextCursor: undefined }
}

export function toolInfosOf(definitions: ListToolsResult): AssistantMcpToolInfo[] {
    return definitions.tools.map((tool) => ({
        name: tool.name.slice(0, 200),
        title: (tool.title ?? tool.annotations?.title ?? tool.name).slice(0, 200),
        description: (tool.description ?? "").slice(0, 4000),
        annotations: {
            ...(typeof tool.annotations?.readOnlyHint === "boolean" ? { readOnlyHint: tool.annotations.readOnlyHint } : {}),
            ...(typeof tool.annotations?.destructiveHint === "boolean" ? { destructiveHint: tool.annotations.destructiveHint } : {}),
        },
    }))
}

const sealed = (value: string) => JSON.stringify(encryptSecret(value))
const opened = (value: string) => decryptSecret(JSON.parse(value) as EncryptedSecret)

export function headersOf(server: Pick<IAssistantMcpServer, "headers">): Record<string, string> {
    const out: Record<string, string> = {}
    for (const header of server.headers ?? []) {
        try {
            out[header.key] = opened(header.value)
        } catch {
            log.warn({ header: header.key }, "[assistant] cabeçalho de MCP ilegível (chave de criptografia trocada?)")
        }
    }
    return out
}

export function toMcpServerDto(server: IAssistantMcpServer): AssistantMcpServerDto {
    return {
        id: String(server._id),
        name: server.name,
        slug: server.slug,
        description: server.description,
        enabled: server.enabled,
        transport: server.transport,
        url: server.url,
        headers: (server.headers ?? []).map((header) => ({ key: header.key, configured: Boolean(header.value) })),
        confirmations: server.confirmations ?? {},
        roleIds: server.roleIds ?? [],
        tools: (server.tools ?? []).map((tool) => ({ name: tool.name, title: tool.title, description: tool.description, annotations: tool.annotations })),
        toolsSyncedAt: server.toolsSyncedAt ? new Date(server.toolsSyncedAt).toISOString() : null,
        lastError: server.lastError,
        lastCheckedAt: server.lastCheckedAt ? new Date(server.lastCheckedAt).toISOString() : null,
    }
}

const notFound = () => new DomainError(404, "Servidor MCP não encontrado", "NOT_FOUND")

/** Auditoria sem segredos: só as chaves dos cabeçalhos. */
const auditView = (server: Pick<IAssistantMcpServer, "name" | "slug" | "enabled" | "transport" | "url" | "headers" | "roleIds">) => ({
    nome: server.name,
    slug: server.slug,
    ligado: server.enabled,
    transporte: server.transport,
    url: server.url,
    cabecalhos: (server.headers ?? []).map((header) => header.key),
    perfis: server.roleIds ?? [],
})

async function publishCatalog(kind: string, id: string) {
    await publishToChannels([integrationChannel("ai")], ASSISTANT_CATALOG_UPDATED_EVENT, { kind, id })
}

export async function listMcpServers(): Promise<AssistantMcpServerDto[]> {
    await dbConnect()
    const rows = await AssistantMcpServer.find({}).sort({ name: 1 }).lean<IAssistantMcpServer[]>()
    return rows.map(toMcpServerDto)
}

function mergeHeaders(input: AssistantMcpServerInput["headers"], current: IAssistantMcpServer["headers"]): IAssistantMcpServer["headers"] {
    if (input.some((header) => header.value) && !isSecretBoxConfigured()) throw new DomainError(503, "Configure INTEGRATIONS_ENCRYPTION_KEY para guardar cabeçalhos de MCP", "SECRET_BOX_NOT_CONFIGURED")
    return input.map((header) => {
        if (header.value) return { key: header.key, value: sealed(header.value) }
        const kept = current.find((item) => item.key === header.key)
        return { key: header.key, value: kept?.value ?? "" }
    })
}

export async function saveMcpServer(id: string | null, input: AssistantMcpServerInput, actor: { userId: string; authId?: string }): Promise<AssistantMcpServerDto> {
    await dbConnect()
    const problem = await mcpHostProblem(input.url)
    if (problem) throw new DomainError(400, problem, "INVALID_INPUT", { url: problem })
    const before = id ? await AssistantMcpServer.findById(Types.ObjectId.isValid(id) ? id : null).lean<IAssistantMcpServer>() : null
    if (id && !before) throw notFound()
    if (!id && (await AssistantMcpServer.countDocuments({})) >= ASSISTANT_MCP_MAX_SERVERS) throw new DomainError(409, `Até ${ASSISTANT_MCP_MAX_SERVERS} servidores MCP`, "MCP_LIMIT")
    const clash = await AssistantMcpServer.findOne({ slug: input.slug, ...(id ? { _id: { $ne: new Types.ObjectId(id) } } : {}) }).select("_id").lean()
    if (clash) throw new DomainError(409, "Já existe um servidor com esse identificador", "MCP_SLUG_TAKEN", { slug: "Já existe um servidor com esse identificador" })
    const doc = {
        name: input.name,
        slug: input.slug,
        description: input.description,
        enabled: input.enabled,
        transport: input.transport,
        url: input.url,
        headers: mergeHeaders(input.headers, before?.headers ?? []),
        confirmations: input.confirmations,
        roleIds: input.roleIds,
    }
    const saved = before
        ? await AssistantMcpServer.findOneAndUpdate({ _id: before._id }, { $set: doc }, { new: true }).lean<IAssistantMcpServer>()
        : ((await AssistantMcpServer.create(doc)).toObject() as IAssistantMcpServer)
    if (!saved) throw notFound()
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: ASSISTANT_AUDIT_ENTITY,
        entidadeId: String(saved._id),
        acao: before ? AcaoAuditoria.ATUALIZAR : AcaoAuditoria.CRIAR,
        antes: before ? auditView(before) : undefined,
        depois: auditView(saved),
    })
    await publishCatalog("mcp", String(saved._id))
    return toMcpServerDto(saved)
}

export async function deleteMcpServer(id: string, actor: { userId: string; authId?: string }): Promise<void> {
    await dbConnect()
    const before = Types.ObjectId.isValid(id) ? await AssistantMcpServer.findById(id).lean<IAssistantMcpServer>() : null
    if (!before) throw notFound()
    await AssistantMcpServer.deleteOne({ _id: before._id })
    await recordAudit({ userId: actor.userId, authId: actor.authId, entidade: ASSISTANT_AUDIT_ENTITY, entidadeId: id, acao: AcaoAuditoria.EXCLUIR, antes: auditView(before) })
    await publishCatalog("mcp", id)
}

/** Conecta, lista as ferramentas e guarda o retrato (ou o erro). */
export async function refreshMcpServer(id: string): Promise<AssistantMcpServerDto> {
    await dbConnect()
    const server = Types.ObjectId.isValid(id) ? await AssistantMcpServer.findById(id).lean<IAssistantMcpServer>() : null
    if (!server) throw notFound()
    let client: MCPClient | null = null
    try {
        client = await connectMcp({ transport: server.transport, url: server.url, headers: headersOf(server) })
        const definitions = await listMcpTools(client)
        const tools = toolInfosOf(definitions)
        const now = new Date()
        const schemas = new Map(definitions.tools.map((tool) => [tool.name, tool.inputSchema as Record<string, unknown>]))
        const updated = await AssistantMcpServer.findOneAndUpdate(
            { _id: server._id },
            { $set: { tools: tools.map((tool) => ({ ...tool, inputSchema: schemas.get(tool.name) ?? {} })), toolsSyncedAt: now, lastError: null, lastCheckedAt: now } },
            { new: true },
        ).lean<IAssistantMcpServer>()
        await publishCatalog("mcp", id)
        return toMcpServerDto(updated ?? server)
    } catch (error) {
        const message = describeMcpError(error)
        const updated = await AssistantMcpServer.findOneAndUpdate({ _id: server._id }, { $set: { lastError: message, lastCheckedAt: new Date() } }, { new: true }).lean<IAssistantMcpServer>()
        return toMcpServerDto(updated ?? server)
    } finally {
        await client?.close().catch(() => undefined)
    }
}

/** Servidores que valem para a pessoa (ligados e com algum dos perfis dela). */
export async function mcpServersFor(roleIds: readonly string[]): Promise<IAssistantMcpServer[]> {
    await dbConnect()
    const rows = await AssistantMcpServer.find({ enabled: true, roleIds: { $in: [...roleIds] } }).lean<IAssistantMcpServer[]>()
    return rows.filter((server) => mcpServerAllowedFor(server, roleIds))
}
