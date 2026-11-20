/**
 * Cobertura do estoque de uma campanha (issue #116, seção 5.3) — módulo PURO.
 *
 * Hoje a tela mostra só o Disponível somado nas filiais da campanha: a Demanda prevista depende do
 * histórico de compras por produto, que o CRM ainda não tem (fica "Em desenvolvimento"). A regra
 * da demanda já fica aqui para quando o histórico chegar:
 * - Demanda prevista = total comprado do produto nos últimos 12 meses pelos clientes do público ×
 *   Meta de conversão; sem meta, todo o público (aviso "Sem meta de conversão: considerando todo o público.");
 * - Cobre (disponível ≥ demanda), Cobre parcialmente ({n}%) ou Não cobre (nada disponível).
 */

export type CoverageStatus = { situacao: "cobre" } | { situacao: "parcial"; percentual: number } | { situacao: "nao_cobre" } | { situacao: "sem_historico" }

export const NO_GOAL_WARNING = "Sem meta de conversão: considerando todo o público."
export const NO_HISTORY_LABEL = "Sem histórico para prever"

/** `metaPercentual` 0–100 ou `null` (sem meta de conversão). `totalComprado12m` `null` = sem histórico. */
export function forecastDemand(totalComprado12m: number | null, metaPercentual: number | null): number | null {
    if (totalComprado12m === null || totalComprado12m <= 0) return null
    return metaPercentual === null ? totalComprado12m : (totalComprado12m * metaPercentual) / 100
}

export function coverageStatus(disponivel: number, demanda: number | null): CoverageStatus {
    if (demanda === null) return { situacao: "sem_historico" }
    if (disponivel >= demanda) return { situacao: "cobre" }
    if (disponivel <= 0) return { situacao: "nao_cobre" }
    return { situacao: "parcial", percentual: Math.floor((disponivel / demanda) * 100) }
}

export function coverageLabel(status: CoverageStatus): string {
    switch (status.situacao) {
        case "cobre":
            return "Cobre"
        case "parcial":
            return `Cobre parcialmente (${status.percentual}%)`
        case "nao_cobre":
            return "Não cobre"
        case "sem_historico":
            return NO_HISTORY_LABEL
    }
}
