import axios, { type AxiosInstance } from "axios"
import { VIEW_AS_HEADER } from "@nandobfer/perfix"
import { getViewAsHeaderValue } from "@nandobfer/perfix/react"

/**
 * Cliente HTTP do navegador. `baseURL` é `/api`: chame os endpoints SEM prefixar `/api`
 * (`api.get('/acme/campaigns')`).
 */
const api: AxiosInstance = axios.create({
    baseURL: "/api",
    headers: {
        "Content-Type": "application/json",
    },
})

/** Evento disparado quando o servidor recusa a simulação ("visualizar como") desta aba. */
export const VIEW_AS_REJECTED_EVENT = "zaturno:view-as-rejected"
const VIEW_AS_REJECTION_CODES = new Set(["VIEW_AS_FORBIDDEN", "VIEW_AS_INVALID"])

// Toda requisição leva a simulação DESTA aba (ou `none`): outra aba simulando nunca vaza para cá.
api.interceptors.request.use((config) => {
    if (typeof window !== "undefined") config.headers.set(VIEW_AS_HEADER, getViewAsHeaderValue())
    return config
})

api.interceptors.response.use(undefined, (error: unknown) => {
    if (typeof window !== "undefined" && axios.isAxiosError(error)) {
        const data = error.response?.data as { code?: string; error?: string } | undefined
        if (data?.code && VIEW_AS_REJECTION_CODES.has(data.code)) {
            window.dispatchEvent(new CustomEvent(VIEW_AS_REJECTED_EVENT, { detail: { code: data.code, message: data.error ?? "" } }))
        }
    }
    return Promise.reject(error)
})

export default api
export { api }

/**
 * Extrai a mensagem pt-BR de erro de uma resposta `ApiResponse`. Só aceita texto: o 502/504 da própria Vercel vem
 * com `error: { code, message }`, e um objeto no toast derruba a tela (React #31).
 */
export function apiErrorMessage(error: unknown, fallback = "Não foi possível concluir a ação."): string {
    if (axios.isAxiosError(error)) {
        const data = error.response?.data as { error?: unknown } | undefined
        if (typeof data?.error === "string" && data.error) return data.error
    }
    return fallback
}

/** Código de erro (`code`) de uma resposta `ApiResponse`, quando houver. */
export function apiErrorCode(error: unknown): string | null {
    if (!axios.isAxiosError(error)) return null
    const data = error.response?.data as { code?: string } | undefined
    return data?.code ?? null
}

/** Detalhes (`details`) de uma resposta de erro `ApiResponse`, quando houver. */
export function apiErrorDetails<T>(error: unknown): T | null {
    if (!axios.isAxiosError(error)) return null
    const data = error.response?.data as { details?: T } | undefined
    return data?.details ?? null
}
