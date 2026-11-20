import { generateAi } from "@/lib/ai/generate"
import { fallbackChoice } from "../schemas"
import { buildSummaryInstructions, fallbackSummary, normalizeText, parseFormattedMemory, truncateAtWord, type FormattedMemory } from "../summary"
import { availabilityOf, loadAiFeature } from "./settings"

/**
 * Uso "Resumo" (SOMENTE servidor): formata o texto livre de uma memória e gera o resumo de uma
 * linha mostrado nas listas. Nunca lança: sem IA (desligada, indisponível ou falha), salva o
 * texto como escrito e um resumo de reserva — e avisa quem chamou (`formatadaPorIa: false`).
 */
export async function formatMemory(texto: string, companyId?: string | null): Promise<FormattedMemory & { formatadaPorIa: boolean }> {
    const { settings } = await loadAiFeature("summary")
    const original = normalizeText(texto)
    const fallback = { texto: original, resumo: fallbackSummary(original, settings.maxLength), formatadaPorIa: false }
    const availability = await availabilityOf("summary", settings)
    if (!availability.available || !settings.provider || !settings.model) return fallback
    const result = await generateAi({
        provider: settings.provider,
        model: settings.model,
        variant: settings.variant,
        temperature: settings.temperature,
        maxOutputTokens: settings.maxOutputTokens,
        fallback: fallbackChoice(settings.fallback),
        instructions: buildSummaryInstructions(settings.instructions, settings.maxLength),
        prompt: `Memória:\n${original}`,
        timeoutMs: 30_000,
        maxRetries: 1,
        usage: { feature: "summary", companyId },
    })
    if (!result.ok) return fallback
    const parsed = parseFormattedMemory(result.text, settings.maxLength)
    return parsed ? { ...parsed, formatadaPorIa: true } : fallback
}

/**
 * Texto livre resumido em uma linha pelo Resumo (ex.: resumo da nota de passagem). Sem IA, corta
 * o texto no tamanho.
 */
export async function summarizeLine(texto: string, maxLength: number, companyId?: string | null): Promise<string> {
    const { settings } = await loadAiFeature("summary")
    const availability = await availabilityOf("summary", settings)
    if (!availability.available || !settings.provider || !settings.model) return truncateAtWord(texto, maxLength)
    const result = await generateAi({
        provider: settings.provider,
        model: settings.model,
        variant: settings.variant,
        fallback: fallbackChoice(settings.fallback),
        instructions: `${settings.instructions.trim()}\n\nResponda com UMA única linha, no máximo ${maxLength} caracteres, sem markdown.`,
        prompt: texto,
        timeoutMs: 20_000,
        usage: { feature: "summary", companyId },
    })
    return result.ok && result.text.trim() ? truncateAtWord(result.text.split("\n").find((line) => line.trim()) ?? "", maxLength) : truncateAtWord(texto, maxLength)
}
