import type { PlanUsageItemDto } from "@/features/company-plan/types"

/**
 * Texto do contador de instâncias do WhatsApp Web (ZC-47): "N de M instâncias" com limite no plano; sem limite (plano
 * sem a feature ou ilimitado), só o total. Mesma contagem da guarda de criação e reativação. Módulo PURO.
 */
export function instanceUsageText(item: Pick<PlanUsageItemDto, "usado" | "limite">): string {
    if (item.limite === 0) return "Instâncias de WhatsApp Web indisponíveis no seu plano"
    if (item.limite === null) return item.usado === 1 ? "1 instância ativa" : `${item.usado} instâncias ativas`
    return `${item.usado} de ${item.limite} ${item.limite === 1 ? "instância" : "instâncias"}`
}

/** No teto do plano (ou acima dele): criar e reativar são recusados pelo servidor (409 `PLAN_LIMIT_REACHED`). */
export const instanceLimitReached = (item: Pick<PlanUsageItemDto, "usado" | "limite">) => item.limite !== null && item.usado >= item.limite
