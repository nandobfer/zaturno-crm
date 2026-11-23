import { integrationDebug } from "@/lib/integrations/debug"
import { GatewayError } from "../errors"

/**
 * Cliente HTTP do AbacatePay (API v2). Único ponto com a URL, o envelope `{ data, success, error }`
 * e as mensagens de erro do provedor. O log de debug registra método, caminho e status — nunca a
 * chave, o corpo enviado (CNPJ, e-mail) nem a resposta.
 */

export const ABACATEPAY_BASE_URL = "https://api.abacatepay.com/v2"
const TIMEOUT_MS = 10_000

/** Permissão da chave exigida por rota (para citar a que falta em `Insufficient permissions`). */
export const ROUTE_PERMISSIONS: Readonly<Record<string, string>> = {
    "/stores/get": "STORE:READ",
    "/products/create": "PRODUCT:CREATE",
    "/products/list": "PRODUCT:READ",
    "/products/get": "PRODUCT:READ",
    "/products/delete": "PRODUCT:DELETE",
    "/customers/create": "CUSTOMER:CREATE",
    "/subscriptions/create": "SUBSCRIPTION:CREATE",
    "/subscriptions/change-plan": "SUBSCRIPTION:CREATE",
    "/subscriptions/get": "SUBSCRIPTION:READ",
    "/subscriptions/list": "SUBSCRIPTION:READ",
    "/subscriptions/checkouts/get": "SUBSCRIPTION:READ",
    "/subscriptions/cancel": "SUBSCRIPTION:DELETE",
    "/subscriptions/checkouts/delete": "SUBSCRIPTION:DELETE",
    "/customer-portal/create": "SUBSCRIPTION:CREATE",
    "/webhooks/create": "WEBHOOK:CREATE",
    "/webhooks/list": "WEBHOOK:READ",
    "/webhooks/delete": "WEBHOOK:DELETE",
}

/** As 11 permissões que a chave precisa ter (exibidas na tela da integração). */
export const REQUIRED_KEY_PERMISSIONS = [
    "STORE:READ",
    "PRODUCT:CREATE",
    "PRODUCT:READ",
    "PRODUCT:DELETE",
    "CUSTOMER:CREATE",
    "SUBSCRIPTION:CREATE",
    "SUBSCRIPTION:READ",
    "SUBSCRIPTION:DELETE",
    "WEBHOOK:CREATE",
    "WEBHOOK:READ",
    "WEBHOOK:DELETE",
] as const

interface Envelope<T> {
    data?: T
    success?: boolean
    error?: string | null
}

export interface AbacateRequest {
    method: "GET" | "POST"
    path: string
    query?: Record<string, string | number | undefined>
    body?: unknown
}

export type AbacateFetch = typeof fetch

/** Erro do provedor → código interno (mensagens da documentação "Chaves de API e permissões"). */
export function mapAbacateError(status: number, error: string | null | undefined, path: string): GatewayError {
    const text = (error ?? "").trim()
    const lower = text.toLowerCase()
    if (status === 401 || status === 403) {
        if (lower.includes("insufficient permissions")) {
            return new GatewayError("insufficient_permissions", { detalhe: text, rota: path, permissao: ROUTE_PERMISSIONS[path] ?? null })
        }
        if (lower.includes("expired")) return new GatewayError("expired_key", { detalhe: text, rota: path })
        if (lower.includes("version mismatch")) return new GatewayError("version_mismatch", { detalhe: text, rota: path })
        return new GatewayError("invalid_key", { detalhe: text || null, rota: path })
    }
    if (status === 429) return new GatewayError("rate_limited", { detalhe: text || null, rota: path })
    if (status >= 500) return new GatewayError("unavailable", { detalhe: text || null, rota: path })
    if (status === 404 || lower.includes("not found")) return new GatewayError("not_found", { detalhe: text || null, rota: path })
    return new GatewayError("rejected", { detalhe: text || `HTTP ${status}`, rota: path })
}

export function createAbacateClient(apiKey: string, fetcher: AbacateFetch = fetch) {
    const dbg = integrationDebug("pagamentos")

    return async function request<T>(req: AbacateRequest): Promise<T> {
        const url = new URL(`${ABACATEPAY_BASE_URL}${req.path}`)
        for (const [key, value] of Object.entries(req.query ?? {})) {
            if (value !== undefined && value !== "") url.searchParams.set(key, String(value))
        }
        const startedAt = Date.now()
        let res: Response
        try {
            res = await fetcher(url.toString(), {
                method: req.method,
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    Accept: "application/json",
                    ...(req.body === undefined ? {} : { "Content-Type": "application/json" }),
                },
                body: req.body === undefined ? undefined : JSON.stringify(req.body),
                cache: "no-store",
                signal: AbortSignal.timeout(TIMEOUT_MS),
            })
        } catch (error) {
            dbg.warn(`${req.method} ${req.path} → sem resposta em ${Date.now() - startedAt} ms`)
            throw new GatewayError("unavailable", { detalhe: error instanceof Error ? error.message : null, rota: req.path })
        }
        dbg.response(`${req.method} ${req.path} → ${res.status} em ${Date.now() - startedAt} ms`)
        const envelope = (await res.json().catch(() => ({}))) as Envelope<T>
        if (!res.ok || envelope.success === false || (envelope.error && envelope.data === undefined)) {
            throw mapAbacateError(res.ok ? 400 : res.status, envelope.error, req.path)
        }
        return envelope.data as T
    }
}

export type AbacateClient = ReturnType<typeof createAbacateClient>
