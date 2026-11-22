import { NextRequest } from "next/server"
import { isCompanyPath, McpToolError, type RouteRequestParts, type RouteToolDef } from "../tools/define"

/**
 * Executa o handler de uma rota de `src/app/api/**` como se a requisição viesse do cliente — mas dentro do
 * contexto do token (`runWithTokenPrincipal`), então os wrappers `withCompanyRoute`/`withAuthRoute` montam o
 * contexto do dono do token e aplicam as mesmas regras da tela. Nada de rede: a chamada é direta.
 */

const INTERNAL_ORIGIN = "http://zaturno.internal"
const PARAM_PATTERN = /\[(\w+)\]/g

export interface RouteInvocation {
    status: number
    ok: boolean
    data?: unknown
    pagination?: unknown
    meta?: unknown
    error?: string
    code?: string
    details?: unknown
}

/** Nomes dos parâmetros do caminho (`/[slug]/leads/[id]/quotes/[quoteId]` → `slug`, `id`, `quoteId`). */
export function pathParamNames(path: string): string[] {
    return [...path.matchAll(PARAM_PATTERN)].map((match) => match[1]!)
}

/** Divisão padrão do input achatado: parâmetros do caminho pelo nome; o resto vai para a query ou para o corpo. */
export function defaultRequestParts(tool: Pick<RouteToolDef, "method" | "path">, input: Record<string, unknown>): RouteRequestParts {
    const names = pathParamNames(tool.path).filter((name) => name !== "slug")
    const params: Record<string, string> = {}
    const rest: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(input)) {
        // `empresa` é o slug só nas ferramentas de empresa; nas globais é campo comum (ex.: filtro da auditoria).
        if (key === "empresa" && isCompanyPath(tool.path)) continue
        if (names.includes(key)) params[key] = String(value)
        else if (value !== undefined) rest[key] = value
    }
    const readsQuery = tool.method === "GET" || tool.method === "DELETE"
    return readsQuery ? { params, query: rest } : { params, body: rest }
}

export function buildRouteUrl(path: string, params: Record<string, string>, query?: Record<string, unknown>): URL {
    const resolved = path.replace(PARAM_PATTERN, (_, name: string) => {
        const value = params[name]
        if (value === undefined || value === "") throw new McpToolError(`Parâmetro obrigatório ausente: ${name}`, "INVALID_INPUT", 400)
        return encodeURIComponent(value)
    })
    const url = new URL(`/api${resolved}`, INTERNAL_ORIGIN)
    for (const [key, value] of Object.entries(query ?? {})) {
        if (value === undefined || value === null || value === "") continue
        if (Array.isArray(value)) value.forEach((item) => url.searchParams.append(key, String(item)))
        else if (typeof value === "object") url.searchParams.set(key, JSON.stringify(value))
        else url.searchParams.set(key, String(value))
    }
    return url
}

export interface InvokeOptions {
    slug?: string
    headers?: Record<string, string>
}

export async function invokeRouteTool(tool: RouteToolDef, input: Record<string, unknown>, options: InvokeOptions = {}): Promise<RouteInvocation> {
    // `empresa` vira o `[slug]`: não vai para a query nem para o corpo das ferramentas de empresa.
    const { empresa: _empresa, ...rest } = input
    void _empresa
    const own = isCompanyPath(tool.path) ? rest : input
    const parts = tool.request ? tool.request(own) : defaultRequestParts(tool, own)
    const params: Record<string, string> = { ...(parts.params ?? {}) }
    if (isCompanyPath(tool.path)) {
        if (!options.slug) throw new McpToolError("Empresa não informada", "COMPANY_REQUIRED", 400)
        params.slug = options.slug
    }
    const url = buildRouteUrl(tool.path, params, parts.query)
    const routeModule = await tool.load()
    const handler = routeModule[tool.method]
    if (!handler) throw new McpToolError(`A ferramenta ${tool.name} está indisponível nesta versão.`, "TOOL_UNAVAILABLE", 500)
    const hasBody = tool.method !== "GET" && tool.method !== "DELETE" && parts.body !== undefined
    const req = new NextRequest(url, {
        method: tool.method,
        headers: { accept: "application/json", ...(hasBody ? { "content-type": "application/json" } : {}), ...(options.headers ?? {}) },
        ...(hasBody ? { body: JSON.stringify(parts.body) } : {}),
    })
    const response = await handler(req, { params: Promise.resolve(params) as Promise<never> })
    return readRouteResponse(response)
}

export async function readRouteResponse(response: Response): Promise<RouteInvocation> {
    const type = response.headers.get("content-type") ?? ""
    if (response.status === 204) return { status: 204, ok: true, data: null }
    if (!type.includes("application/json")) {
        return response.ok
            ? { status: response.status, ok: false, error: "Esta operação devolve um arquivo e não está disponível pelo MCP.", code: "BINARY_RESPONSE" }
            : { status: response.status, ok: false, error: `Falha (HTTP ${response.status})` }
    }
    const json = (await response.json().catch(() => null)) as Record<string, unknown> | null
    if (!json) return { status: response.status, ok: response.ok, data: null }
    if (response.ok && json.success !== false) {
        return {
            status: response.status,
            ok: true,
            data: "data" in json ? json.data : json,
            ...(json.pagination !== undefined ? { pagination: json.pagination } : {}),
            ...(json.meta !== undefined ? { meta: json.meta } : {}),
        }
    }
    return {
        status: response.status,
        ok: false,
        error: typeof json.error === "string" ? json.error : `Falha (HTTP ${response.status})`,
        ...(typeof json.code === "string" ? { code: json.code } : {}),
        ...(json.details !== undefined ? { details: json.details } : {}),
    }
}
