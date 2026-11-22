import pino from "pino"
import { currentViewAsMarker } from "@/lib/auth/view-as-store"
import { currentAuditOrigin } from "@/lib/auth/token-principal-store"

/** Logger estruturado do CRM. Nunca use `console.log` em código de produção. */
export const logger = pino({
    level: process.env.LOG_LEVEL || "info",
    base: {
        service: "crm",
    },
})

export interface LogBindings {
    companyId?: string
    userId?: string
    [key: string]: unknown
}

/**
 * Logger filho com `companyId`/`userId` — obrigatório em operações de empresa. Durante a
 * simulação ("visualizar como"), acrescenta o marcador `simulacao` (tipo, alvo e filial).
 */
export function loggerFor(bindings: LogBindings) {
    const clean = Object.fromEntries(Object.entries(bindings).filter(([, value]) => value !== undefined))
    const simulacao = currentViewAsMarker()
    const origem = currentAuditOrigin()
    const withSimulation = simulacao && clean.simulacao === undefined ? { ...clean, simulacao } : clean
    return logger.child(origem && withSimulation.origem === undefined ? { ...withSimulation, origem } : withSimulation)
}

export interface ApiErrorLogContext {
    route: string
    method: string
    error: unknown
    userId?: string
    companyId?: string
    requestId?: string
}

export const logApiError = (context: ApiErrorLogContext) => {
    const err = context.error instanceof Error ? context.error : new Error("Erro desconhecido")
    const errorDetails = context.error instanceof Error ? undefined : context.error

    logger.error(
        {
            err,
            route: context.route,
            method: context.method,
            userId: context.userId,
            companyId: context.companyId,
            requestId: context.requestId,
            errorDetails,
        },
        "API error",
    )
}
