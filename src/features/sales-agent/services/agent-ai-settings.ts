import { fallbackChoice, type SalesAgentFeatureSettings } from "@/features/ai/schemas"
import type { AiBrainSettings } from "../engine/ai-brain"
import type { DecisionPort } from "../engine/types"
import { createJevDecisionPort, jevSettingsOf } from "./jev-decision-service"

/**
 * Uso "Agente Vendedor" salvo → configuração do cérebro e porta do JEV. Único ponto usado pelo turno
 * real e pelo simulador: o provedor/modelo de reserva (e o modelo de reserva do JEV) chega aos dois.
 */
export function agentBrainSettings(settings: SalesAgentFeatureSettings, companyId: string | null, feature?: string): AiBrainSettings {
    return {
        provider: settings.provider!,
        model: settings.model!,
        variant: settings.variant,
        temperature: settings.temperature,
        maxOutputTokens: settings.maxOutputTokens,
        fallback: fallbackChoice(settings.fallback),
        timeoutSeconds: settings.timeoutSeconds,
        companyId,
        ...(feature ? { feature } : {}),
    }
}

export function agentJevPort(settings: SalesAgentFeatureSettings, companyId: string | null): DecisionPort | null {
    const jev = jevSettingsOf(settings)
    return jev ? createJevDecisionPort({ model: jev.model, fallbackModel: jev.fallbackModel, companyId }) : null
}
