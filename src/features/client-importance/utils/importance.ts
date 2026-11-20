import { IMPORTANCE_LEVELS, type ImportanceLevel } from "../constants"
import type { ClientImportanceDto } from "../types"
import { formatMoney } from "@/features/clients/components/source-panels/panel-format"

const LEVELS = new Set<string>(IMPORTANCE_LEVELS)

/** Importância gravada no cliente → DTO (ainda sem cálculo = Sem compra, sem faturamento). */
export function importanceOf(stored: { nivel?: string | null; faturamento12m?: number | null } | null | undefined): ClientImportanceDto {
    const nivel = stored?.nivel && LEVELS.has(stored.nivel) ? (stored.nivel as ImportanceLevel) : "sem_compra"
    return { nivel, faturamento12m: stored?.faturamento12m ?? 0 }
}

/** Filtro do Mongo do filtro "Importância" (cliente ainda sem cálculo conta como Sem compra); `null` = sem filtro. */
export function importanceFilter(levels: readonly ImportanceLevel[] | undefined): Record<string, unknown> | null {
    const chosen = IMPORTANCE_LEVELS.filter((level) => levels?.includes(level))
    if (chosen.length === 0 || chosen.length === IMPORTANCE_LEVELS.length) return null
    return chosen.includes("sem_compra") ? { "importancia.nivel": { $in: [...chosen, null] } } : { "importancia.nivel": { $in: chosen } }
}

/** "R$ 12.345,67 em 12 meses" ou "Sem faturamento em 12 meses". */
export function revenueText(faturamento12m: number | null | undefined): string {
    return faturamento12m && faturamento12m > 0 ? `${formatMoney(faturamento12m)} em 12 meses` : "Sem faturamento em 12 meses"
}
