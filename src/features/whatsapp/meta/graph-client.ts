import { getIntegrationConfig } from "@/lib/integrations/config"
import { META_GRAPH_API_VERSION_DEFAULT } from "@/lib/integrations/catalog"
import { integrationDebug } from "@/lib/integrations/debug"
import { logger } from "@/lib/logger"

/**
 * Cliente HTTP da Graph API da Meta (WhatsApp Cloud API) — SOMENTE servidor.
 *
 * - Versão da Graph lida da integração `meta` (`graphApiVersion`, padrão v23.0).
 * - Nunca lança: falha de rede, tempo limite ou HTTP de erro viram `{ ok: false, error }` com o
 *   `error` da Graph (`code`, `error_subcode`, `error_data.details`/`error_user_msg`).
 * - Tokens e segredos nunca vão para log/debug: o debug mostra método + caminho sem query.
 */

export const GRAPH_HOST = "https://graph.facebook.com"
const DEFAULT_TIMEOUT_MS = 20_000
/** Erros de rede em que a requisição não saiu (conexão recusada, DNS): repetir é seguro. */
const PRE_SEND_NETWORK_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"])
const VERSION_FORMAT = /^v\d+\.\d+$/

export interface GraphError {
    /** Status HTTP (0 = falha de rede ou tempo limite). */
    httpStatus: number
    code?: number
    subcode?: number
    type?: string
    message: string
    title?: string
    /** `error_data.details` ou `error_user_msg`: a causa real dos códigos genéricos. */
    details?: string
    network?: boolean
    /**
     * Falha de rede em que a requisição PODE ter chegado à Meta (tempo limite, conexão cortada no
     * meio). Não é o caso de conexão recusada ou nome que não resolve (nada saiu).
     */
    ambiguous?: boolean
}

export type GraphResult<T> = { ok: true; status: number; data: T } | { ok: false; error: GraphError }

export interface GraphRequestOptions {
    method?: "GET" | "POST" | "DELETE"
    /** Bearer da chamada (token do número). Ausente: chamada sem `Authorization` (ex.: `debug_token`, que leva o app token na query). */
    token?: string
    query?: Record<string, string | number | undefined>
    json?: unknown
    form?: FormData
    /** Corpo binário (upload resumível). */
    binary?: { data: ArrayBuffer | Uint8Array; headers: Record<string, string> }
    timeoutMs?: number
    /** Rótulo do debug (ex.: "Enviar mensagem"). */
    label?: string
    /** Chamado imediatamente antes do `fetch` (URL resolvida e corpo pronto): o instante em que a requisição sai. */
    onDispatch?: (at: Date) => void
}

const dbg = integrationDebug("meta")

/** Versão efetiva da Graph (formato `vNN.N`); configuração ausente ou inválida usa o padrão. */
export async function graphApiVersion(): Promise<string> {
    try {
        const { graphApiVersion: version } = await getIntegrationConfig("meta")
        const value = String(version ?? "").trim()
        return VERSION_FORMAT.test(value) ? value : META_GRAPH_API_VERSION_DEFAULT
    } catch {
        return META_GRAPH_API_VERSION_DEFAULT
    }
}

export async function graphBaseUrl(): Promise<string> {
    return `${GRAPH_HOST}/${await graphApiVersion()}`
}

interface RawGraphError {
    message?: string
    type?: string
    code?: number
    error_subcode?: number
    error_user_title?: string
    error_user_msg?: string
    error_data?: { details?: string } | string
}

/** Converte o corpo de erro da Graph (`{ error: {...} }`) em `GraphError`. */
export function parseGraphError(httpStatus: number, body: unknown): GraphError {
    const raw = (body && typeof body === "object" ? (body as { error?: RawGraphError }).error : undefined) ?? undefined
    if (!raw) return { httpStatus, message: `Meta respondeu HTTP ${httpStatus}` }
    const details = typeof raw.error_data === "string" ? raw.error_data : (raw.error_data?.details ?? raw.error_user_msg)
    return {
        httpStatus,
        message: raw.message ?? `Meta respondeu HTTP ${httpStatus}`,
        ...(typeof raw.code === "number" ? { code: raw.code } : {}),
        ...(typeof raw.error_subcode === "number" ? { subcode: raw.error_subcode } : {}),
        ...(raw.type ? { type: raw.type } : {}),
        ...(raw.error_user_title ? { title: raw.error_user_title } : {}),
        ...(details ? { details } : {}),
    }
}

function buildUrl(base: string, path: string, query?: GraphRequestOptions["query"]): string {
    const url = /^https?:\/\//.test(path) ? new URL(path) : new URL(`${base}/${path.replace(/^\/+/, "")}`)
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, String(value))
    return url.toString()
}

/** Caminho sem query (a query pode levar `access_token`/`input_token`). */
const loggablePath = (url: string) => {
    try {
        return new URL(url).pathname
    } catch {
        return url.split("?")[0] ?? ""
    }
}

/** Chamada à Graph. `path` relativo à versão (`{phone}/messages`) ou URL absoluta (paginação `paging.next`). */
export async function graphRequest<T = unknown>(path: string, options: GraphRequestOptions = {}): Promise<GraphResult<T>> {
    const method = options.method ?? (options.json !== undefined || options.form || options.binary ? "POST" : "GET")
    const url = buildUrl(await graphBaseUrl(), path, options.query)
    const label = options.label ?? "Graph"
    const headers: Record<string, string> = { Accept: "application/json" }
    if (options.token) headers.Authorization = `Bearer ${options.token}`
    let body: BodyInit | undefined
    if (options.json !== undefined) {
        headers["Content-Type"] = "application/json"
        body = JSON.stringify(options.json)
    } else if (options.form) {
        body = options.form
    } else if (options.binary) {
        Object.assign(headers, options.binary.headers)
        body = options.binary.data as BodyInit
    }
    const startedAt = Date.now()
    dbg.request(`${label}: ${method} ${loggablePath(url)}`)
    let response: Response
    try {
        options.onDispatch?.(new Date())
        response = await fetch(url, { method, headers, body, cache: "no-store", signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS) })
    } catch (error) {
        const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
        const causeCode = error instanceof Error ? String((error.cause as { code?: unknown } | undefined)?.code ?? "") : ""
        const neverSent = PRE_SEND_NETWORK_CODES.has(causeCode)
        const message = timeout ? "A Meta não respondeu a tempo" : "Falha de rede ao chamar a Meta"
        dbg.warn(`${label}: ${message} (${Date.now() - startedAt} ms)`)
        logger.warn({ label, path: loggablePath(url), timeout }, "[meta] Falha de rede na Graph API")
        return { ok: false, error: { httpStatus: 0, message, network: true, ambiguous: timeout || !neverSent } }
    }
    const text = await response.text().catch(() => "")
    let parsed: unknown = null
    if (text) {
        try {
            parsed = JSON.parse(text)
        } catch {
            parsed = null
        }
    }
    const ms = Date.now() - startedAt
    if (!response.ok) {
        const error = parseGraphError(response.status, parsed)
        dbg.warn(`${label}: HTTP ${response.status} em ${ms} ms`, { code: error.code, subcode: error.subcode, message: error.message, details: error.details })
        return { ok: false, error }
    }
    dbg.response(`${label}: HTTP ${response.status} em ${ms} ms`)
    return { ok: true, status: response.status, data: (parsed ?? {}) as T }
}

/** Download binário autenticado (mídia recebida: a URL temporária da Meta exige o Bearer do número). */
export async function graphDownload(url: string, token: string, maxBytes: number): Promise<{ ok: true; data: Buffer; mimeType: string | null } | { ok: false; error: GraphError }> {
    dbg.request(`Baixar mídia: GET ${loggablePath(url)}`)
    try {
        const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(60_000) })
        if (!response.ok) return { ok: false, error: { httpStatus: response.status, message: `Download da mídia recusado (HTTP ${response.status})` } }
        const declared = Number(response.headers.get("content-length") ?? 0)
        if (declared > maxBytes) return { ok: false, error: { httpStatus: response.status, message: "Mídia maior que o limite permitido" } }
        const data = Buffer.from(await response.arrayBuffer())
        if (data.byteLength > maxBytes) return { ok: false, error: { httpStatus: response.status, message: "Mídia maior que o limite permitido" } }
        return { ok: true, data, mimeType: response.headers.get("content-type") }
    } catch {
        return { ok: false, error: { httpStatus: 0, message: "Falha de rede ao baixar a mídia da Meta", network: true } }
    }
}
