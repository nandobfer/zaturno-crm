import type { RepurchaseStatus, SignalWeights, VarietyBase } from "../constants"
import { classFor, rawSignals, repurchaseFor, signalScores, sortClasses, weightedScore, windowStart, type CampaignResponses, type ClassRule, type PurchaseRow, type SignalScores } from "./scoring"

/**
 * Classificação de TODA a base de uma empresa (PURO): a mesma função grava a classificação e calcula a
 * prévia antes de salvar. As notas por sinal dependem da posição entre os clientes com compra na janela.
 */

export interface BaseClient {
    id: string
    ultimaCompraEm: Date | null
    frequencia12m: number | null
    frequencia24m: number | null
}

export interface BaseConfig {
    janelaMeses: number
    pesos: SignalWeights
    /** O que a Variedade conta (padrão: famílias). */
    variedadeBase?: VarietyBase
    classes: readonly ClassRule[]
    recompra: { periodoMeses: 12 | 24; tolerancia: number }
}

export interface ClientClassification {
    nota: number | null
    sinais: SignalScores | null
    classeId: string | null
    /** Nota mínima da classe (ordem das listas); `-1` = "Sem classe". */
    classeNotaMin: number
    recompra: RepurchaseStatus
    proximaCompraEm: Date | null
}

export interface ClassifyInput {
    clients: readonly BaseClient[]
    purchasesByClient: ReadonlyMap<string, readonly PurchaseRow[]>
    responsesByClient?: ReadonlyMap<string, CampaignResponses>
    familyOf: (productId: string) => string | null
    /** Produto do catálogo (Variedade por produtos); sem ele, vale "tem família". */
    inCatalog?: (productId: string) => boolean
    config: BaseConfig
    now: Date
}

export function classifyBase(input: ClassifyInput): Map<string, ClientClassification> {
    const { clients, config, now } = input
    const since = windowStart(now, config.janelaMeses)
    const variedadeBase = config.variedadeBase ?? "familias"
    const scored: Array<{ id: string; raw: NonNullable<ReturnType<typeof rawSignals>> }> = []
    for (const client of clients) {
        const responses = input.responsesByClient?.get(client.id)
        const raw = rawSignals(input.purchasesByClient.get(client.id) ?? [], { now, since, familyOf: input.familyOf, inCatalog: input.inCatalog, variedadeBase, responses })
        if (raw) scored.push({ id: client.id, raw })
    }
    const scores = signalScores(scored.map((item) => item.raw))
    const weights = config.pesos
    const byClient = new Map(scored.map((item, index) => [item.id, scores[index]!]))
    const classes = sortClasses(config.classes)
    const result = new Map<string, ClientClassification>()
    for (const client of clients) {
        const sinais = byClient.get(client.id) ?? null
        const nota = sinais ? weightedScore(sinais, weights) : null
        const classe = classFor(nota, classes)
        const repurchase = repurchaseFor({
            ultimaCompraEm: client.ultimaCompraEm,
            frequenciaDias: config.recompra.periodoMeses === 24 ? client.frequencia24m : client.frequencia12m,
            tolerancia: config.recompra.tolerancia,
            now,
        })
        result.set(client.id, { nota, sinais, classeId: classe?.id ?? null, classeNotaMin: classe?.notaMin ?? -1, recompra: repurchase.status, proximaCompraEm: repurchase.proximaCompraEm })
    }
    return result
}

/** Posição da classe a partir de baixo ("Sem classe" = -1, a mais baixa = 0…): base de "sobe" e "desce". */
export function classLevel(classeId: string | null, classes: readonly { id: string; notaMin: number }[]): number {
    if (!classeId) return -1
    const ascending = [...classes].sort((a, b) => a.notaMin - b.notaMin)
    const index = ascending.findIndex((item) => item.id === classeId)
    return index
}
