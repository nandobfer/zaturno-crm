import { DomainError } from "@/lib/auth/company-route"
import { SALES_AGENT_UNAVAILABLE, SALES_AGENT_UNAVAILABLE_MESSAGE } from "@/features/campaigns/constants"
import { loadSalesAgentSettings, salesAgentAiAvailability } from "./settings-service"

/**
 * O Agente Atendente pode atender agora na empresa (ZC-90): ligado e com o serviço de IA disponível. Mesma regra
 * de `agentEligibility` (`desligado` / `ia_indisponivel`), usada pela alocação "Agente Atendente" das campanhas.
 */
export interface SalesAgentAvailability {
    disponivel: boolean
    motivo: string | null
}

export async function salesAgentAvailableFor(companyId: string): Promise<SalesAgentAvailability> {
    const [settings, ia] = await Promise.all([loadSalesAgentSettings(companyId), salesAgentAiAvailability()])
    if (!settings.ativo) return { disponivel: false, motivo: "O Agente Atendente está desligado nesta empresa." }
    if (!ia.available) return { disponivel: false, motivo: "O serviço de IA do Agente Atendente está indisponível." }
    return { disponivel: true, motivo: null }
}

/** Recusa (422 `SALES_AGENT_UNAVAILABLE`) quando o agente não pode atender. */
export async function assertSalesAgentAvailable(companyId: string): Promise<void> {
    if (!(await salesAgentAvailableFor(companyId)).disponivel) throw new DomainError(422, SALES_AGENT_UNAVAILABLE_MESSAGE, SALES_AGENT_UNAVAILABLE)
}
