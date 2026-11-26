import { generateAi } from "@/lib/ai/generate"
import { loadAiFeature, availabilityOf } from "@/features/ai/server/settings"
import type { ClassificadorAiFeatureId } from "@/features/ai/constants"
import type { AiProviderId } from "@/lib/ai/providers"
import type { AiModelChoice } from "@/lib/ai/fallback"
import { fallbackChoices } from "@/features/ai/schemas"

/**
 * Chamada aos subagentes de texto do Classificador (SOMENTE servidor): usa o provedor e o modelo do uso
 * em Integrações › Inteligência artificial › Agente Classificador. Indisponível ou falha → `null`.
 */

export interface AiFeatureReady {
    provider: AiProviderId
    model: string
    variant: string | null
    temperature: number | null
    maxOutputTokens: number | null
    instructions: string
    /** Provedores/modelos de reserva do uso, na ordem das tentativas (vazia = sem fallback). */
    fallbacks: AiModelChoice[]
}

export async function readyFeature(feature: ClassificadorAiFeatureId): Promise<AiFeatureReady | null> {
    const { settings } = await loadAiFeature(feature)
    const availability = await availabilityOf(feature, settings)
    if (!availability.available || !settings.provider || !settings.model) return null
    return { provider: settings.provider, model: settings.model, variant: settings.variant, temperature: settings.temperature, maxOutputTokens: settings.maxOutputTokens, instructions: settings.instructions, fallbacks: fallbackChoices(settings.fallbacks) }
}

export async function generateText(feature: ClassificadorAiFeatureId, ready: AiFeatureReady, prompt: string, companyId: string, timeoutMs = 30_000): Promise<string | null> {
    const result = await generateAi({ ...ready, prompt, timeoutMs, usage: { feature, companyId } })
    return result.ok ? result.text.trim() : null
}

/** Primeiro objeto ou lista JSON do texto (o modelo às vezes cerca a resposta com ```json). */
export function extractJson(text: string): unknown {
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
    const body = (fenced?.[1] ?? text).trim()
    const start = body.search(/[[{]/)
    if (start < 0) return null
    const open = body[start]!
    const close = open === "{" ? "}" : "]"
    const end = body.lastIndexOf(close)
    if (end <= start) return null
    try {
        return JSON.parse(body.slice(start, end + 1))
    } catch {
        return null
    }
}
