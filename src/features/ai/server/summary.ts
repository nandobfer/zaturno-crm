import { generateAi } from "@/lib/ai/generate"
import { fallbackChoices } from "../schemas"
import { truncateAtWord } from "../summary"
import { availabilityOf, loadAiFeature } from "./settings"

/**
 * Uso "Resumo" (SOMENTE servidor). As memórias do Agente Vendedor não passam mais por ele (ZC-2: o título
 * vem do Redator do Engramind).
 *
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
        fallbacks: fallbackChoices(settings.fallbacks),
        instructions: `${settings.instructions.trim()}\n\nResponda com UMA única linha, no máximo ${maxLength} caracteres, sem markdown.`,
        prompt: texto,
        timeoutMs: 20_000,
        usage: { feature: "summary", companyId },
    })
    return result.ok && result.text.trim() ? truncateAtWord(result.text.split("\n").find((line) => line.trim()) ?? "", maxLength) : truncateAtWord(texto, maxLength)
}
