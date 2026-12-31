import { GRAPH_HOST } from "@/features/whatsapp/meta/graph-client"
import { META_ADS_API_VERSION, META_HTTP_TIMEOUT_MS } from "./constants"

/**
 * Cliente da API publicitária da Meta (ZC-100 e ZC-99), só servidor. Versão e credencial próprias, separadas do atendimento.
 * Nunca lança e nunca devolve nem registra o texto da Meta: só categorias.
 */

const MAX_PAGES = 10
/** A requisição não saiu: repetir é seguro. */
const NEVER_SENT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"])
const RATE_LIMIT_CODES = new Set([4, 17, 32, 341, 613, 80004])

export type MetaFailure = "credencial" | "permissao" | "limite" | "rede" | "ambiguo" | "recusado"
export type MetaResponse = { ok: true; data: Record<string, unknown> } | { ok: false; falha: MetaFailure; esperarMs: number | null; ativoInvalido?: true }

/** O id consultado não existe ou a credencial não o alcança (código 100, subcódigo 33; ou 803). */
function missingAsset(body: unknown): boolean {
    const error = body && typeof body === "object" ? (body as { error?: { code?: unknown; error_subcode?: unknown } | null }).error : null
    return error?.code === 803 || (error?.code === 100 && error.error_subcode === 33)
}

/** Sem resposta ou com erro interno da Meta, ela pode ter processado: `ambiguo`. */
export function classifyFailure(status: number, body: unknown): MetaFailure {
    const error = body && typeof body === "object" ? (body as { error?: { code?: unknown } }).error : undefined
    const code = typeof error?.code === "number" ? error.code : null
    if (status === 429 || (code !== null && RATE_LIMIT_CODES.has(code))) return "limite"
    if (status >= 500) return "ambiguo"
    if (code === 190 || code === 102 || status === 401) return "credencial"
    if (code === 3 || code === 10 || (code !== null && code >= 200 && code <= 299) || status === 403) return "permissao"
    return "recusado"
}

async function call(path: string, token: string, init: { method: "GET" | "POST"; body?: unknown; json?: string }): Promise<MetaResponse> {
    let response: Response
    try {
        response = await fetch(`${GRAPH_HOST}/${META_ADS_API_VERSION}/${path}`, {
            method: init.method,
            headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...(init.body === undefined && init.json === undefined ? {} : { "Content-Type": "application/json" }) },
            body: init.json ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
            cache: "no-store",
            signal: AbortSignal.timeout(META_HTTP_TIMEOUT_MS),
        })
    } catch (error) {
        const cause = error instanceof Error ? String((error.cause as { code?: unknown } | undefined)?.code ?? "") : ""
        return { ok: false, falha: NEVER_SENT.has(cause) ? "rede" : "ambiguo", esperarMs: null }
    }
    const body: unknown = await response.json().catch(() => null)
    if (response.ok) return { ok: true, data: body && typeof body === "object" ? (body as Record<string, unknown>) : {} }
    const retryAfter = Number(response.headers.get("retry-after"))
    return { ok: false, falha: classifyFailure(response.status, body), esperarMs: retryAfter > 0 ? retryAfter * 1000 : null, ...(missingAsset(body) ? { ativoInvalido: true as const } : {}) }
}

/** O lead_id decimal do CRM não passa por Number. */
export const sendSerializedMetaEvent = (datasetId: string, token: string, json: string) => call(`${datasetId}/events`, token, { method: "POST", json })

export const metaGet = (path: string, token: string) => call(path, token, { method: "GET" })

/** Resposta 2xx fora do formato esperado: não prova nada, nem a presença nem a ausência. */
export const INVALID_RESPONSE: Extract<MetaResponse, { ok: false }> = { ok: false, falha: "ambiguo", esperarMs: null }

/** Ids de uma lista da Graph; `null` = não é uma lista válida. */
export function listIds(data: Record<string, unknown>): string[] | null {
    if (!Array.isArray(data.data)) return null
    const ids = (data.data as Array<{ id?: unknown } | null>).map((item) => item?.id)
    return ids.every((id) => (typeof id === "string" && id !== "") || typeof id === "number") ? ids.map(String) : null
}

/** Procura um id numa lista paginada da Graph. Só uma busca válida e concluída comprova a ausência. */
export async function metaListHas(path: string, token: string, id: string): Promise<{ ok: true; found: boolean } | Extract<MetaResponse, { ok: false }>> {
    let after: string | null = null
    const seen = new Set<string>()
    let total: number | null = null
    for (let page = 0; page < MAX_PAGES; page += 1) {
        const response = await metaGet(`${path}?fields=id&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`, token)
        if (!response.ok) return response
        const ids = listIds(response.data)
        if (!ids) return INVALID_RESPONSE
        if (ids.includes(id)) return { ok: true, found: true }
        for (const item of ids) seen.add(item)
        // O total pode vir só numa das páginas; dois totais diferentes também não provam nada.
        const announced = (response.data.summary as { total_count?: unknown } | null | undefined)?.total_count
        if (announced !== undefined && announced !== null) {
            if (typeof announced !== "number" || (total !== null && total !== announced)) return INVALID_RESPONSE
            total = announced
        }
        const paging = response.data.paging as { next?: unknown; cursors?: { after?: unknown } } | null | undefined
        if (!paging?.next) return total !== null && total !== seen.size ? INVALID_RESPONSE : { ok: true, found: false }
        const next = paging.cursors?.after
        if (typeof next !== "string" || !next || next === after) return INVALID_RESPONSE
        after = next
    }
    return INVALID_RESPONSE
}

export const sendMetaEvent = (datasetId: string, token: string, event: object, testCode?: string) =>
    call(`${datasetId}/events`, token, { method: "POST", body: { data: [event], ...(testCode ? { test_event_code: testCode } : {}) } })
