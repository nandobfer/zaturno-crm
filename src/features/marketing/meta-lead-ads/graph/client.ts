import { graphBaseUrl, parseGraphError, type GraphError } from "@/features/whatsapp/meta/graph-client"
import { logger } from "@/lib/logger"
import { parseLosslessJson } from "../utils/lossless-json"

/**
 * Cliente da Graph para os formulários (ZC-96) — SOMENTE servidor. Separado do cliente do WhatsApp por dois motivos: os
 * ids longos precisam chegar exatos (`parseLosslessJson`) e o caminho da chamada leva o id do lead, que não pode ir ao
 * log. Só o rótulo, o status e os códigos são registrados. Nunca lança.
 */
const TIMEOUT_MS = 20_000

/** `acesso`: alguém precisa reconectar. `ausente`: a Meta não encontra ou não mostra o recurso. `temporaria`: repetir. */
export type LeadGraphFailure = "acesso" | "ausente" | "temporaria" | "recusada"
export type LeadGraphResult<T> = { ok: true; data: T } | { ok: false; falha: LeadGraphFailure }

const ACCESS_CODES = new Set([3, 10, 102, 190])
const TEMPORARY_CODES = new Set([1, 2, 4, 17, 32, 341, 368, 613])

export function classifyGraphFailure(error: GraphError): LeadGraphFailure {
    const { code, subcode, httpStatus } = error
    if (code !== undefined) {
        if (ACCESS_CODES.has(code) || (code >= 200 && code <= 299)) return "acesso"
        if (TEMPORARY_CODES.has(code) || (code >= 80_000 && code <= 80_014)) return "temporaria"
        if (code === 803 || (code === 100 && subcode === 33)) return "ausente"
    }
    if (httpStatus === 0 || httpStatus === 429 || httpStatus >= 500) return "temporaria"
    if (httpStatus === 401 || httpStatus === 403) return "acesso"
    return httpStatus === 404 ? "ausente" : "recusada"
}

interface LeadGraphOptions {
    label: string
    method?: "GET" | "POST" | "DELETE"
    token?: string
    query?: Record<string, string | number | undefined>
}

export async function leadGraph<T>(path: string, { label, method = "GET", token, query }: LeadGraphOptions): Promise<LeadGraphResult<T>> {
    const url = new URL(`${await graphBaseUrl()}/${path}`)
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, String(value))
    const failed = (error: GraphError): LeadGraphResult<T> => {
        const falha = classifyGraphFailure(error)
        logger.warn({ label, falha, httpStatus: error.httpStatus, code: error.code, subcode: error.subcode }, "[lead-ads] Chamada à Meta recusada")
        return { ok: false, falha }
    }
    try {
        const response = await fetch(url, { method, headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) })
        const text = await response.text()
        let body: unknown = null
        try {
            body = parseLosslessJson(text)
        } catch {
            if (response.ok) return failed({ httpStatus: 0, message: "Resposta ilegível" })
        }
        if (!response.ok) return failed(parseGraphError(response.status, body))
        return { ok: true, data: (body ?? {}) as T }
    } catch {
        return failed({ httpStatus: 0, message: "Falha de rede", network: true })
    }
}

const MAX_PAGES = 50

/** Percorre todas as páginas pelo cursor (a URL `next` da Meta leva o token e não é usada). */
export async function leadGraphList<T>(path: string, options: LeadGraphOptions): Promise<LeadGraphResult<T[]>> {
    const items: T[] = []
    let after: string | undefined
    for (let page = 0; page < MAX_PAGES; page++) {
        const result = await leadGraph<{ data?: T[]; paging?: { next?: string; cursors?: { after?: string } } }>(path, { ...options, query: { limit: 100, ...options.query, after } })
        if (!result.ok) return result
        const { data, paging } = result.data
        after = paging?.next ? paging.cursors?.after : undefined
        // Sem a coleção ou sem como seguir adiante, a leitura não foi comprovada: não vale como lista vazia.
        if (!Array.isArray(data) || (paging?.next && !after)) break
        items.push(...data)
        if (!after) return { ok: true, data: items }
    }
    logger.warn({ label: options.label }, "[lead-ads] A Meta devolveu uma lista incompleta")
    return { ok: false, falha: "temporaria" }
}
