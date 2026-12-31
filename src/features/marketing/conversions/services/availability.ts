import { loadMarketingSettings, marketingPlanAvailability } from "../../services/settings-service"
import type { Impediment } from "../constants"

export interface MarketingAvailability {
    impedimento: Extract<Impediment, "plano_indisponivel" | "marketing_desligado"> | null
    ativadoEm: Date | null
    finalidades: readonly string[]
}

/** O Marketing pode trabalhar para esta empresa agora? */
export async function marketingAvailability(companyId: string, now: Date): Promise<MarketingAvailability> {
    const [settings, plan] = await Promise.all([loadMarketingSettings(companyId), marketingPlanAvailability(companyId, now)])
    return { impedimento: !plan.available ? "plano_indisponivel" : !settings.ativo ? "marketing_desligado" : null, ativadoEm: settings.ativadoEm, finalidades: settings.finalidades }
}

/** Fato anterior à ativação do Marketing nunca é reconstruído. */
export const recognizes = (availability: MarketingAvailability, em: Date) => !availability.impedimento && Boolean(availability.ativadoEm && availability.ativadoEm.getTime() <= em.getTime())
