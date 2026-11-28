import { debugFetch as libDebugFetch, hasRuntime, integrationDebug as libIntegrationDebug, type IntegrationDebugger } from "@nandobfer/integracoes/server"
import { logger } from "@/lib/logger"
import type { IntegrationId } from "./catalog"

/**
 * Debug das integrações: o da central `@nandobfer/integracoes` (sempre ativo — console, `integration_logs` com TTL de
 * 48 h e o canal privado da integração). Fora do processo do app (scripts, testes sem a central), cai no Pino.
 */

export { chunkForPusher, drainIntegrationDebug, type IntegrationDebugger } from "@nandobfer/integracoes/server"

/** Debugger sem a central: as linhas vão só para o log do servidor. */
function loggerDebugger(id: string): IntegrationDebugger {
    // Linha de debug nunca derruba o fluxo que a escreve (ex.: um logger reduzido nos scripts).
    const log = (message: string, data?: unknown) => logger.debug?.({ integrationId: id, data }, `[${id}] ${message}`)
    return {
        info: log,
        step: log,
        request: log,
        response: log,
        success: log,
        warn: (message, data) => logger.warn?.({ integrationId: id, data }, `[${id}] ${message}`),
        error: (message, error, data) => logger.error?.({ integrationId: id, err: error, data }, `[${id}] ${message}`),
    }
}

export function integrationDebug(id: IntegrationId): IntegrationDebugger {
    // A central pode ser criada depois do módulo que pede o debugger: decide a cada linha.
    const pick = () => (hasRuntime() ? libIntegrationDebug(id) : loggerDebugger(id))
    return {
        info: (message, data) => pick().info(message, data),
        step: (message, data) => pick().step(message, data),
        request: (message, data) => pick().request(message, data),
        response: (message, data) => pick().response(message, data),
        success: (message, data) => pick().success(message, data),
        warn: (message, data) => pick().warn(message, data),
        error: (message, error, data) => pick().error(message, error, data),
    }
}

/** `fetch` instrumentado: loga requisição (método, URL, cabeçalhos mascarados) e resposta (status, duração). */
export const debugFetch: typeof libDebugFetch = (dbg, label, url, init, logged) => libDebugFetch(dbg, label, url, init, logged)

/**
 * `fetch` para as SDKs de IA: registra método, URL e cabeçalhos mascarados (com os ajustes de
 * `setHeaders`), NUNCA o corpo (prompts e respostas das conversas), e o status/duração da resposta.
 */
export function sdkDebugFetch(dbg: IntegrationDebugger, label: string, setHeaders?: (headers: Headers) => void): typeof fetch {
    return async (input, init) => {
        const headers = new Headers(init?.headers)
        setHeaders?.(headers)
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
        const startedAt = Date.now()
        dbg.request(`${label}: ${init?.method ?? "GET"} ${url}`, { headers: Object.fromEntries(headers.entries()), body: "(corpo omitido)" })
        try {
            const response = await fetch(url, { ...init, headers })
            dbg.response(`${label}: HTTP ${response.status} em ${Date.now() - startedAt} ms`, { status: response.status })
            return response
        } catch (error) {
            dbg.error(`${label}: falha de rede após ${Date.now() - startedAt} ms`, error, { url })
            throw error
        }
    }
}
