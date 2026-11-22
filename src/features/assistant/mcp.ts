import { z } from "zod"
import type { AssistantToolRisk } from "./tool-tree"

/**
 * Servidores MCP externos do Agente Assistente (ZC-20; módulo PURO, cópia do `mcp.ts` do Agente Opex). Só HTTP e
 * SSE (sem stdio: a produção roda na Vercel). Cadastrados pelo administrador; cada servidor lista os perfis que
 * podem usá-lo (vazio = ninguém), porque as ferramentas externas não passam pelas permissões do CRM.
 */

export const ASSISTANT_MCP_TRANSPORTS = ["http", "sse"] as const
export type AssistantMcpTransport = (typeof ASSISTANT_MCP_TRANSPORTS)[number]
export const ASSISTANT_MCP_PREFIX = "mcp_"
export const ASSISTANT_MCP_TOOL_NAME_MAX = 64
export const ASSISTANT_MCP_CONNECT_TIMEOUT_MS = 10_000
export const ASSISTANT_MCP_CALL_TIMEOUT_MS = 120_000
export const ASSISTANT_MCP_MAX_SERVERS = 20

const SLUG = /^[a-z0-9_]{2,24}$/

/** Hosts privados recusados (SSRF): localhost, redes internas, link-local e metadados de nuvem. */
const PRIVATE_HOST = [/^localhost$/i, /^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./, /^0\./, /^\[?::1\]?$/, /^\[?f[cd][0-9a-f]{2}:/i, /^\[?fe80:/i, /\.internal$/i, /\.local$/i]

/** URL aceita: `https` público (em desenvolvimento, `http://localhost` também). `null` = válida; senão o motivo. */
export function mcpUrlProblem(raw: string, options: { allowLocal?: boolean } = {}): string | null {
    let url: URL
    try {
        url = new URL(raw)
    } catch {
        return "Informe uma URL válida"
    }
    const host = url.hostname
    const isPrivate = PRIVATE_HOST.some((pattern) => pattern.test(host))
    if (options.allowLocal && (host === "localhost" || host === "127.0.0.1") && (url.protocol === "http:" || url.protocol === "https:")) return null
    if (url.protocol !== "https:") return "Use um endereço https"
    if (isPrivate) return "Endereços internos não são permitidos"
    if (url.username || url.password) return "Não coloque usuário e senha na URL: use um cabeçalho"
    return null
}

export const mcpHeaderInputSchema = z.object({
    key: z
        .string()
        .trim()
        .min(1, "Informe o nome do cabeçalho")
        .max(100)
        .regex(/^[A-Za-z0-9-]+$/, "Use só letras, números e hífen"),
    /** `null` = mantém o valor salvo. */
    value: z.string().max(4000).nullable(),
})

export const assistantMcpServerInputSchema = z.object({
    name: z.string().trim().min(1, "Informe o nome").max(60, "Até 60 caracteres"),
    slug: z.string().trim().regex(SLUG, "Use de 2 a 24 letras minúsculas, números ou _"),
    description: z.string().trim().max(300, "Até 300 caracteres"),
    enabled: z.boolean(),
    transport: z.enum(ASSISTANT_MCP_TRANSPORTS),
    url: z.string().trim().min(1, "Informe a URL").max(500),
    headers: z.array(mcpHeaderInputSchema).max(20),
    confirmations: z.record(z.string().max(200), z.boolean()),
    roleIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i, "Perfil inválido")).max(100),
})

export type AssistantMcpServerInput = z.infer<typeof assistantMcpServerInputSchema>

export interface AssistantMcpToolInfo {
    name: string
    title: string
    description: string
    annotations: { readOnlyHint?: boolean; destructiveHint?: boolean } | null
}

export interface AssistantMcpServerDto {
    id: string
    name: string
    slug: string
    description: string
    enabled: boolean
    transport: AssistantMcpTransport
    url: string
    /** Só a chave volta (o valor nunca sai do servidor). */
    headers: { key: string; configured: boolean }[]
    confirmations: Record<string, boolean>
    roleIds: string[]
    tools: AssistantMcpToolInfo[]
    toolsSyncedAt: string | null
    lastError: string | null
    lastCheckedAt: string | null
}

function shortHash(value: string): string {
    let hash = 0
    for (const char of value) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
    return hash.toString(36).slice(0, 6)
}

/** Nome da ferramenta no modelo: `mcp_<slug>_<ferramenta>`, até 64 caracteres. */
export function mcpToolName(slug: string, tool: string): string {
    const base = `${ASSISTANT_MCP_PREFIX}${slug}_${tool.replace(/[^a-zA-Z0-9_-]/g, "_")}`
    if (base.length <= ASSISTANT_MCP_TOOL_NAME_MAX) return base
    const suffix = `_${shortHash(tool)}`
    return `${base.slice(0, ASSISTANT_MCP_TOOL_NAME_MAX - suffix.length)}${suffix}`
}

/** Risco pela anotação do servidor: `readOnlyHint` = leitura; `destructiveHint: false` = altera; sem anotação = destrutiva. */
export function mcpToolRisk(annotations: AssistantMcpToolInfo["annotations"] | undefined): AssistantToolRisk {
    if (annotations?.readOnlyHint) return "read"
    if (annotations?.destructiveHint === false) return "write"
    return "destructive"
}

/** Padrão de "Pede confirmação": só as de leitura não pedem. */
export function mcpToolConfirms(tool: Pick<AssistantMcpToolInfo, "name" | "annotations">, confirmations: Readonly<Record<string, boolean>>): boolean {
    const override = confirmations[tool.name]
    return typeof override === "boolean" ? override : mcpToolRisk(tool.annotations) !== "read"
}

/** Esquema de entrada do servidor, sem `$schema`/`$id` e sempre objeto. */
export function cleanMcpInputSchema(schema: unknown): Record<string, unknown> {
    const strip = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(strip)
        if (!value || typeof value !== "object") return value
        const out: Record<string, unknown> = {}
        for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
            if (key === "$schema" || key === "$id") continue
            out[key] = strip(inner)
        }
        return out
    }
    const base = schema && typeof schema === "object" && !Array.isArray(schema) ? (strip(schema) as Record<string, unknown>) : {}
    return { ...base, type: "object", properties: base.properties && typeof base.properties === "object" ? base.properties : {} }
}

/** O servidor vale para a pessoa? Algum dos perfis dela está na lista (vazia = ninguém). */
export function mcpServerAllowedFor(server: { enabled: boolean; roleIds: readonly string[] }, roleIds: readonly string[]): boolean {
    if (!server.enabled || server.roleIds.length === 0) return false
    return roleIds.some((id) => server.roleIds.includes(id))
}
