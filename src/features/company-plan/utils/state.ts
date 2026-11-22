import type { PlanDto } from "@/features/plans/types"
import type { CompanyPlanState } from "../types"

/** Lê `companies.plano` como gravado (ZC-12). Módulo PURO: sem estado legível (empresa anterior à ZC-12) = `null`. */
export function toCompanyPlanState(raw: unknown): CompanyPlanState | null {
    if (!raw || typeof raw !== "object") return null
    const value = raw as Record<string, unknown>
    if (!(value.desde instanceof Date) && typeof value.desde !== "string") return null
    const descontinuado = value.descontinuado as { plano?: unknown; ate?: unknown } | null | undefined
    return {
        escolhidoId: typeof value.escolhidoId === "string" ? value.escolhidoId : null,
        cobranca: value.cobranca === "anual" ? "anual" : "mensal",
        vigenteId: typeof value.vigenteId === "string" ? value.vigenteId : null,
        desde: new Date(value.desde as string | Date),
        descontinuado:
            descontinuado && descontinuado.plano && descontinuado.ate
                ? { plano: descontinuado.plano as PlanDto, ate: new Date(descontinuado.ate as string | Date) }
                : null,
    }
}
