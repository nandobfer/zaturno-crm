/** Item descartado por um motor: posição no lote, código e motivo (resposta da API de entrada). */
export interface IgnoredItem {
    indice: number
    codigo: string | null
    motivo: string
}

/** Resultado de um motor (resposta da API de entrada e auditoria do lote). */
export interface EntityApplyResult {
    companyId: string
    recebidos: number
    criados: number
    atualizados: number
    ignorados: Record<string, number>
    detalhes: IgnoredItem[]
}

/** Detalhes guardados por execução (a contagem por motivo continua completa). */
const MAX_DETAILS = 200

export function ignoreTracker() {
    const ignorados: Record<string, number> = {}
    const detalhes: IgnoredItem[] = []
    return {
        ignorados,
        detalhes,
        ignore(motivo: string, indice: number, codigo: string | null = null) {
            ignorados[motivo] = (ignorados[motivo] ?? 0) + 1
            if (detalhes.length < MAX_DETAILS) detalhes.push({ indice, codigo, motivo })
        },
    }
}

/** Código do item para o detalhe, sem confiar no formato (item ainda não validado). */
export function itemCode(raw: unknown, field: string): string | null {
    const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>)[field] : null
    return typeof value === "string" || typeof value === "number" ? String(value) : null
}
