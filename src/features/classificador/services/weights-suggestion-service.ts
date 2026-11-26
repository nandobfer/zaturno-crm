import { Types } from "mongoose"
import { z } from "zod"
import { ClassificadorSettings } from "@/lib/db/models/ClassificadorSettings"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { CLASSIFICADOR_SIGNALS, SIGNAL_LABELS, type SignalWeights } from "../constants"
import { rawSignals, windowStart, type RawSignals } from "../engine/scoring"
import type { ClassificadorSuggestionDto } from "../types"
import { extractJson, generateText, readyFeature } from "./ai-call"
import { loadBaseData } from "./base-data"
import { loadCatalogFamilies, publishClassificadorEvent } from "./catalog"
import { assertCanConfigure } from "./settings-service"
import { loadClassificador } from "./settings-store"
import { CLASSIFICADOR_SETTINGS_EVENT } from "../constants"

/**
 * "Sugerir pesos e cortes": a IA recebe SÓ números agregados da base (distribuição dos sinais, sem
 * identificar cliente) e propõe os pesos e as notas mínimas das classes atuais, com justificativa
 * curta. A proposta fica guardada com o selo "Sugerido pela IA" até alguém salvar; nada muda na base.
 */

const QUANTILES = [0.1, 0.25, 0.5, 0.75, 0.9] as const

export function quantiles(values: readonly number[]): number[] {
    if (values.length === 0) return QUANTILES.map(() => 0)
    const sorted = [...values].sort((a, b) => a - b)
    return QUANTILES.map((q) => {
        const value = sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))]!
        return Math.round(value * 100) / 100
    })
}

/** Distribuição agregada da base (o que vai para a IA). Valor em faixas relativas, nunca em reais. */
export function aggregateDistribution(raws: readonly RawSignals[]) {
    const valor = raws.map((raw) => raw.valor)
    const median = quantiles(valor)[2] || 1
    return {
        clientesComCompra: raws.length,
        recenciaDias: quantiles(raws.map((raw) => raw.recenciaDias)),
        frequenciaCompras: quantiles(raws.map((raw) => raw.frequencia)),
        valorRelativoMediana: quantiles(valor.map((value) => value / median)),
        variedade: quantiles(raws.map((raw) => raw.variedade)),
        respostaCampanhas: quantiles(raws.map((raw) => raw.resposta)),
        percentis: QUANTILES.map((q) => `p${q * 100}`),
    }
}

const suggestionSchema = z.object({
    pesos: z.record(z.string(), z.coerce.number()),
    notasMinimas: z.array(z.coerce.number()),
    justificativa: z.string().trim().min(1).max(600),
})

/** Pesos inteiros que somam 100 (arredondamento pelo maior resto). */
export function normalizeWeights(raw: Record<string, number>): SignalWeights {
    const values = CLASSIFICADOR_SIGNALS.map((signal) => Math.max(0, Number(raw[signal]) || 0))
    const total = values.reduce((sum, value) => sum + value, 0) || 1
    const exact = values.map((value) => (value * 100) / total)
    const floors = exact.map(Math.floor)
    let rest = 100 - floors.reduce((sum, value) => sum + value, 0)
    const order = exact.map((value, index) => ({ index, frac: value - Math.floor(value) })).sort((a, b) => b.frac - a.frac)
    for (const item of order) {
        if (rest <= 0) break
        floors[item.index]! += 1
        rest -= 1
    }
    return Object.fromEntries(CLASSIFICADOR_SIGNALS.map((signal, index) => [signal, floors[index]!])) as SignalWeights
}

/** Notas mínimas válidas para N classes: inteiras, distintas, da maior para a menor, a última 0. */
export function normalizeCuts(raw: readonly number[], count: number): number[] | null {
    const cuts = raw.slice(0, count).map((value) => Math.round(Math.min(100, Math.max(0, Number(value) || 0))))
    if (cuts.length !== count) return null
    cuts.sort((a, b) => b - a)
    cuts[cuts.length - 1] = 0
    return new Set(cuts).size === cuts.length ? cuts : null
}

export async function suggestWeights(ctx: CompanyContext, now: Date = new Date()): Promise<ClassificadorSuggestionDto> {
    await assertCanConfigure(ctx)
    const ready = await readyFeature("classificador-weights")
    if (!ready) throw new DomainError(409, "A sugestão de pesos e cortes está indisponível. Ligue o uso em Integrações › Inteligência artificial › Agente Classificador.", "AI_UNAVAILABLE")
    const settings = await loadClassificador(ctx.companyId)
    const [base, catalog] = await Promise.all([loadBaseData(ctx.companyId, settings.janelaMeses, now), loadCatalogFamilies(ctx.companyId)])
    const since = windowStart(now, settings.janelaMeses)
    const inCatalog = (productId: string) => catalog.names.has(productId)
    const raws = base.clients.flatMap((client) => {
        const responses = base.responsesByClient.get(client.id)
        const raw = rawSignals(base.purchasesByClient.get(client.id) ?? [], { now, since, familyOf: catalog.familyOf, inCatalog, variedadeBase: settings.variedadeBase, responses })
        return raw ? [raw] : []
    })
    if (raws.length === 0) throw new DomainError(422, "Ainda não há compras na janela de análise para sugerir pesos e cortes.", "NO_PURCHASES")
    const prompt = JSON.stringify({
        tarefa: "Proponha os pesos dos sinais (somando 100) e as notas mínimas das classes, da maior para a menor (a última é 0).",
        sinais: CLASSIFICADOR_SIGNALS.map((signal) => ({ chave: signal, nome: SIGNAL_LABELS[signal] })),
        classes: settings.classes.map((item) => item.nome),
        janelaMeses: settings.janelaMeses,
        variedadeConta: settings.variedadeBase === "produtos" ? "produtos distintos do catálogo" : "famílias distintas",
        distribuicao: aggregateDistribution(raws),
        formatoResposta: { pesos: Object.fromEntries(CLASSIFICADOR_SIGNALS.map((signal) => [signal, 0])), notasMinimas: settings.classes.map(() => 0), justificativa: "texto curto" },
    })
    const text = await generateText("classificador-weights", ready, prompt, ctx.companyId)
    const parsed = text ? suggestionSchema.safeParse(extractJson(text)) : null
    const cuts = parsed?.success ? normalizeCuts(parsed.data.notasMinimas, settings.classes.length) : null
    if (!parsed?.success || !cuts) throw new DomainError(502, "A IA não devolveu uma sugestão válida. Tente de novo.", "AI_INVALID_SUGGESTION")
    const suggestion = { pesos: normalizeWeights(parsed.data.pesos), notasMinimas: cuts, justificativa: parsed.data.justificativa, em: new Date() }
    await ClassificadorSettings.updateOne({ companyId: new Types.ObjectId(ctx.companyId) }, { $set: { sugestaoIa: suggestion } })
    await publishClassificadorEvent(ctx.companyId, CLASSIFICADOR_SETTINGS_EVENT, {})
    return { ...suggestion, em: suggestion.em.toISOString() }
}
