/**
 * Servidor MCP mínimo (módulo PURO, copiado do servidor MCP do Opex): JSON-RPC 2.0 do transporte "Streamable
 * HTTP" **sem estado** e com respostas JSON (sem SSE). Cobre o que os clientes MCP usam para ferramentas:
 * `initialize`, `notifications/*`, `ping`, `tools/list` e `tools/call`. A rota decide autenticação e escopo.
 */

export const MCP_SERVER_INFO = { name: "zaturno", version: "1.0.0" } as const
/** Versão usada quando o cliente não informa a dele. */
export const MCP_DEFAULT_PROTOCOL_VERSION = "2025-06-18"

export interface McpToolDescriptor {
    name: string
    title?: string
    description: string
    inputSchema: Record<string, unknown>
    annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }
}

export interface McpCallResult {
    content: { type: "text"; text: string }[]
    isError?: boolean
}

export interface McpHandlers {
    listTools: () => Promise<McpToolDescriptor[]> | McpToolDescriptor[]
    callTool: (name: string, args: Record<string, unknown>, meta: Record<string, unknown>) => Promise<McpCallResult>
}

type JsonRpcId = string | number | null

export interface JsonRpcResponse {
    jsonrpc: "2.0"
    id: JsonRpcId
    result?: unknown
    error?: { code: number; message: string }
}

const isObj = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)

export const JSON_RPC_ERRORS = { parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, internal: -32603 } as const
/** Erro JSON-RPC (fora da faixa reservada) da chamada sem token válido (HTTP 401). */
export const MCP_UNAUTHORIZED_CODE = -32001
/** Erro JSON-RPC do token revogado, expirado ou sem a permissão de uso (HTTP 403). */
export const MCP_FORBIDDEN_CODE = -32003

/** Recusas do servidor MCP do Zaturno. As de transporte voltam como erro JSON-RPC; as de ferramenta, com `isError`. */
export const MCP_REFUSALS = {
    invalidJson: "JSON inválido",
    unauthorized: "Token pessoal ausente ou inválido. Gere um em Meu perfil › Acesso por agentes (MCP) e envie como Authorization: Bearer ztn_…",
    revoked: "Este token foi revogado. Gere outro em Meu perfil › Acesso por agentes (MCP).",
    expired: "Este token expirou. Gere outro em Meu perfil › Acesso por agentes (MCP).",
    noPermission: "Seu perfil não tem mais a permissão de usar tokens de acesso de agentes (MCP). Fale com quem administra o Zaturno.",
    unknownTool: (name: string) => `Ferramenta desconhecida: ${name}`,
    readOnly: (name: string) => `TOKEN_SCOPE: ${name} altera dados e este token é somente leitura.`,
    domain: (name: string, domain: string) => `TOKEN_SCOPE: ${name} é do domínio "${domain}", que não está liberado neste token.`,
    rateLimited: (seconds: number) => `RATE_LIMITED: limite de chamadas por minuto deste token atingido. Tente de novo em ${seconds} s.`,
} as const

function failure(id: JsonRpcId, code: number, message: string): JsonRpcResponse {
    return { jsonrpc: "2.0", id, error: { code, message } }
}

/** Uma mensagem JSON-RPC → resposta (`null` para notificações, que não têm resposta). */
export async function handleMcpMessage(message: unknown, handlers: McpHandlers): Promise<JsonRpcResponse | null> {
    if (!isObj(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
        const id = isObj(message) && (typeof message.id === "string" || typeof message.id === "number") ? message.id : null
        return failure(id, JSON_RPC_ERRORS.invalidRequest, "Requisição JSON-RPC inválida")
    }
    const hasId = "id" in message && (typeof message.id === "string" || typeof message.id === "number")
    const id: JsonRpcId = hasId ? (message.id as string | number) : null
    if (!hasId) return null
    const params = isObj(message.params) ? message.params : {}
    switch (message.method) {
        case "initialize": {
            const requested = typeof params.protocolVersion === "string" && params.protocolVersion ? params.protocolVersion : MCP_DEFAULT_PROTOCOL_VERSION
            return { jsonrpc: "2.0", id, result: { protocolVersion: requested, capabilities: { tools: { listChanged: false } }, serverInfo: MCP_SERVER_INFO } }
        }
        case "ping":
            return { jsonrpc: "2.0", id, result: {} }
        case "tools/list":
            return { jsonrpc: "2.0", id, result: { tools: await handlers.listTools() } }
        case "tools/call": {
            if (typeof params.name !== "string" || !params.name) return failure(id, JSON_RPC_ERRORS.invalidParams, "Informe o nome da ferramenta")
            const args = isObj(params.arguments) ? params.arguments : {}
            const meta = isObj(params._meta) ? params._meta : {}
            try {
                return { jsonrpc: "2.0", id, result: await handlers.callTool(params.name, args, meta) }
            } catch (error) {
                return failure(id, JSON_RPC_ERRORS.internal, error instanceof Error ? error.message : String(error))
            }
        }
        default:
            return failure(id, JSON_RPC_ERRORS.methodNotFound, `Método não suportado: ${message.method}`)
    }
}

/** Corpo do POST (mensagem única ou lote) → respostas (vazio = só notificações → HTTP 202). */
export async function handleMcpBody(body: unknown, handlers: McpHandlers): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
    if (Array.isArray(body)) {
        const responses: JsonRpcResponse[] = []
        // Em sequência: as chamadas do lote compartilham o limite de uso e a auditoria do mesmo token.
        for (const item of body) {
            const response = await handleMcpMessage(item, handlers)
            if (response) responses.push(response)
        }
        return responses.length ? responses : null
    }
    return handleMcpMessage(body, handlers)
}

/** Resultado de ferramenta como texto (JSON indentado), com `isError` nas falhas. */
export function mcpTextResult(value: unknown, isError = false): McpCallResult {
    const text = typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? "null")
    return { content: [{ type: "text", text }], ...(isError ? { isError: true } : {}) }
}
