import { DEFAULT_VARIETY_BASE, DUE_STATUSES, CLASSIFICADOR_SIGNALS, type ClassificadorSignal, type RepurchaseStatus, type SignalWeights, type VarietyBase } from "../constants"

/**
 * Motor da classificação (PURO, sem banco, sem IA): sinais brutos do histórico de compras, nota de 0 a
 * 100 por sinal pela posição do cliente na base da empresa, nota ponderada, classe e recompra. Regras
 * fixas, para qualquer pessoa conferir o resultado.
 */

const DAY_MS = 86_400_000

export interface PurchaseRow {
    data: Date
    /** Cotação aceita (CRM): cada valor distinto é UMA compra. */
    nota: string | null
    /** `null` = item fora do catálogo (não conta na Variedade nem indica). */
    productId: string | null
    valor: number
}

export interface RawSignals {
    recenciaDias: number
    frequencia: number
    valor: number
    variedade: number
    resposta: number
}

export interface CampaignResponses {
    recebidas: number
    respondidas: number
}

export function windowStart(now: Date, months: number): Date {
    const start = new Date(now)
    start.setMonth(start.getMonth() - months)
    return start
}

export const daysBetween = (from: Date, to: Date) => Math.max(0, Math.floor((to.getTime() - new Date(from).getTime()) / DAY_MS))

/** Dia da compra (`yyyy-MM-dd`), usado quando a compra não tem nota. */
const dayKey = (date: Date) => new Date(date).toISOString().slice(0, 10)

/**
 * Variedade de um conjunto de produtos comprados: famílias distintas (`familias`) ou produtos distintos
 * do catálogo (`produtos`). Item fora do catálogo nunca conta (`inCatalog`/`familyOf` decidem).
 */
export function varietyCount(productIds: Iterable<string>, base: VarietyBase, catalog: { familyOf: (productId: string) => string | null; inCatalog?: (productId: string) => boolean }): number {
    const distinct = new Set<string>()
    for (const id of productIds) {
        if (base === "produtos") {
            if (!catalog.inCatalog || catalog.inCatalog(id)) distinct.add(id)
        } else {
            const family = catalog.familyOf(id)
            if (family) distinct.add(family)
        }
    }
    return distinct.size
}

/**
 * Sinais brutos do cliente na janela. Sem compra na janela → `null` (o cliente fica "Sem classe").
 * Variedade conta famílias (padrão) ou produtos do catálogo (`familyOf` devolve `null` fora dele).
 */
export function rawSignals(
    rows: readonly PurchaseRow[],
    options: { now: Date; since: Date; familyOf: (productId: string) => string | null; inCatalog?: (productId: string) => boolean; variedadeBase?: VarietyBase; responses?: CampaignResponses },
): RawSignals | null {
    const inWindow = rows.filter((row) => new Date(row.data) >= options.since && new Date(row.data) <= options.now)
    if (inWindow.length === 0) return null
    const last = inWindow.reduce((max, row) => (new Date(row.data) > max ? new Date(row.data) : max), new Date(inWindow[0]!.data))
    const compras = new Set(inWindow.map((row) => row.nota ?? dayKey(row.data)))
    const products = inWindow.flatMap((row) => (row.productId ? [row.productId] : []))
    const responses = options.responses
    return {
        recenciaDias: daysBetween(last, options.now),
        frequencia: compras.size,
        valor: Math.max(0, inWindow.reduce((sum, row) => sum + (Number(row.valor) || 0), 0)),
        variedade: varietyCount(products, options.variedadeBase ?? DEFAULT_VARIETY_BASE, { familyOf: options.familyOf, inCatalog: options.inCatalog ?? ((id) => options.familyOf(id) !== null) }),
        resposta: responses && responses.recebidas > 0 ? responses.respondidas / responses.recebidas : 0,
    }
}

/**
 * Nota de 0 a 100 pela posição entre os clientes da base: `100 × piores / (piores + melhores)`. O
 * melhor fica com 100, o pior com 0 e empatados recebem a mesma nota; base de um só cliente (ou toda
 * empatada) fica com 100.
 */
export function rankScores(values: readonly number[], higherIsBetter: boolean): number[] {
    const sorted = [...values].sort((a, b) => a - b)
    const lowerBound = (target: number) => {
        let lo = 0
        let hi = sorted.length
        while (lo < hi) {
            const mid = (lo + hi) >> 1
            if (sorted[mid]! < target) lo = mid + 1
            else hi = mid
        }
        return lo
    }
    const upperBound = (target: number) => {
        let lo = 0
        let hi = sorted.length
        while (lo < hi) {
            const mid = (lo + hi) >> 1
            if (sorted[mid]! <= target) lo = mid + 1
            else hi = mid
        }
        return lo
    }
    return values.map((value) => {
        const below = lowerBound(value)
        const above = sorted.length - upperBound(value)
        const worse = higherIsBetter ? below : above
        const better = higherIsBetter ? above : below
        return worse + better === 0 ? 100 : Math.round((100 * worse) / (worse + better))
    })
}

export type SignalScores = Record<ClassificadorSignal, number>

/** Notas por sinal de cada cliente com compra na janela (mesma ordem da entrada). */
export function signalScores(raws: readonly RawSignals[]): SignalScores[] {
    const recencia = rankScores(raws.map((raw) => raw.recenciaDias), false)
    const frequencia = rankScores(raws.map((raw) => raw.frequencia), true)
    const valor = rankScores(raws.map((raw) => raw.valor), true)
    const variedade = rankScores(raws.map((raw) => raw.variedade), true)
    const resposta = rankScores(raws.map((raw) => raw.resposta), true)
    return raws.map((_, index) => ({ recencia: recencia[index]!, frequencia: frequencia[index]!, valor: valor[index]!, variedade: variedade[index]!, resposta: resposta[index]! }))
}

/** Nota do cliente (0 a 100): média das notas dos sinais ponderada pelos pesos (que somam 100). */
export function weightedScore(scores: SignalScores, weights: SignalWeights): number {
    const total = CLASSIFICADOR_SIGNALS.reduce((sum, signal) => sum + weights[signal], 0)
    if (total <= 0) return 0
    return Math.round(CLASSIFICADOR_SIGNALS.reduce((sum, signal) => sum + scores[signal] * weights[signal], 0) / total)
}

export interface ClassRule {
    id: string
    nome: string
    cor: string
    notaMin: number
}

/** Classes da maior para a menor nota mínima. */
export const sortClasses = <T extends { notaMin: number }>(classes: readonly T[]): T[] => [...classes].sort((a, b) => b.notaMin - a.notaMin)

/** Classe da nota: a de maior nota mínima atendida. Sem nota → `null` ("Sem classe"). */
export function classFor<T extends { notaMin: number }>(nota: number | null, classes: readonly T[]): T | null {
    if (nota === null) return null
    return sortClasses(classes).find((item) => nota >= item.notaMin) ?? null
}

export interface RepurchaseResult {
    status: RepurchaseStatus
    proximaCompraEm: Date | null
}

/**
 * Situação de recompra pelo ritmo do cliente: dias sem compra × frequência média (do período da aba
 * Recompra) ± tolerância. Sem frequência ("sem histórico suficiente") ou sem compra → "Sem ciclo".
 * Exemplo: 90 dias e 20% → momento de recompra de 72 a 108 dias sem compra.
 */
export function repurchaseFor(input: { ultimaCompraEm: Date | null; frequenciaDias: number | null; tolerancia: number; now: Date }): RepurchaseResult {
    const { ultimaCompraEm, frequenciaDias, tolerancia, now } = input
    if (!ultimaCompraEm || !frequenciaDias || frequenciaDias <= 0) return { status: "sem_ciclo", proximaCompraEm: null }
    const dias = daysBetween(ultimaCompraEm, now)
    const margem = (frequenciaDias * tolerancia) / 100
    const proximaCompraEm = new Date(new Date(ultimaCompraEm).getTime() + frequenciaDias * DAY_MS)
    if (dias < frequenciaDias - margem) return { status: "aguardando", proximaCompraEm }
    if (dias > frequenciaDias + margem) return { status: "atrasado", proximaCompraEm }
    return { status: "momento", proximaCompraEm }
}

export const isDue = (status: RepurchaseStatus | null | undefined) => Boolean(status && DUE_STATUSES.includes(status))

/**
 * Frequência média de compra em dias pelos dias diferentes com compra no período: intervalo médio entre o primeiro e o último dia com
 * compra. Menos dias com compra que `minDays` (configurável na aba Recompra, mínimo 2) → `null`
 * ("sem histórico suficiente").
 */
export function averageFrequencyDays(dates: readonly Date[], since: Date, now: Date, minDays = 2): number | null {
    const days = [...new Set(dates.filter((date) => new Date(date) >= since && new Date(date) <= now).map(dayKey))].sort()
    if (days.length < Math.max(2, minDays)) return null
    const first = new Date(days[0]!).getTime()
    const last = new Date(days[days.length - 1]!).getTime()
    return Math.max(1, Math.round((last - first) / DAY_MS / (days.length - 1)))
}
