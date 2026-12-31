import type { SendReason, SendWarning } from "./constants"

/** Motivos oficiais do processamento (Data Manager API, `ProcessingErrorReason`) → códigos fixos do CRM. */
const PROCESSING_REASONS: Record<string, SendReason> = {
    TOO_RECENT_CLICK: "clique_recente",
    DESTINATION_TOO_RECENTLY_CREATED: "acao_recente",
    INTERNAL_ERROR: "instabilidade",
    EXPIRED_CLICK: "clique_vencido",
    INVALID_GCLID: "clique_invalido",
    INVALID_GBRAID: "clique_invalido",
    INVALID_WBRAID: "clique_invalido",
    INVALID_CLICK: "clique_invalido",
    INVALID_AD_IDENTIFIERS: "clique_invalido",
    CLICK_NOT_FOUND: "clique_invalido",
    INVALID_OPERATING_ACCOUNT_FOR_CLICK: "clique_outra_conta",
    OPERATING_ACCOUNT_MISMATCH_FOR_AD_IDENTIFIER: "clique_outra_conta",
    CONVERSION_PRECEDES_CLICK: "antes_do_clique",
    EVENT_TOO_OLD: "evento_vencido",
    DUPLICATE_GCLID: "duplicada",
    DUPLICATE_TRANSACTION_ID: "duplicada",
    DENIED_CONSENT: "consentimento_recusado",
    NO_CONSENT: "consentimento_recusado",
    UNKNOWN_CONSENT: "consentimento_recusado",
    DESTINATION_ACCOUNT_ENHANCED_CONVERSIONS_TERMS_NOT_SIGNED: "termos_pendentes",
    ONE_PER_CLICK_CONVERSION_ACTION_NOT_PERMITTED_WITH_BRAID: "contagem_incompativel",
    EXTERNAL_ATTRIBUTION_DATA_MISSING: "destino_recusado",
}

export const processingReason = (code: string): SendReason => PROCESSING_REASONS[code.replace(/^PROCESSING_ERROR_(REASON_)?/, "")] ?? "dados_recusados"

export interface GoogleRejection {
    status: number
    /** `google.rpc.Status.status`. */
    codigo: string
    /** `ErrorInfo.reason`. */
    motivo: string
    /** Posições dos acontecimentos citados na recusa. */
    posicoes: number[]
    /** A recusa cita o destino. */
    destino: boolean
}

/** Lê o erro sem guardar o texto do Google, que pode repetir dados enviados. */
export function parseRejection(status: number, body: unknown): GoogleRejection {
    const error = ((body as { error?: unknown } | null)?.error ?? {}) as { status?: unknown; details?: unknown }
    const details = Array.isArray(error.details) ? (error.details as Array<Record<string, unknown>>) : []
    const fields = details.flatMap((detail) => (Array.isArray(detail.fieldViolations) ? (detail.fieldViolations as Array<{ field?: unknown }>) : [])).map((item) => String(item.field ?? ""))
    const positions = fields.flatMap((field) => {
        const match = /^events(?:\[|\.)(\d+)/.exec(field)
        return match ? [Number(match[1])] : []
    })
    return {
        status,
        codigo: typeof error.status === "string" ? error.status : "",
        motivo: String(details.find((detail) => typeof detail.reason === "string")?.reason ?? ""),
        posicoes: [...new Set(positions)],
        destino: fields.some((field) => field.startsWith("destinations")),
    }
}

export function rejectionReason({ status, codigo, motivo, destino }: GoogleRejection): SendReason {
    if (status === 429) return /DAY|DAILY/i.test(motivo) ? "limite_diario" : "limite_minuto"
    if (status === 503) return "instabilidade"
    if (status === 401 || status === 403 || codigo === "PERMISSION_DENIED") return "acesso_negado"
    if (/ENHANCED_CONVERSIONS|TERMS/.test(motivo)) return "termos_pendentes"
    if (destino || status === 404 || /DESTINATION|ACCOUNT|CONVERSION_ACTION/.test(motivo)) return "destino_recusado"
    return "dados_recusados"
}

export interface ItemResult {
    tipo: "processado" | "falha" | "incerto"
    motivo: SendReason | null
    avisos: SendWarning[]
}

interface CountEntry {
    reason?: string
    recordIndices?: number[]
}
export interface DestinationStatus {
    requestStatus?: string
    errorInfo?: { errorCounts?: CountEntry[] }
    warningInfo?: { warningCounts?: CountEntry[] }
}

/** `null` = ainda em processamento. Erro sem posição num lote parcial deixa o resultado dos demais incerto, nunca positivo. */
export function readStatus(status: DestinationStatus | undefined, positions: readonly number[]): Map<number, ItemResult> | null {
    if (!status?.requestStatus || !["SUCCESS", "FAILED", "PARTIAL_SUCCESS"].includes(status.requestStatus)) return null
    const errors = status.errorInfo?.errorCounts ?? []
    const warnings = status.warningInfo?.warningCounts ?? []
    const failed = new Map(errors.flatMap((entry) => (entry.recordIndices ?? []).map((index) => [index, processingReason(entry.reason ?? "")] as const)))
    const warned = new Set(warnings.flatMap((entry) => entry.recordIndices ?? []))
    const looseError = errors.find((entry) => !entry.recordIndices?.length)
    const looseWarning = warnings.some((entry) => !entry.recordIndices?.length)
    return new Map(
        positions.map((position): [number, ItemResult] => {
            const avisos: SendWarning[] = [...(warned.has(position) ? (["campo_ignorado"] as const) : []), ...(looseWarning ? (["aviso_do_lote"] as const) : [])]
            const reason = failed.get(position)
            // O Google já tinha este marco: ele está registrado.
            if (reason === "duplicada") return [position, { tipo: "processado", motivo: reason, avisos }]
            if (reason) return [position, { tipo: "falha", motivo: reason, avisos }]
            if (status.requestStatus === "SUCCESS") return [position, { tipo: "processado", motivo: null, avisos }]
            if (status.requestStatus === "FAILED") return [position, { tipo: "falha", motivo: looseError ? processingReason(looseError.reason ?? "") : "dados_recusados", avisos }]
            return [position, looseError || failed.size === 0 ? { tipo: "incerto", motivo: "sem_confirmacao", avisos } : { tipo: "processado", motivo: null, avisos }]
        }),
    )
}
