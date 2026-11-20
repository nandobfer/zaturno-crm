import { usageRangeQuerySchema, type UsageRangeQuery } from "@/features/integrations/usage-range"

/** Aba "Consumo" da integração Storage S3 (módulo PURO, usado pela tela, pelas rotas e pelas agregações). */

export const storageUsageQuerySchema = usageRangeQuerySchema
export type StorageUsageQuery = UsageRangeQuery

/**
 * Métricas agregadas do período. Volumes `null` = nenhum registro do grupo informou o tamanho
 * (desconhecido não é zero; ex.: só downloads por URL assinada).
 */
export interface StorageUsageMetrics {
    /** Operações medidas (gravações + acessos). */
    requests: number
    failedRequests: number
    writes: number
    reads: number
    bytesWritten: number | null
    bytesRead: number | null
    /** Gravações / acessos sem volume informado (totais parciais). */
    missingWriteBytes: number
    missingReadBytes: number
}

export interface StorageUsageRow extends StorageUsageMetrics {
    /** Recurso (`resource`) ou id da empresa (`null` = sem empresa). */
    key: string | null
    label: string
}

export interface StorageUsageSummary {
    total: StorageUsageMetrics
    /** Do recurso com mais operações para o com menos. */
    resources: StorageUsageRow[]
    /** Da empresa com mais operações para a com menos. */
    companies: StorageUsageRow[]
}

/** Espaço ocupado agora (listagem do bucket), sem relação com o período. */
export interface StorageOccupancyMetrics {
    objects: number
    bytes: number
}

export interface StorageOccupancyRow extends StorageOccupancyMetrics {
    key: string | null
    label: string
}

export interface StorageOccupancySummary {
    total: StorageOccupancyMetrics
    resources: StorageOccupancyRow[]
    companies: StorageOccupancyRow[]
    /** A listagem parou no limite de objetos ou de tempo: os números são parciais. */
    parcial: boolean
    /** Instante ISO do cálculo. */
    calculadoEm: string
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const

/** Volume legível em pt-BR (base 1024): `1,5 MB`. */
export function formatBytes(value: number): string {
    let size = Math.max(0, value)
    let unit = 0
    while (size >= 1024 && unit < BYTE_UNITS.length - 1) {
        size /= 1024
        unit += 1
    }
    const digits = unit === 0 ? 0 : size < 10 ? 2 : 1
    return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(size)} ${BYTE_UNITS[unit]}`
}

/** Nome da empresa de um grupo: "Sem empresa" sem id, "Empresa removida" se não existir mais. */
export function storageCompanyLabel(id: string | null, names: ReadonlyMap<string, string>): string {
    return id === null ? "Sem empresa" : (names.get(id) ?? "Empresa removida")
}
