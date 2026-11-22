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

/** Nomes internos recusados (SSRF): localhost e subdomínios, mDNS, domínios internos e de metadados de nuvem. */
const PRIVATE_NAME = [/^localhost$/, /\.localhost$/, /\.local$/, /\.localdomain$/, /\.internal$/, /\.intranet$/, /\.lan$/, /\.home\.arpa$/]

function ipv4Octets(value: string): number[] | null {
    const parts = value.split(".")
    if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return null
    const octets = parts.map(Number)
    return octets.every((octet) => octet <= 255) ? octets : null
}

/** IPv4 fora da internet pública: própria máquina, redes privadas, CGNAT, link-local (metadados), reservados e multicast. */
function isPrivateIpv4([a, b, c]: number[]): boolean {
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true
    if (a === 100 && b! >= 64 && b! <= 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b! >= 16 && b! <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true
    if (a === 198 && (b === 18 || b === 19)) return true
    if (a === 198 && b === 51 && c === 100) return true
    if (a === 203 && b === 0 && c === 113) return true
    return false
}

/** IPv6 → 8 grupos de 16 bits (aceita `::` e o IPv4 no fim). `null` = não é IPv6. */
function ipv6Groups(value: string): number[] | null {
    let text = value.toLowerCase().split("%")[0]!
    if (!text.includes(":")) return null
    const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(text)
    if (v4) {
        const octets = ipv4Octets(v4[1]!)
        if (!octets) return null
        text = `${text.slice(0, -v4[1]!.length)}${((octets[0]! << 8) | octets[1]!).toString(16)}:${((octets[2]! << 8) | octets[3]!).toString(16)}`
    }
    const halves = text.split("::")
    if (halves.length > 2) return null
    const parse = (part: string) => (part ? part.split(":") : [])
    const head = parse(halves[0]!)
    const tail = halves.length === 2 ? parse(halves[1]!) : []
    const missing = 8 - head.length - tail.length
    if ((halves.length === 2 && missing < 1) || (halves.length === 1 && missing !== 0)) return null
    const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail]
    if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return null
    return groups.map((group) => parseInt(group, 16))
}

const embeddedIpv4 = (high: number, low: number) => [high >> 8, high & 255, low >> 8, low & 255]

function isPrivateIpv6(groups: number[]): boolean {
    const [g0, g1, g2, g3, g4, g5, g6, g7] = groups as [number, number, number, number, number, number, number, number]
    const zeroPrefix = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0
    // `::`, `::1`, IPv4 compatível (`::a.b.c.d`) e IPv4 mapeado (`::ffff:a.b.c.d`): vale o IPv4 de dentro (ou é interno).
    if (zeroPrefix && g5 === 0) return true
    if (zeroPrefix && g5 === 0xffff) return isPrivateIpv4(embeddedIpv4(g6, g7))
    // NAT64 (64:ff9b::/96) e 6to4 (2002::/16) carregam um IPv4.
    if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return isPrivateIpv4(embeddedIpv4(g6, g7))
    if (g0 === 0x2002) return isPrivateIpv4(embeddedIpv4(g1, g2))
    if ((g0 & 0xfe00) === 0xfc00) return true // ULA fc00::/7
    if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true // link-local e site-local
    if ((g0 & 0xff00) === 0xff00) return true // multicast
    if (g0 === 0x2001 && g1 === 0x0db8) return true // documentação
    return false
}

/** Endereço IP (v4 ou v6, com ou sem colchetes) fora da internet pública. Não é IP → `false`. */
export function isPrivateAddress(value: string): boolean {
    const address = value.replace(/^\[|\]$/g, "")
    const v4 = ipv4Octets(address)
    if (v4) return isPrivateIpv4(v4)
    const v6 = ipv6Groups(address)
    return v6 ? isPrivateIpv6(v6) : false
}

/** O host (nome ou IP literal) é interno? A resolução de nomes fica no servidor (`assertPublicMcpHost`). */
export function isPrivateHost(hostname: string): boolean {
    const host = hostname.toLowerCase().replace(/\.$/, "")
    if (!host) return true
    return isPrivateAddress(host) || PRIVATE_NAME.some((pattern) => pattern.test(host))
}

const isLocalDevHost = (host: string) => host === "localhost" || host === "127.0.0.1"

/** Endereço local aceito só em desenvolvimento (`http://localhost`), sem resolução de DNS. */
export function isAllowedLocalMcpUrl(raw: string, options: { allowLocal?: boolean } = {}): boolean {
    try {
        const url = new URL(raw)
        return Boolean(options.allowLocal) && isLocalDevHost(url.hostname) && (url.protocol === "http:" || url.protocol === "https:")
    } catch {
        return false
    }
}

/**
 * URL aceita: `https` público (em desenvolvimento, `http://localhost` também). `null` = válida; senão o motivo.
 * Confere o texto da URL; o servidor ainda resolve o nome e recusa se algum endereço for interno.
 */
export function mcpUrlProblem(raw: string, options: { allowLocal?: boolean } = {}): string | null {
    let url: URL
    try {
        url = new URL(raw)
    } catch {
        return "Informe uma URL válida"
    }
    if (url.username || url.password) return "Não coloque usuário e senha na URL: use um cabeçalho"
    if (isAllowedLocalMcpUrl(raw, options)) return null
    if (url.protocol !== "https:") return "Use um endereço https"
    if (isPrivateHost(url.hostname)) return "Endereços internos não são permitidos"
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
