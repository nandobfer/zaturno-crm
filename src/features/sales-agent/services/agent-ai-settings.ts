import { fallbackChoices, type SalesAgentFeatureSettings } from "@/features/ai/schemas"
import type { AiBrainSettings } from "../engine/ai-brain"
import type { DecisionPort } from "../engine/types"
import { createJevDecisionPort, jevSettingsOf } from "./jev-decision-service"

/**
 * Uso "Agente Vendedor" salvo → configuração do cérebro e porta do JEV. Único ponto usado pelo turno
 * real e pelo simulador: a lista de provedores/modelos de reserva (e a do JEV) chega aos dois.
 */
export function agentBrainSettings(settings: SalesAgentFeatureSettings, companyId: string | null, feature?: string): AiBrainSettings {
    return {
        provider: settings.provider!,
        model: settings.model!,
        variant: settings.variant,
        temperature: settings.temperature,
        maxOutputTokens: settings.maxOutputTokens,
        fallbacks: fallbackChoices(settings.fallbacks),
        timeoutSeconds: settings.timeoutSeconds,
        companyId,
        ...(feature ? { feature } : {}),
    }
}

export function agentJevPort(settings: SalesAgentFeatureSettings, companyId: string | null): DecisionPort | null {
    const jev = jevSettingsOf(settings)
    return jev ? createJevDecisionPort({ model: jev.model, fallbackModels: jev.fallbackModels, companyId }) : null
}
